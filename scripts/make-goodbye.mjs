// Records Doch DE's short fixed lines in Doch's own voice, into public/audio/:
//   npm run goodbye:make   goodbye-de.mp3, played by End call
//   npm run hello:make     hello-de.mp3, "Hallo, guten Tag.", played the moment a person picks up
//                          (so they hear a reply straight away while ElevenLabs connects)
// Reads .env.local. Run it again if you change Doch DE's voice or a line below.
// Then commit the mp3 so the live site has it too.

import { readFileSync, writeFileSync, mkdirSync } from "node:fs";

// Generic on purpose: no names, so they work for every caller.
const CLIPS = {
  goodbye: { line: "Entschuldigung, ich muss das Gespräch an dieser Stelle leider beenden. Vielen Dank und auf Wiederhören.", file: "goodbye-de.mp3" },
  hello: { line: "Hallo, guten Tag.", file: "hello-de.mp3" },
};
const which = process.argv[2] ?? "goodbye";
if (!CLIPS[which]) {
  console.error(`Unknown clip "${which}". Use one of: ${Object.keys(CLIPS).join(", ")}`);
  process.exit(1);
}
const { line: LINE, file: FILE } = CLIPS[which];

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
writeFileSync(new URL(`../public/audio/${FILE}`, import.meta.url), audio);
console.log(`Saved public/audio/${FILE}. Listen to it, then commit it.`);
