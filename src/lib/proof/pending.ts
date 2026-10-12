// Proof 1: holds the ElevenLabs TwiML for a call until the business has finished its greeting.
// In memory, on globalThis so it survives hot reloads. Entries expire after 10 minutes.

import { randomBytes } from "node:crypto";

type Entry = { twiml: string; at: number };

const g = globalThis as unknown as { __dochPending?: Map<string, Entry> };
const TTL_MS = 10 * 60 * 1000;

function pending(): Map<string, Entry> {
  if (!g.__dochPending) g.__dochPending = new Map();
  return g.__dochPending;
}

export function saveAgentTwiml(twiml: string): string {
  const map = pending();
  const now = Date.now();
  for (const [k, v] of map) if (now - v.at > TTL_MS) map.delete(k);
  const key = randomBytes(12).toString("hex");
  map.set(key, { twiml, at: now });
  return key;
}

// Returns the TwiML once, then forgets it.
export function takeAgentTwiml(key: string): string | undefined {
  const map = pending();
  const entry = map.get(key);
  map.delete(key);
  if (!entry || Date.now() - entry.at > TTL_MS) return undefined;
  return entry.twiml;
}
