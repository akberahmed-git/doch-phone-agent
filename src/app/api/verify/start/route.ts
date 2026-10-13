// Starts verifying the user's own number. If Twilio already knows it, we're done straight away.
// Otherwise Twilio calls the number and we return the 6-digit code the user types on their phone.

import { callbackToken, publicBaseUrl } from "@/lib/proof/config";
import { isVerifiedCallerId, twilio } from "@/lib/twilio";
import { allowAttempt, getState, setState } from "@/lib/verify";

export async function POST(request: Request) {
  try {
    const { phone } = (await request.json().catch(() => ({}))) as { phone?: string };
    const number = (phone ?? "").replace(/[^\d+]/g, "");
    if (!/^\+\d{8,15}$/.test(number)) {
      return Response.json({ error: "That number doesn't look complete. Check it and try again." }, { status: 400 });
    }

    if (await isVerifiedCallerId(number)) {
      await setState(number, { status: "verified" });
      return Response.json({ status: "verified", already: true });
    }

    // A call for this number is still going: show the same code again instead of calling twice.
    const current = await getState(number);
    if (current?.status === "calling") {
      return Response.json({ status: "calling", code: current.code });
    }

    if (!(await allowAttempt(number))) {
      return Response.json({ error: "We've called this number a few times already. Try again in an hour." }, { status: 429 });
    }

    const callback = `${publicBaseUrl()}/api/verify/callback?token=${encodeURIComponent(callbackToken())}&phone=${encodeURIComponent(number)}`;
    const { ok, data } = await twilio<{ validation_code?: string }>(
      "/OutgoingCallerIds.json",
      new URLSearchParams({ PhoneNumber: number, FriendlyName: "Doch user", CallDelay: "3", StatusCallback: callback }),
    );
    if (!ok || !data.validation_code) {
      console.error("[verify/start] Twilio said", data.code, data.message);
      // 21450: Twilio says it's already verified (it can lag behind the list).
      if (data.code === 21450) {
        await setState(number, { status: "verified" });
        return Response.json({ status: "verified", already: true });
      }
      return Response.json({ error: "We couldn't start the call. Check the number and try again." }, { status: 502 });
    }

    await setState(number, { status: "calling", code: data.validation_code, startedAt: Date.now() });
    return Response.json({ status: "calling", code: data.validation_code });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("[verify/start]", message);
    return Response.json({ error: "Something went wrong on our side. Try again in a moment." }, { status: 500 });
  }
}
