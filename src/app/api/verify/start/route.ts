// Starts verifying the user's own number. Every number gets a call with a code, even one
// Twilio already knows, so nobody can claim a number just by typing it.
// - New number: Twilio's own verification call. The user types the code shown in the app.
// - Number Twilio already knows: our own short call, from that same number, asking for the code.

import { callbackToken, publicBaseUrl } from "@/lib/proof/config";
import { isVerifiedCallerId, twilio } from "@/lib/twilio";
import { allowAttempt, busyForSec, getState, newCode, setState } from "@/lib/verify";

// Twilio waits this long before ringing, so people can read and remember the code first.
const RING_DELAY_S = 15;

// The screen shows a live countdown under these, from retryInSec.
const busyError = "We're already calling this number. Answer that call, or wait until the timer runs out.";
const limitError = "We've called this number a few times already.";

export async function POST(request: Request) {
  try {
    const { phone } = (await request.json().catch(() => ({}))) as { phone?: string };
    const number = (phone ?? "").replace(/[^\d+]/g, "");
    if (!/^\+\d{8,15}$/.test(number)) {
      return Response.json({ error: "That number doesn't look complete. Check it and try again." }, { status: 400 });
    }

    // A call for this number is still going. Never hand its code to a second screen.
    const current = await getState(number);
    if (current?.status === "calling") {
      return Response.json({ error: busyError, retryInSec: busyForSec(current.startedAt) }, { status: 409 });
    }

    const waitSec = await allowAttempt(number);
    if (waitSec > 0) {
      return Response.json({ error: limitError, retryInSec: waitSec }, { status: 429 });
    }

    const base = publicBaseUrl();
    const query = `token=${encodeURIComponent(callbackToken())}&phone=${encodeURIComponent(number)}`;

    if (await isVerifiedCallerId(number)) return ownCall(number, base, query);

    const { ok, data } = await twilio<{ validation_code?: string }>(
      "/OutgoingCallerIds.json",
      new URLSearchParams({ PhoneNumber: number, FriendlyName: "Doch user", CallDelay: String(RING_DELAY_S), StatusCallback: `${base}/api/verify/callback?${query}` }),
    );
    if (!ok || !data.validation_code) {
      console.error("[verify/start] Twilio said", data.code, data.message);
      // 21450: Twilio already knows it (its list can lag behind). Check it's theirs with our own call.
      if (data.code === 21450) return ownCall(number, base, query);
      return Response.json({ error: "We couldn't start the call. Check the number and try again." }, { status: 502 });
    }

    await setState(number, { status: "calling", code: data.validation_code, startedAt: Date.now() });
    return Response.json({ status: "calling", code: data.validation_code, ringsInSec: RING_DELAY_S });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("[verify/start]", message);
    return Response.json({ error: "Something went wrong on our side. Try again in a moment." }, { status: 500 });
  }
}

// Calls the number from itself and asks for the code on the keypad.
async function ownCall(number: string, base: string, query: string) {
  const code = newCode();
  await setState(number, { status: "calling", code, startedAt: Date.now() });
  const twiml =
    `<Response><Pause length="1"/>` +
    `<Gather input="dtmf" numDigits="6" timeout="20" action="${base}/api/verify/keypad?${query.replace(/&/g, "&amp;")}" method="POST">` +
    `<Say language="en-GB">Hello, this is Doch. To confirm this is your number, type the six digit code shown on your screen.</Say>` +
    `</Gather><Say language="en-GB">We didn't get a code. Goodbye.</Say></Response>`;
  const { ok, data } = await twilio("/Calls.json", new URLSearchParams({
    To: number,
    From: number,
    Twiml: twiml,
    StatusCallback: `${base}/api/verify/own-status?${query}`,
  }));
  if (!ok) {
    console.error("[verify/start] own call failed", data.code, data.message);
    await setState(number, { status: "failed", reason: "missed" });
    return Response.json({ error: "We couldn't start the call. Check the number and try again." }, { status: 502 });
  }
  return Response.json({ status: "calling", code });
}
