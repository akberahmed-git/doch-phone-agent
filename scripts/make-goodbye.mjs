// Records Doch DE's goodbye for End call, in Doch's own voice, as public/audio/goodbye-de.mp3.
// Run once from the project folder:  npm run goodbye:make
// Reads .env.local. Run it again if you change Doch DE's voice or the line below.
// Then commit the mp3 so the live site has it too.

import { readFileSync, writeFileSync, mkdirSync } from "node:fs";

// Generic on purpose: no names, so it works for every caller.
const LINE = "Entschuldigung, ich muss das Gespräch an dieser Stelle leider beenden. Vielen Dank und auf Wiederhören.";

const env = Object.fromEntries(
  readFileSync(new URL("../.env.local", import.meta.url), "utf8")
    .split("\n")
    .filter((l) => /^[A-Z0-9_]+=/.test(l))
    .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).trim()]),
);
const key = env.ELEVENLABS_API_KEY;
const agent = env.ELEVENLABS_AGENT_ID_CALL;
if (!key || !agent) {
  console.error("Need ELEVENLABS_API_KEY and ELEVENLABS_AGENT_ID_CALL in .env.local.");
  process.exit(1);
}
const headers = { "content-type": "application/json", "xi-api-key": key };

// Use the same voice and settings as the call, so the goodbye sounds like Doch.
const res = await fetch(`https://api.elevenlabs.io/v1/convai/agents/${agent}`, { headers });
const data = await res.json().catch(() => ({}));
if (!res.ok) {
  console.error(`ElevenLabs said ${res.status} when reading Doch DE:`, JSON.stringify(data, null, 2));
  process.exit(1);
}
const tts = data?.conversation_config?.tts ?? {};
const voice = tts.voice_id;
if (!voice) {
  console.error("Couldn't find Doch DE's voice in its settings.");
  process.exit(1);
}

async function speak(model) {
  const r = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voice}?output_format=mp3_22050_32`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      text: LINE,
      model_id: model,
      language_code: "de",
      voice_settings: { stability: tts.stability ?? 0.6, similarity_boost: tts.similarity_boost ?? 0.8, speed: tts.speed ?? 1 },
    }),
  });
  if (!r.ok) throw new Error(`${model}: ${r.status} ${(await r.text()).slice(0, 200)}`);
  return Buffer.from(await r.arrayBuffer());
}

// The agent's own model first; if the text-to-speech endpoint doesn't take it, a multilingual one.
let audio;
for (const model of [tts.model_id, "eleven_multilingual_v2"].filter(Boolean)) {
  try {
    audio = await speak(model);
    console.log(`Recorded with ${model}.`);
    break;
  } catch (err) {
    console.error("Trying the next model:", err.message);
  }
}
if (!audio) process.exit(1);
mkdirSync(new URL("../public/audio/", import.meta.url), { recursive: true });
writeFileSync(new URL("../public/audio/goodbye-de.mp3", import.meta.url), audio);
console.log("Saved public/audio/goodbye-de.mp3. Listen to it, then commit it.");
