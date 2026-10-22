// Public demo limits, checked before every call. They protect the Twilio credit and keep
// Doch from ringing businesses at odd hours. The numbers live in the Supabase "settings" table,
// so Akber can change them (or switch calls off) without a redeploy.
// Numbers in DOCH_UNLIMITED_NUMBERS (Akber's own) skip the per-number limit and the hours.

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

export function withinCallHours(now = new Date()): boolean {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Berlin", weekday: "short", hour: "numeric", hour12: false }).formatToParts(now);
  const day = parts.find((p) => p.type === "weekday")?.value ?? "";
  const hour = Number(parts.find((p) => p.type === "hour")?.value ?? 0);
  return !["Sat", "Sun"].includes(day) && hour >= 8 && hour < 18;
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

// Returns a message for the user if this call isn't allowed, or null if it is.
export async function callBlockedReason(from: string): Promise<string | null> {
  const s = await settings();
  if (!s.calls_enabled) return "Doch is taking a break right now. Try again later.";
  const free = unlimited(from);
  if (!free && !withinCallHours()) return "Doch only calls Monday to Friday, 8:00 to 18:00, when businesses are open.";
  if ((await countCalls({ since: startOfBerlinDay() })) >= s.daily_call_limit) {
    return "Doch has made all its calls for today. Try again tomorrow.";
  }
  // Only calls that reached Doch count towards the per-number limit. Busy, no answer, closed,
  // keypad menu and queue timeout never set connected_at, so they don't use up a test call
  // (User 1, 16 Oct). The daily total above still counts every call, as the cost cap.
  if (!free && (await countCalls({ from, connectedOnly: true })) >= s.calls_per_number) {
    return `You've used your ${s.calls_per_number} test calls. Thanks for trying Doch!`;
  }
  return null;
}
