// The server's connection to Supabase. Uses the secret key, so it must never be imported
// into anything that runs in the browser.

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const g = globalThis as unknown as { __dochDb?: SupabaseClient };

export function db(): SupabaseClient {
  if (g.__dochDb) return g.__dochDb;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Missing in .env.local: NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY");
  g.__dochDb = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  return g.__dochDb;
}

// Throws with a readable message if Supabase said no.
export function check<T>(result: { data: T; error: { message: string } | null }, what: string): T {
  if (result.error) throw new Error(`Supabase (${what}): ${result.error.message}`);
  return result.data;
}
