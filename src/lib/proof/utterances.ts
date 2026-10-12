// Proof 1: joins the transcriber's fragments into whole utterances before translating.
// Deepgram often finalises half a sentence at a time ("Akber Ahmed hat mich gebeten, das" /
// "zu übernehmen."). Translating each fragment alone gives odd English, so fragments from the
// same speaker are collected until they pause or the other side starts talking.

import { publish, type Speaker } from "./captions";
import { toEnglish } from "./translate";

const PAUSE_MS = 1200;

type Open = { id: string; speaker: Speaker; text: string; at: string; timer: ReturnType<typeof setTimeout> };

const g = globalThis as unknown as { __dochOpen?: Map<string, Open> };
function open(): Map<string, Open> {
  if (!g.__dochOpen) g.__dochOpen = new Map();
  return g.__dochOpen;
}

export function addFinal(track: string, speaker: Speaker, seq: string, german: string, at: string) {
  // The other side started talking: close their utterance now.
  for (const [t] of open()) if (t !== track) flush(t);

  const map = open();
  const current = map.get(track);
  if (current) {
    clearTimeout(current.timer);
    current.text = `${current.text} ${german}`.trim();
    current.timer = setTimeout(() => flush(track), PAUSE_MS);
    publish({ type: "line", id: current.id, speaker, german: current.text, final: true, at: current.at });
    return;
  }
  const entry: Open = {
    id: `${track}-${seq}`,
    speaker,
    text: german,
    at,
    timer: setTimeout(() => flush(track), PAUSE_MS),
  };
  map.set(track, entry);
  publish({ type: "line", id: entry.id, speaker, german, final: true, at });
}

export function flushAll() {
  for (const [t] of open()) flush(t);
}

function flush(track: string) {
  const map = open();
  const entry = map.get(track);
  if (!entry) return;
  clearTimeout(entry.timer);
  map.delete(track);
  const { id, speaker, text, at } = entry;
  toEnglish(text)
    .then((english) => {
      if (english) publish({ type: "line", id, speaker, german: text, english, final: true, at });
    })
    .catch((err) =>
      publish({ type: "error", message: err instanceof Error ? err.message : String(err), at: new Date().toISOString() }),
    );
}
