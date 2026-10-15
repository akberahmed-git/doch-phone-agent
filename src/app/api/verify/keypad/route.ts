// Our own verification call (for numbers Twilio already knows) sends the typed code here.

import { callbackToken } from "@/lib/proof/config";
import { getState, markVerified, setState } from "@/lib/verify";

function say(text: string) {
  return new Response(`<Response><Say language="en-GB">${text}</Say><Hangup/></Response>`, {
    headers: { "content-type": "text/xml" },
  });
}

export async function POST(request: Request) {
  const url = new URL(request.url);
  if (url.searchParams.get("token") !== callbackToken()) return new Response("Forbidden", { status: 403 });
  const phone = url.searchParams.get("phone") ?? "";
  const digits = String((await request.formData()).get("Digits") ?? "");

  const state = await getState(phone);
  if (state?.status === "calling" && digits.length === 6 && digits === state.code) {
    await markVerified(phone);
    return say("Thank you. Your number is confirmed. You can go back to Doch now.");
  }
  if (state?.status === "calling") await setState(phone, { status: "failed", reason: "not-confirmed" });
  return say("Sorry, that code didn't match. Try again in the app.");
}
