// Twilio calls this when the verification call ends: VerificationStatus is "success" or "failed".

import { callbackToken } from "@/lib/proof/config";
import { setState } from "@/lib/verify";

export async function POST(request: Request) {
  const url = new URL(request.url);
  if (url.searchParams.get("token") !== callbackToken()) {
    return new Response("Forbidden", { status: 403 });
  }
  const phone = url.searchParams.get("phone") ?? "";
  const form = await request.formData();
  const result = String(form.get("VerificationStatus") ?? "");
  const callStatus = String(form.get("CallStatus") ?? "");
  if (result === "success") {
    await setState(phone, { status: "verified" });
  } else {
    // If we know the call never connected, they missed it. Otherwise the code wasn't confirmed.
    const missed = ["no-answer", "busy", "failed", "canceled"].includes(callStatus);
    await setState(phone, { status: "failed", reason: missed ? "missed" : "not-confirmed" });
  }
  return new Response(null, { status: 204 });
}
