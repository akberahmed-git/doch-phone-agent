// Questions Doch asks the user mid-call ("Needs you").
// The ask_user webhook shows the question, then checks Supabase every half second until the
// user's answer arrives (from their phone, possibly via another server) or time runs out.

import { randomBytes } from "node:crypto";
import { check, db } from "@/lib/db";
import { publish } from "./captions";

// How long the user has to answer. Must stay below the tool's response timeout in ElevenLabs (30 s).
export const ANSWER_WINDOW_MS = 25_000;
const POLL_MS = 500;

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function askUser(callId: string, questionEn: string, questionDe: string, options: string[]): Promise<string | null> {
  const id = randomBytes(6).toString("hex");
  const now = Date.now();
  const expiresAt = new Date(now + ANSWER_WINDOW_MS).toISOString();
  check(await db().from("questions").insert({ id, call_id: callId, expires_at: expiresAt }), "save question");
  await publish(callId, {
    type: "question",
    id,
    questionEn,
    questionDe,
    options: options.slice(0, 3),
    expiresAt,
    at: new Date(now).toISOString(),
  });

  while (Date.now() - now < ANSWER_WINDOW_MS) {
    await wait(POLL_MS);
    const row = check(await db().from("questions").select("answer").eq("id", id).single(), "read answer") as { answer: string | null };
    if (row.answer) {
      await publish(callId, { type: "answered", id, answer: row.answer, at: new Date().toISOString() });
      return row.answer;
    }
  }
  // Time's up: close it so a late tap gets "already closed".
  check(await db().from("questions").update({ closed: true }).eq("id", id), "close question");
  await publish(callId, { type: "answered", id, answer: null, at: new Date().toISOString() });
  return null;
}

// Returns false if the question is unknown, already answered or timed out.
export async function answerQuestion(id: string, answer: string): Promise<boolean> {
  const rows = check(
    await db()
      .from("questions")
      .update({ answer })
      .eq("id", id)
      .is("answer", null)
      .eq("closed", false)
      .gt("expires_at", new Date().toISOString())
      .select("id"),
    "save answer",
  ) as Array<{ id: string }>;
  return rows.length > 0;
}
