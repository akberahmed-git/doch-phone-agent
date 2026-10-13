// Adds Doch EN's Data Collection fields in ElevenLabs (what the briefing must collect for the plan).
// Run from the project folder:  npm run briefing:sync
// Reads .env.local. Safe to run again: it only updates these fields and keeps the rest of the agent.
// Afterwards, open Doch EN in ElevenLabs and click Publish.

import { readFileSync } from "node:fs";

const env = Object.fromEntries(
  readFileSync(new URL("../.env.local", import.meta.url), "utf8")
    .split("\n")
    .filter((l) => /^[A-Z0-9_]+=/.test(l))
    .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).trim()]),
);
const fields = JSON.parse(readFileSync(new URL("../src/lib/briefing-fields.json", import.meta.url), "utf8"));

const key = env.ELEVENLABS_API_KEY;
const agent = env.ELEVENLABS_AGENT_ID_BRIEFING;
if (!key || !agent) {
  console.error("Need ELEVENLABS_API_KEY and ELEVENLABS_AGENT_ID_BRIEFING in .env.local.");
  process.exit(1);
}

const url = `https://api.elevenlabs.io/v1/convai/agents/${agent}`;
const headers = { "content-type": "application/json", "xi-api-key": key };

// Read the agent first, so we send back its other settings untouched.
const current = await fetch(url, { headers });
const data = await current.json().catch(() => ({}));
if (!current.ok) {
  console.error(`ElevenLabs said ${current.status} when reading Doch EN:`, JSON.stringify(data, null, 2));
  process.exit(1);
}

const platform = data.platform_settings ?? {};
const dataCollection = { ...(platform.data_collection ?? {}) };
for (const [id, description] of Object.entries(fields)) {
  dataCollection[id] = { type: "string", description };
}

const res = await fetch(url, {
  method: "PATCH",
  headers,
  body: JSON.stringify({ platform_settings: { ...platform, data_collection: dataCollection } }),
});
const out = await res.json().catch(() => ({}));
if (!res.ok) {
  console.error(`ElevenLabs said ${res.status}:`, JSON.stringify(out, null, 2));
  process.exit(1);
}
const saved = Object.keys(out.platform_settings?.data_collection ?? {});
console.log(`Doch EN now collects: ${saved.join(", ") || "(couldn't read back the list, check Analysis in ElevenLabs)"}`);
console.log("Next: open Doch EN in ElevenLabs, check Analysis > Data collection, then click Publish.");
