// Creates (or updates) Doch EN's "show_input_field" tool in ElevenLabs.
// It's a client tool: the app shows a field on screen, the user types an order or customer
// number there, and only "saved" or "skipped" goes back to Doch EN. The number itself never
// passes through the conversation.
// Run from the project folder:  npm run input:sync
// The first run prints a tool ID: add it to .env.local as ELEVENLABS_TOOL_ID_INPUT.

import { readFileSync } from "node:fs";

const env = Object.fromEntries(
  readFileSync(new URL("../.env.local", import.meta.url), "utf8")
    .split("\n")
    .filter((l) => /^[A-Z0-9_]+=/.test(l))
    .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).trim()]),
);

const key = env.ELEVENLABS_API_KEY;
if (!key) {
  console.error("Need ELEVENLABS_API_KEY in .env.local.");
  process.exit(1);
}

const tool_config = {
  type: "client",
  name: "show_input_field",
  description:
    "Show a field on the user's screen so they can type an order, customer, contract, ticket or reference number " +
    "instead of saying it. Use it whenever the call needs such a number. Never use it for a date of birth, " +
    "insurance number, bank or card details: Doch never shares those. Returns 'saved' or 'skipped'. " +
    "You never see the value; don't ask the user to read it out.",
  expects_response: true,
  response_timeout_secs: 120,
  parameters: {
    type: "object",
    required: ["label"],
    properties: {
      label: {
        type: "string",
        description: "Short label for the field in English, e.g. 'Order number', 'Customer number', 'Ticket number'.",
      },
      kind: {
        type: "string",
        enum: ["number", "text"],
        description: "'number' if it's digits only, 'text' if it may contain letters.",
      },
    },
  },
};

const id = env.ELEVENLABS_TOOL_ID_INPUT;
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
  console.log(`Updated show_input_field (${id}).`);
} else {
  console.log(`Created show_input_field. Add this line to .env.local:\nELEVENLABS_TOOL_ID_INPUT=${data.id}`);
  console.log("Then in ElevenLabs: Doch EN > Tools > add the existing tool 'show_input_field' > Publish.");
}
