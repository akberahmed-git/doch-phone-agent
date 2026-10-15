// A signed pass that proves this browser verified a number, so Doch only calls from a number
// the person in front of the screen has proven is theirs. Issued once verification succeeds,
// kept with the profile in the browser, and checked by the server before every call.
// Signed with PROOF_CALLBACK_TOKEN, so it can't be made up or moved to another number.

import { createHmac, timingSafeEqual } from "node:crypto";
import { callbackToken } from "@/lib/proof/config";

const VALID_DAYS = 60;

function sign(phone: string, expires: number): string {
  return createHmac("sha256", callbackToken()).update(`caller-pass:${phone}:${expires}`).digest("base64url");
}

export function issuePass(phone: string): string {
  const expires = Date.now() + VALID_DAYS * 24 * 60 * 60_000;
  return `${expires}.${sign(phone, expires)}`;
}

export function checkPass(phone: string, pass: unknown): boolean {
  if (typeof pass !== "string") return false;
  const [raw, mac] = pass.split(".");
  const expires = Number(raw);
  if (!mac || !Number.isFinite(expires) || expires < Date.now()) return false;
  const expected = Buffer.from(sign(phone, expires));
  const given = Buffer.from(mac);
  return expected.length === given.length && timingSafeEqual(expected, given);
}
