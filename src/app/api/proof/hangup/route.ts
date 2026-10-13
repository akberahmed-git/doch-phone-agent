// The user tapped End call: hang up the call through Twilio.
// The call ID is the long random ID only the caller's browser knows.

import { getCall } from "@/lib/proof/calls";
import { publishSafe } from "@/lib/proof/captions";
import { twilio } from "@/lib/twilio";

export async function POST(request: Request) {
  const { callId } = (await request.json().catch(() => ({}))) as { callId?: string };
  const call = await getCall(callId ?? "").catch(() => null);
  if (!call?.call_sid) return Response.json({ error: "This call isn't running any more." }, { status: 404 });

  await publishSafe(call.id, { type: "status", status: "You ended the call", at: new Date().toISOString() });
  const path = `/Calls/${encodeURIComponent(call.call_sid)}.json`;
  // "completed" hangs up a call in progress; "canceled" stops one that's still ringing.
  let res = await twilio(path, new URLSearchParams({ Status: "completed" }));
  if (!res.ok) res = await twilio(path, new URLSearchParams({ Status: "canceled" }));
  if (!res.ok) {
    console.error("[proof/hangup] Twilio said", res.data.code, res.data.message);
    return Response.json({ error: "Couldn't end the call. Try again." }, { status: 502 });
  }
  // Twilio's status callback then reports "Call ended", which closes the live screen as usual.
  return Response.json({ ok: true });
}
