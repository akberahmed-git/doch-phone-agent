// May this number call right now, and how many test calls are left? Asked before the briefing, so
// nobody talks to Doch for two minutes only to hear that it can't call. The call route checks again.

import { checkPass } from "@/lib/callerPass";
import { allowance } from "@/lib/limits";

export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as { phone?: string; pass?: string };
  const number = (body.phone ?? "").replace(/[^\d+]/g, "");
  // Only the browser that verified this number can ask about it.
  if (!checkPass(number, body.pass)) return Response.json({ error: "Not this browser's number." }, { status: 403 });
  try {
    return Response.json(await allowance(number));
  } catch (err) {
    console.error("[allowance]", err instanceof Error ? err.message : err);
    return Response.json({ error: "Couldn't check." }, { status: 500 });
  }
}
