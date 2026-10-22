// Starts verifying the user's own number. Every number gets Twilio's own verification call
// with a code, even one Twilio already knows, so nobody can claim a number just by typing it.
// A number Twilio already knows is taken off the list first, then verified again the same way.
// (We used to call it from itself instead, but German networks send that to voicemail: 22 Oct.)

import { callbackToken, publicBaseUrl } from "@/lib/proof/config";
import { isVerifiedCallerId, removeCallerId, twilio } from "@/lib/twilio";
import { allowAttempt, busyForSec, getState, setState } from "@/lib/verify";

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

    if (await isVerifiedCallerId(number)) await removeCallerId(number);

    const askTwilio = () =>
      twilio<{ validation_code?: string }>(
        "/OutgoingCallerIds.json",
        new URLSearchParams({ PhoneNumber: number, FriendlyName: "Doch user", CallDelay: String(RING_DELAY_S), StatusCallback: `${base}/api/verify/callback?${query}` }),
      );
    let { ok, data } = await askTwilio();
    // 21450: Twilio still knows it (its list can lag behind). Take it off and ask once more.
    if (!ok && data.code === 21450) {
      await removeCallerId(number);
      ({ ok, data } = await askTwilio());
    }
    if (!ok || !data.validation_code) {
      console.error("[verify/start] Twilio said", data.code, data.message);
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
