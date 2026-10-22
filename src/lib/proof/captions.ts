// What the live call screen shows: captions, call status and Needs you questions.
// Each event belongs to one call and is stored in Supabase, so it works on Vercel
// (where every request can land on a different server) and with several callers at once.
// The browser asks /api/call/events for its own call's new events about once a second.

import { check, db } from "@/lib/db";

export type Speaker = "business" | "doch";

export type CaptionEvent =
  | {
      type: "line";
      id: string;
      speaker: Speaker;
      german: string;
      english?: string;
      final: boolean;
      at: string;
    }
  | { type: "status"; status: string; at: string }
  | { type: "error"; message: string; at: string }
  // Doch needs the user: shown as the "Needs you" sheet.
  | { type: "question"; id: string; questionEn: string; questionDe: string; why?: string; options: string[]; expiresAt: string; at: string }
  // The question was answered (or timed out); the sheet closes.
  | { type: "answered"; id: string; answer: string | null; at: string };

export async function publish(callId: string, event: CaptionEvent) {
  check(await db().from("call_events").insert({ call_id: callId, event }), "save event");
}

// A failed publish shouldn't break a Twilio callback: log it and carry on.
export async function publishSafe(callId: string, event: CaptionEvent) {
  try {
    await publish(callId, event);
  } catch (err) {
    console.error("[captions]", err instanceof Error ? err.message : err);
  }
}

export async function eventsSince(callId: string, afterId: number): Promise<Array<{ id: number; event: CaptionEvent }>> {
  const rows = check(
    await db()
      .from("call_events")
      .select("id, event")
      .eq("call_id", callId)
      .gt("id", afterId)
      .order("id", { ascending: true })
      .limit(200),
    "read events",
  );
  return (rows ?? []) as Array<{ id: number; event: CaptionEvent }>;
}
