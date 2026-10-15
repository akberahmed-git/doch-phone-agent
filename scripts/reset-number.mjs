// Lets a number go through verification again, from the Terminal instead of the Supabase dashboard.
// Run from the project folder:  npm run reset:number -- +4915112345678
// Clears its verification attempts (the 3-an-hour limit) and its verification state.
// Add --calls to also delete its calls (resets the 2-calls limit, deletes their transcripts for good).
// Reads .env.local. Never prints keys.

import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

function readEnv() {
  try {
    return readFileSync(new URL("../.env.local", import.meta.url), "utf8");
  } catch {
    console.error("No .env.local found. Run this from the doch-phone-agent folder.");
    process.exit(1);
  }
}
const env = Object.fromEntries(
  readEnv()
    .split("\n")
    .filter((l) => /^[A-Z0-9_]+=/.test(l))
    .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).trim()]),
);

const args = process.argv.slice(2);
const withCalls = args.includes("--calls");
const phone = (args.find((a) => a !== "--calls") ?? "").replace(/[^\d+]/g, "");
if (!/^\+\d{8,15}$/.test(phone)) {
  console.error("Give the number in +49 format, e.g.  npm run reset:number -- +4915112345678");
  process.exit(1);
}
if (!env.NEXT_PUBLIC_SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
  console.error("Need NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.local.");
  process.exit(1);
}

const db = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });

async function clear(table, column) {
  const { data, error } = await db.from(table).delete().eq(column, phone).select(column);
  if (error) throw new Error(`${table}: ${error.message}`);
  console.log(`${table}: removed ${data.length}`);
}

try {
  await clear("verification_attempts", "phone");
  await clear("verifications", "phone");
  if (withCalls) await clear("calls", "from_number");
  console.log(`Done. ${phone} can verify again${withCalls ? " and has its 2 calls back" : ""}.`);
} catch (err) {
  console.error("Couldn't reset:", err.message);
  process.exit(1);
}
