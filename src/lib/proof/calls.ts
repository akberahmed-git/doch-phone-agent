// One row per call Doch places. The ID goes into every Twilio and ElevenLabs callback URL,
// so each callback knows which call (and which caller's screen) it belongs to.

import { check, db } from "@/lib/db";
import type { DynamicVariables } from "./agent";

export type CallRow = {
  id: string;
  from_number: string;
  to_number: string;
  call_sid: string | null;
  variables: DynamicVariables;
  names: string[];
  connected_at: string | null;
};

export async function createCall(c: { from: string; to: string; variables: DynamicVariables; names: string[] }): Promise<string> {
  const row = check(
    await db()
      .from("calls")
      .insert({ from_number: c.from, to_number: c.to, variables: c.variables, names: c.names })
      .select("id")
      .single(),
    "create call",
  ) as { id: string };
  return row.id;
}

export async function setCallSid(id: string, sid: string) {
  check(await db().from("calls").update({ call_sid: sid }).eq("id", id), "save call sid");
}

export async function getCall(id: string): Promise<CallRow | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const row = check(await db().from("calls").select("*").eq("id", id).maybeSingle(), "read call");
  return (row as CallRow | null) ?? null;
}

// Hands the call to Doch DE once. A repeated request from Twilio gets nothing.
export async function takeCallForConnect(id: string): Promise<CallRow | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const rows = check(
    await db()
      .from("calls")
      .update({ connected_at: new Date().toISOString() })
      .eq("id", id)
      .is("connected_at", null)
      .gt("created_at", new Date(Date.now() - 10 * 60_000).toISOString())
      .select("*"),
    "connect call",
  ) as CallRow[];
  return rows[0] ?? null;
}

// Used only if ElevenLabs doesn't send the call ID: the latest call handed to Doch DE.
export async function latestConnectedCall(): Promise<string | null> {
  const rows = check(
    await db()
      .from("calls")
      .select("id")
      .not("connected_at", "is", null)
      .gt("connected_at", new Date(Date.now() - 10 * 60_000).toISOString())
      .order("connected_at", { ascending: false })
      .limit(1),
    "latest call",
  ) as Array<{ id: string }>;
  return rows[0]?.id ?? null;
}
