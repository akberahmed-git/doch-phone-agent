// After a call: Claude reads the transcript and writes what was agreed, what Doch shared
// and what happens next. Strictly from the transcript, never invented.

export type CallSummary = {
  outcome: "done" | "follow-up" | "not-done";
  headline: string; // e.g. "Technician booked"
  detail: string; // e.g. "Thu 15 Oct, 10:00" or one short sentence
  agreed: string[];
  shared: string[]; // personal details Doch actually said
  nextSteps: string[];
  userAnswers: string[];
  appointment: { date: string; time: string; what: string } | null; // date as YYYY-MM-DD, time as HH:MM
};

export type SummaryInput = {
  userName: string;
  business: string;
  goal: string;
  allowedFacts: string;
  times?: string;
  today: string;
  lines: Array<{ speaker: "business" | "doch"; german: string; english?: string }>;
  // "elevenlabs": Doch's own record of the call, can switch between German and English.
  // "captions": our live captions, German only and less reliable.
  source?: "elevenlabs" | "captions";
  answers: Array<{ question: string; answer: string | null }>;
};

const SYSTEM = `You write the after-call report for Doch, an AI that made a phone call in German for an English speaker.
Use only what the transcript shows. Never guess, never fill gaps, never add advice.
The transcript comes from speech recognition and may contain misheard words: if something is unclear, leave it out or say it was unclear.
The call may switch between German and English. Both count equally.
Write in plain, short English. No em dashes. Dates as "Thu 15 Oct", times as "10:00".
Refer to the user by their full name or as "you", never by surname alone.
The user can approve things during the call (listed under "Questions Doch asked the user"). An approval there counts as accepted,
even if it falls outside the times or details in the original plan. Never call something unconfirmed just because it differs from the plan.
An appointment is confirmed when both sides agreed to it on the call; outcome "done" if the goal was reached that way.
Doch opens every call by asking if it's fine that it is an AI and the call is recorded. If they said no to that, or didn't want to talk to an AI,
the outcome is "not-done", the headline is "Declined an AI call", the detail says in their words why, and the next step is "Call them yourself".`;

const TOOL = {
  name: "report",
  description: "The after-call report shown to the user.",
  input_schema: {
    type: "object",
    required: ["outcome", "headline", "detail", "agreed", "shared", "nextSteps", "userAnswers", "appointment"],
    properties: {
      outcome: {
        type: "string",
        enum: ["done", "follow-up", "not-done"],
        description: "done: the goal was reached. follow-up: partly, or someone still has to do something. not-done: the goal wasn't reached.",
      },
      headline: { type: "string", description: "2 to 5 words saying what happened, e.g. 'Technician booked', 'Invoice on its way', 'No appointment yet'." },
      detail: { type: "string", description: "The key fact in a few words, e.g. 'Thu 15 Oct, 10:00', or one short sentence if there is no date." },
      agreed: { type: "array", items: { type: "string" }, description: "Each thing both sides agreed, one short sentence each. Don't mention offers that were turned down or never booked. Include reference or ticket numbers exactly as said. Empty if nothing was agreed." },
      shared: { type: "array", items: { type: "string" }, description: "Each personal detail Doch actually said out loud on the call, as the transcript shows it, e.g. 'Name', 'Address: Linienstraße 12'. A detail Doch was only allowed to share but never said (for example an email address nobody asked for) does not count. Empty if none." },
      nextSteps: { type: "array", items: { type: "string" }, description: "What happens next and who does it, e.g. 'The technician comes Thu 15 Oct at 10:00', 'You get the invoice by email by Friday', 'Call back to confirm'. Empty if nothing." },
      userAnswers: { type: "array", items: { type: "string" }, description: "Questions Doch asked the user during the call and their answers, as 'Question → answer'. Empty if none." },
      appointment: {
        type: ["object", "null"],
        description: "Only if an appointment or visit was clearly agreed and confirmed by both sides. Null otherwise.",
        properties: {
          date: { type: "string", description: "YYYY-MM-DD, worked out from today's date." },
          time: { type: "string", description: "HH:MM, 24-hour." },
          what: { type: "string", description: "A few words, e.g. 'Check-up at Praxis Dr. Ahmad', 'Technician visit'." },
        },
        required: ["date", "time", "what"],
      },
    },
  },
} as const;

export async function summarise(input: SummaryInput): Promise<CallSummary> {
  if (!process.env.ANTHROPIC_API_KEY) throw new Error("ANTHROPIC_API_KEY is missing.");
  // With live captions, the German is what was said and the English is our machine translation.
  const transcript = input.lines
    .map((l) => `${l.speaker === "doch" ? "Doch" : input.business}: ${l.german}${l.english ? `\n  (machine translation: ${l.english})` : ""}`)
    .join("\n");
  const answers = input.answers.map((a) => `${a.question} → ${a.answer ?? "no answer in time"}`).join("\n") || "none";
  const user = `Today is ${input.today}.
Doch called ${input.business} on behalf of ${input.userName}.
The goal: ${input.goal || "not given"}
Details Doch was allowed to share: ${input.allowedFacts || "only the name"}
Times the user said work before the call: ${input.times || "not given"}
Questions Doch asked the user during the call:
${answers}

Transcript (${input.source === "elevenlabs" ? "Doch's own record of the call" : "live captions, German only, may miss lines"}):
${transcript || "(empty)"}`;

  const ask = (model: string) =>
    fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-api-key": process.env.ANTHROPIC_API_KEY!,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model,
        max_tokens: 1500,
        system: SYSTEM,
        tools: [TOOL],
        tool_choice: { type: "tool", name: "report" },
        messages: [{ role: "user", content: user }],
      }),
    });
  // Sonnet first; if that model isn't available on this key, the translation model (Haiku) does it.
  const primary = process.env.ANTHROPIC_SUMMARY_MODEL || "claude-sonnet-5-5";
  let res = await ask(primary);
  if (!res.ok) {
    console.error(`[summary] ${primary} said ${res.status}: ${(await res.text()).slice(0, 300)}`);
    const fallback = process.env.ANTHROPIC_TRANSLATE_MODEL || "claude-haiku-5-5";
    res = await ask(fallback);
  }
  if (!res.ok) throw new Error(`Claude summary failed (${res.status}): ${(await res.text()).slice(0, 300)}`);
  const data = (await res.json()) as { content: Array<{ type: string; input?: unknown }> };
  const out = data.content.find((c) => c.type === "tool_use")?.input as Partial<CallSummary> | undefined;
  if (!out) throw new Error("Claude didn't return a report.");
  const list = (v: unknown) => (Array.isArray(v) ? v.map(String).map((s) => s.trim()).filter(Boolean) : []);
  return {
    outcome: out.outcome === "done" || out.outcome === "follow-up" ? out.outcome : "not-done",
    headline: String(out.headline ?? "Call finished").trim(),
    detail: String(out.detail ?? "").trim(),
    agreed: list(out.agreed),
    shared: list(out.shared),
    nextSteps: list(out.nextSteps),
    userAnswers: list(out.userAnswers),
    appointment:
      out.appointment && typeof out.appointment === "object" && /^\d{4}-\d{2}-\d{2}$/.test(String(out.appointment.date ?? ""))
        ? { date: String(out.appointment.date), time: String(out.appointment.time ?? ""), what: String(out.appointment.what ?? "") }
        : null,
  };
}
