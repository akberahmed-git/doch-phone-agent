// Creates (or updates) Doch DE's "ask_user" webhook tool in ElevenLabs.
// Run from the project folder:  node scripts/sync-ask-user-tool.mjs
// Reads .env.local. Run it again whenever PUBLIC_BASE_URL changes (new ngrok address, or the Vercel address).
// The first run prints a tool ID: add it to .env.local as ELEVENLABS_TOOL_ID_ASK_USER.

import { readFileSync } from "node:fs";

const env = Object.fromEntries(
  readFileSync(new URL("../.env.local", import.meta.url), "utf8")
    .split("\n")
    .filter((l) => /^[A-Z0-9_]+=/.test(l))
    .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).trim()]),
);

const key = env.ELEVENLABS_API_KEY;
const base = (env.PUBLIC_BASE_URL || "").replace(/\/$/, "");
const token = env.PROOF_CALLBACK_TOKEN;
if (!key || !base.startsWith("https://") || !token) {
  console.error("Need ELEVENLABS_API_KEY, PUBLIC_BASE_URL (https) and PROOF_CALLBACK_TOKEN in .env.local.");
  process.exit(1);
}

const tool_config = {
  type: "webhook",
  name: "ask_user",
  description:
    "Ask the user (the person Doch is calling for) a question they can answer on their phone. " +
    "Use it whenever the business asks for something not in the call details, offers something outside " +
    "what the user allowed, or you are even slightly unsure. The user sees the question with up to three " +
    "answer choices and can also answer by voice. Returns their answer in English.",
  response_timeout_secs: 30,
  pre_tool_speech: "force",
  // The business can't interrupt the wait: in the 15 Oct pilot, talking over the hold made Doch
  // drop the user's answer and ask again.
  interruption_mode: "disable_during_tool",
  api_schema: {
    url: `${base}/api/proof/ask?token=${encodeURIComponent(token)}`,
    method: "POST",
    // Filled in by ElevenLabs from the call's dynamic variables, so we know whose screen to ask.
    query_params_schema: {
      properties: {
call_id: { type: "string", dynamic_variable: "call_id" },
      },
      required: ["call_id"],
    },
    request_body_schema: {
      type: "object",
      description: "The question for the user.",
      required: ["question_en", "question_de", "options"],
      properties: {
        question_en: {
          type: "string",
          description: "Short, plain English question for the user, e.g. 'Which light is broken?'",
        },
        question_de: {
          type: "string",
          description: "What the business asked or said, in German, as close to their words as possible.",
        },
        why_en: {
          type: "string",
          description:
            "One short line in plain English on why you're asking the user instead of deciding yourself, tied to their plan. " +
            "E.g. 'They offered Thu 10:00, which isn't in your times', 'They asked for your email, which you didn't clear', " +
            "'This is an information call, so I don't book without you'. Only reasons that are true for this call.",
        },
        options: {
          type: "array",
          description:
            "Always exactly three short answer choices in English, so the user can tap instead of speaking. " +
            "For a choice question, the likely answers (e.g. ['By the entrance', 'By the bins', 'Both']). " +
            "For an open question, three generic options that fit most people, not guesses about this user " +
            "(e.g. 'Since when?' -> ['One day', 'One week', 'One month']; 'Which day?' -> ['Monday', 'Wednesday', 'Friday']). " +
            "The user can still answer by voice.",
          items: { type: "string", description: "One short answer choice in English." },
        },
      },
    },
  },
};

const id = env.ELEVENLABS_TOOL_ID_ASK_USER;
const res = await fetch(`https://api.elevenlabs.io/v1/convai/tools${id ? `/${id}` : ""}`, {
  method: id ? "PATCH" : "POST",
  headers: { "content-type": "application/json", "xi-api-key": key },
  body: JSON.stringify({ tool_config }),
});
const data = await res.json().catch(() => ({}));
if (!res.ok) {
  console.error(`ElevenLabs said ${res.status}:`, JSON.stringify(data, null, 2));
  process.exit(1);
}
if (id) {
  console.log(`Updated ask_user (${id}) to ${base}`);
} else {
  console.log(`Created ask_user. Add this line to .env.local:\nELEVENLABS_TOOL_ID_ASK_USER=${data.id}`);
  console.log("Then in ElevenLabs: Doch DE > Tools > add the existing tool 'ask_user' > Publish.");
}
