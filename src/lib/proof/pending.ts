// Proof 1: holds a call's details until the business has finished its greeting.
// In memory, on globalThis so it survives hot reloads. Entries expire after 10 minutes.

import { randomBytes } from "node:crypto";
import type { DynamicVariables } from "./agent";

export type PendingCall = { from: string; to: string; variables: DynamicVariables };

type Entry = PendingCall & { at: number };

const g = globalThis as unknown as { __dochPendingCalls?: Map<string, Entry> };
const TTL_MS = 10 * 60 * 1000;

function pending(): Map<string, Entry> {
  if (!g.__dochPendingCalls) g.__dochPendingCalls = new Map();
  return g.__dochPendingCalls;
}

export function savePendingCall(call: PendingCall): string {
  const map = pending();
  const now = Date.now();
  for (const [k, v] of map) if (now - v.at > TTL_MS) map.delete(k);
  const key = randomBytes(12).toString("hex");
  map.set(key, { ...call, at: now });
  return key;
}

// Returns the call once, then forgets it.
export function takePendingCall(key: string): PendingCall | undefined {
  const map = pending();
  const entry = map.get(key);
  map.delete(key);
  if (!entry || Date.now() - entry.at > TTL_MS) return undefined;
  return entry;
}
