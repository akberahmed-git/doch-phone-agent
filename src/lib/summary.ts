// After a call: Claude reads the transcript and writes what was agreed, what Doch shared
// and what happens next. Strictly from the transcript, never invented.

// How far the call got. Code, not the model, turns this into the headline when the call
// didn't get anywhere, so the report never makes up a reason (fix 5, User 1 and User 2, 16 Oct).
export type CallStage = "intro" | "declined-ai" | "declined-recording" | "no-outcome" | "reached";

export type CallSummary = {
  outcome: "done" | "follow-up" | "not-done";
  stage: CallStage;
  headline: string; // e.g. "Technician booked"
  detail: string; // e.g. "Thu 15 Oct, 10:00" or one short sentence
  agreed: string[];
  learned: string[]; // facts the business said, e.g. "Gel nails cost €35"
  shared: string[]; // personal details Doch actually said
  nextSteps: string[];
  userAnswers: string[];
  // Explain choices: each thing Doch decided on its own, and why, tied to the plan or to what they said.
  decisions: Array<{ what: string; why: string }>;
  appointment: { date: string; time: string; what: string } | null; // date as YYYY-MM-DD, time as HH:MM
};

export type SummaryInput = {
  userName: string;
  business: string;
  goal: string;
  callType?: string; // "appointment", "information", "other" or empty
  allowedFacts: string;
  times?: string;
  // What Doch does if none of the times work: "earliest" books another day at a similar time of day, otherwise it checks with the user.
  fallback?: string;
  secrets?: string; // what Doch must never mention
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
On an information call the goal is reached when they gave the answer, even if nothing was agreed.
Doch opens every call by saying it is an AI assistant and asking if it may record the call. Pick the stage carefully:
"intro" if they hung up or the call ended before they answered that opening; "declined-ai" if they didn't want to talk to an AI;
"declined-recording" if they only refused the recording; "no-outcome" if they agreed to the recording but the call ended before
anything was agreed or answered; "reached" for everything else. Never give a reason for a hang-up or a refusal that they didn't say.
Decisions: list each choice Doch made on its own during the call, with why. For example: turning down or not agreeing to a time,
not sharing a detail, not booking on an information call, booking another day, switching to English, ending the call.
Questions Doch asked the user are already shown to them with their own reason, so never list asking the user as a decision. The why must point to something real: the user's plan (their times, the call type, the details they cleared,
what not to mention, what to do if no time works), an answer the user gave during the call, or what the business said.
Write "what" as a few words in the past tense ("Said no to Tue 14:30") and "why" as one short sentence ("It's outside the times you gave.").
Don't list ordinary steps every call has (introducing itself, asking to record, saying goodbye) unless something happened there.
If Doch made a choice that the plan doesn't explain, say so plainly instead of inventing a reason. Empty if there were no choices.`;

const TOOL = {
  name: "report",
  description: "The after-call report shown to the user.",
  input_schema: {
    type: "object",
    required: ["outcome", "stage", "learned", "headline", "detail", "agreed", "shared", "nextSteps", "userAnswers", "decisions", "appointment"],
    properties: {
      outcome: {
        type: "string",
        enum: ["done", "follow-up", "not-done"],
        description: "done: the goal was reached. follow-up: partly, or someone still has to do something. not-done: the goal wasn't reached.",
      },
      stage: {
        type: "string",
        enum: ["intro", "declined-ai", "declined-recording", "no-outcome", "reached"],
        description: "How far the call got. See the rules in the system prompt.",
      },
      headline: { type: "string", description: "2 to 5 words saying what happened, e.g. 'Technician booked', 'Invoice on its way', 'No appointment yet'." },
      detail: { type: "string", description: "The key fact in a few words, e.g. 'Thu 15 Oct, 10:00', or one short sentence if there is no date." },
      learned: { type: "array", items: { type: "string" }, description: "Each fact the business told Doch that the user wanted to know or will find useful, one short sentence each, with numbers, prices, times and names exactly as said, e.g. 'Gel nails cost €35 and take about 45 minutes', 'Open Saturdays 10:00 to 16:00'. Only what they actually said. Not things that were agreed (those go in agreed). Empty if none." },
      agreed: { type: "array", items: { type: "string" }, description: "Each thing both sides agreed, one short sentence each. Don't mention offers that were turned down or never booked. Include reference or ticket numbers exactly as said. Empty if nothing was agreed." },
      shared: { type: "array", items: { type: "string" }, description: "Each personal detail Doch actually said out loud on the call, as the transcript shows it, e.g. 'Name', 'Address: Linienstraße 12'. A detail Doch was only allowed to share but never said (for example an email address nobody asked for) does not count. Empty if none." },
      nextSteps: { type: "array", items: { type: "string" }, description: "What happens next and who does it, e.g. 'The technician comes Thu 15 Oct at 10:00', 'You get the invoice by email by Friday', 'Call back to confirm'. Empty if nothing." },
      userAnswers: { type: "array", items: { type: "string" }, description: "Questions Doch asked the user during the call and their answers, as 'Question → answer'. Empty if none." },
      decisions: {
        type: "array",
        description: "Each choice Doch made on its own, with why. See the rules in the system prompt. Empty if none.",
        items: {
          type: "object",
          required: ["what", "why"],
          properties: {
            what: { type: "string", description: "A few words, past tense, e.g. 'Said no to Tue 14:30', 'Didn't share your email', 'Booked Fri 15:30'." },
            why: { type: "string", description: "One short sentence tied to the plan, your answer or what they said, e.g. 'It's outside the times you gave.'" },
          },
        },
      },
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

const STAGES: CallStage[] = ["intro", "declined-ai", "declined-recording", "no-outcome", "reached"];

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
Call type: ${input.callType || "not given"}
Details Doch was allowed to share: ${input.allowedFacts || "only the name"}
Times the user said work before the call: ${input.times || "not given"}
If none of those times work: ${input.fallback === "earliest" ? "another day at a similar time of day is fine" : "check with the user first"}
Never mention: ${input.secrets || "nothing listed"}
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
    stage: STAGES.includes(out.stage as CallStage) ? (out.stage as CallStage) : "reached",
    learned: list(out.learned),
    headline: String(out.headline ?? "Call finished").trim(),
    detail: String(out.detail ?? "").trim(),
    agreed: list(out.agreed),
    shared: list(out.shared),
    nextSteps: list(out.nextSteps),
    userAnswers: list(out.userAnswers),
    decisions: Array.isArray(out.decisions)
      ? out.decisions
          .map((d) => ({ what: String((d as { what?: unknown })?.what ?? "").trim(), why: String((d as { why?: unknown })?.why ?? "").trim() }))
          .filter((d) => d.what && d.why)
          .slice(0, 8)
      : [],
    appointment:
      out.appointment && typeof out.appointment === "object" && /^\d{4}-\d{2}-\d{2}$/.test(String(out.appointment.date ?? ""))
        ? { date: String(out.appointment.date), time: String(out.appointment.time ?? ""), what: String(out.appointment.what ?? "") }
        : null,
  };
}
