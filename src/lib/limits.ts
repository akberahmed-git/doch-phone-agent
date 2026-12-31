// Public demo limits, checked before every call. They protect the Twilio credit and keep
// Doch from ringing businesses at odd hours. The numbers live in the Supabase "settings" table,
// so Akber can change them (or switch calls off) without a redeploy.
// Numbers in DOCH_UNLIMITED_NUMBERS (Akber's own) skip the per-number limit and the hours.

import { withinCallHours } from "@/lib/dates";
import { check, db } from "@/lib/db";

type Settings = { calls_enabled: boolean; daily_call_limit: number; calls_per_number: number };

async function settings(): Promise<Settings> {
  const rows = check(await db().from("settings").select("key, value"), "read settings") as Array<{ key: string; value: unknown }>;
  const get = (k: string) => rows.find((r) => r.key === k)?.value;
  return {
    calls_enabled: get("calls_enabled") !== false,
    daily_call_limit: Number(get("daily_call_limit") ?? 40),
    calls_per_number: Number(get("calls_per_number") ?? 2),
  };
}

function unlimited(number: string): boolean {
  const list = [process.env.TWILIO_CALLER_ID ?? "", ...(process.env.DOCH_UNLIMITED_NUMBERS ?? "").split(",")]
    .map((n) => n.replace(/[^\d+]/g, ""))
    .filter(Boolean);
  return list.includes(number);
}

// Midnight today in Berlin, as a UTC timestamp.
function startOfBerlinDay(now = new Date()): Date {
  const berlin = new Date(now.toLocaleString("en-US", { timeZone: "Europe/Berlin" }));
  const offset = berlin.getTime() - now.getTime();
  berlin.setHours(0, 0, 0, 0);
  return new Date(berlin.getTime() - offset);
}

async function countCalls(filter: { from?: string; since?: Date; connectedOnly?: boolean }): Promise<number> {
  let q = db().from("calls").select("id", { count: "exact", head: true });
  if (filter.from) q = q.eq("from_number", filter.from);
  if (filter.connectedOnly) q = q.not("connected_at", "is", null);
  if (filter.since) q = q.gte("created_at", filter.since.toISOString());
  const { count, error } = await q;
  if (error) throw new Error(`Supabase (count calls): ${error.message}`);
  return count ?? 0;
}

// "used": this number's test calls are gone. callsLeft is null for numbers without a limit.
export type Allowance = { blocked: "off" | "hours" | "daily" | "used" | null; callsLeft: number | null };

export async function allowance(from: string): Promise<Allowance> {
  const s = await settings();
  const free = unlimited(from);
  // Only calls that reached Doch count towards the per-number limit. Busy, no answer, closed,
  // keypad menu and queue timeout never set connected_at, so they don't use up a test call
  // (User 1, 16 Oct). The daily total still counts every call, as the cost cap.
  const callsLeft = free ? null : Math.max(0, s.calls_per_number - (await countCalls({ from, connectedOnly: true })));
  const blocked = !s.calls_enabled
    ? "off"
    : callsLeft === 0
      ? "used"
      : !free && !withinCallHours()
        ? "hours"
        : (await countCalls({ since: startOfBerlinDay() })) >= s.daily_call_limit
          ? "daily"
          : null;
  return { blocked, callsLeft };
}

const BLOCKED: Record<NonNullable<Allowance["blocked"]>, string> = {
  off: "Doch is taking a break right now. Try again later.",
  hours: "Doch only calls Monday to Friday, 8:00 to 18:00, when businesses are open.",
  daily: "Doch has made all its calls for today. Try again tomorrow.",
  used: "You've used your test calls. Thanks for trying Doch!",
};

// Returns a message for the user if this call isn't allowed, or null if it is.
export async function callBlockedReason(from: string): Promise<string | null> {
  const { blocked } = await allowance(from);
  return blocked && BLOCKED[blocked];
}
