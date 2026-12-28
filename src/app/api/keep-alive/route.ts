// Supabase pauses free projects that get too little database activity in a week.
// Vercel calls this a few times a day (see vercel.json) so Doch stays awake.
// It only reads, and never sends any of the data back.

import { check, db } from "@/lib/db";

// Run on every request. A cached answer would never reach the database.
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    check(await db().from("settings").select("key").limit(1), "keep-alive settings");
    check(await db().from("calls").select("id").limit(1), "keep-alive calls");
    check(await db().from("call_events").select("id").limit(1), "keep-alive call events");
    return Response.json({ ok: true });
  } catch (err) {
    console.error("[keep-alive]", err instanceof Error ? err.message : err);
    return Response.json({ ok: false }, { status: 500 });
  }
}
