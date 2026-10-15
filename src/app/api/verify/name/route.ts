// After setup, labels the user's verified number in Twilio with the name they entered,
// so the Verified Caller IDs list shows who each number belongs to.
// Only touches entries this app created (named "Doch ..."), never ones added by hand.
// Best effort: if anything fails, setup carries on and the entry keeps its old name.

import { twilio } from "@/lib/twilio";
import { checkPass } from "@/lib/callerPass";

type CallerId = { sid: string; phone_number: string; friendly_name: string };

export async function POST(request: Request) {
  try {
    const { phone, name, pass } = (await request.json().catch(() => ({}))) as { phone?: string; name?: string; pass?: string };
    const number = (phone ?? "").replace(/[^\d+]/g, "");
    const clean = (name ?? "").replace(/\s+/g, " ").trim();
    if (!/^\+\d{8,15}$/.test(number) || !clean) return Response.json({ renamed: false }, { status: 400 });

    // Only the browser that verified this number can label it.
    if (!checkPass(number, pass)) return Response.json({ renamed: false }, { status: 403 });

    const { ok, data } = await twilio<{ outgoing_caller_ids?: CallerId[] }>(`/OutgoingCallerIds.json?PhoneNumber=${encodeURIComponent(number)}`);
    const entry = ok ? data.outgoing_caller_ids?.find((c) => c.phone_number === number) : undefined;
    if (!entry || !entry.friendly_name.startsWith("Doch")) return Response.json({ renamed: false });

    // Twilio allows 64 characters.
    const friendlyName = `Doch: ${clean}`.slice(0, 64);
    if (entry.friendly_name === friendlyName) return Response.json({ renamed: true });

    const res = await twilio(`/OutgoingCallerIds/${entry.sid}.json`, new URLSearchParams({ FriendlyName: friendlyName }));
    if (!res.ok) console.error("[verify/name] Twilio said", res.data.code, res.data.message);
    return Response.json({ renamed: res.ok });
  } catch (err) {
    console.error("[verify/name]", err instanceof Error ? err.message : String(err));
    return Response.json({ renamed: false }, { status: 500 });
  }
}
