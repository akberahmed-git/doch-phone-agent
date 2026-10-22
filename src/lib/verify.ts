// Verifying the user's own number, so Doch can call from it.
// Twilio calls the number (in English) and the user types the code shown in the app.
// Twilio then tells /api/verify/callback whether it worked. State lives in Supabase.

import { randomInt } from "node:crypto";
import { check, db } from "@/lib/db";

export type VerifyState =
  | { status: "calling"; code: string; startedAt: number }
  | { status: "verified" }
  | { status: "failed"; reason: "missed" | "not-confirmed" | "timeout" };

// Twilio's call plus a bit of slack. After this we stop waiting.
const TIMEOUT_MS = 2 * 60_000;
const MAX_ATTEMPTS_PER_HOUR = 3;

type Row = { status: string; code: string | null; reason: string | null; started_at: string };

export async function getState(phone: string): Promise<VerifyState | null> {
  const row = check(await db().from("verifications").select("*").eq("phone", phone).maybeSingle(), "read verification") as Row | null;
  if (!row) return null;
  if (row.status === "verified") return { status: "verified" };
  if (row.status === "failed") return { status: "failed", reason: (row.reason as "missed" | "not-confirmed" | "timeout") ?? "not-confirmed" };
  const startedAt = new Date(row.started_at).getTime();
  if (Date.now() - startedAt > TIMEOUT_MS) {
    await setState(phone, { status: "failed", reason: "timeout" });
    return { status: "failed", reason: "timeout" };
  }
  return { status: "calling", code: row.code ?? "", startedAt };
}

export async function setState(phone: string, state: VerifyState) {
  const row = {
    phone,
    status: state.status,
    code: state.status === "calling" ? state.code : null,
    reason: state.status === "failed" ? state.reason : null,
    started_at: new Date(state.status === "calling" ? state.startedAt : Date.now()).toISOString(),
  };
  check(await db().from("verifications").upsert(row), "save verification");
}

// Stops anyone using the demo to ring a number over and over.
// Returns 0 when this attempt is allowed (and records it), otherwise the seconds until the next one is.
export async function allowAttempt(phone: string): Promise<number> {
  const hourAgo = new Date(Date.now() - 60 * 60_000).toISOString();
  const { data, error } = await db()
    .from("verification_attempts")
    .select("at")
    .eq("phone", phone)
    .gt("at", hourAgo)
    .order("at", { ascending: true });
  if (error) throw new Error(`Supabase (read attempts): ${error.message}`);
  const attempts = (data ?? []) as Array<{ at: string }>;
  if (attempts.length >= MAX_ATTEMPTS_PER_HOUR) {
    // The oldest attempt in the last hour drops out first.
    const freeAt = new Date(attempts[attempts.length - MAX_ATTEMPTS_PER_HOUR].at).getTime() + 60 * 60_000;
    return Math.max(1, Math.ceil((freeAt - Date.now()) / 1000));
  }
  check(await db().from("verification_attempts").insert({ phone }), "save attempt");
  return 0;
}

// Seconds until a call that's still going stops counting as busy.
export function busyForSec(startedAt: number): number {
  return Math.max(1, Math.ceil((startedAt + TIMEOUT_MS - Date.now()) / 1000));
}

// Marks the number verified but keeps its code, so only the browser that knows the code
// can collect the caller pass afterwards.
export async function markVerified(phone: string) {
  const updated = check(
    await db().from("verifications").update({ status: "verified", reason: null }).eq("phone", phone).select("phone"),
    "mark verified",
  ) as Array<{ phone: string }>;
  if (!updated.length) await setState(phone, { status: "verified" });
}

// The code of the latest attempt, if any. Server only: never sent to anyone who didn't start it.
export async function getCode(phone: string): Promise<string | null> {
  const row = check(await db().from("verifications").select("code").eq("phone", phone).maybeSingle(), "read code") as { code: string | null } | null;
  return row?.code ?? null;
}

export function newCode(): string {
  return String(randomInt(0, 1_000_000)).padStart(6, "0");
}
