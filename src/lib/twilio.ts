// Small helpers for the Twilio REST API. Uses the API key from .env.local, never logs it.

import { requireEnv } from "@/lib/proof/config";

function auth() {
  requireEnv(["TWILIO_ACCOUNT_SID", "TWILIO_API_KEY_SID", "TWILIO_API_KEY_SECRET"]);
  return Buffer.from(`${process.env.TWILIO_API_KEY_SID}:${process.env.TWILIO_API_KEY_SECRET}`).toString("base64");
}

export async function twilio<T>(
  path: string,
  form?: URLSearchParams,
  method?: "DELETE",
): Promise<{ ok: boolean; status: number; data: T & { code?: number; message?: string } }> {
  const url = `https://api.twilio.com/2010-04-01/Accounts/${process.env.TWILIO_ACCOUNT_SID}${path}`;
  const res = await fetch(url, {
    method: method ?? (form ? "POST" : "GET"),
    headers: {
      authorization: `Basic ${auth()}`,
      ...(form ? { "content-type": "application/x-www-form-urlencoded" } : {}),
    },
    body: form,
    cache: "no-store",
  });
  const data = (await res.json().catch(() => ({}))) as T & { code?: number; message?: string };
  return { ok: res.ok, status: res.status, data };
}

// True if Twilio lets us use this number as caller ID (it's a verified caller ID on our account).
export async function isVerifiedCallerId(phone: string): Promise<boolean> {
  const { ok, data } = await twilio<{ outgoing_caller_ids?: Array<{ phone_number: string }> }>(
    `/OutgoingCallerIds.json?PhoneNumber=${encodeURIComponent(phone)}`,
  );
  if (!ok) throw new Error(`Twilio couldn't check the number (${data.code ?? "?"}): ${data.message ?? "unknown error"}`);
  return (data.outgoing_caller_ids ?? []).some((c) => c.phone_number === phone);
}

// Takes the number off our verified caller IDs, so Twilio will run its own verification call again.
// Used when someone verifies a number Twilio already knows: calling it from itself went to voicemail (22 Oct).
export async function removeCallerId(phone: string): Promise<void> {
  const { ok, data } = await twilio<{ outgoing_caller_ids?: Array<{ sid: string; phone_number: string }> }>(
    `/OutgoingCallerIds.json?PhoneNumber=${encodeURIComponent(phone)}`,
  );
  if (!ok) throw new Error(`Twilio couldn't look up the number (${data.code ?? "?"}): ${data.message ?? "unknown error"}`);
  for (const c of data.outgoing_caller_ids ?? []) {
    if (c.phone_number !== phone) continue;
    const res = await twilio(`/OutgoingCallerIds/${c.sid}.json`, undefined, "DELETE");
    if (!res.ok && res.status !== 404) throw new Error(`Twilio couldn't remove the number (${res.data.code ?? "?"}): ${res.data.message ?? "unknown error"}`);
  }
}
