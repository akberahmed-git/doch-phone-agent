// The live call screen asks this about once a second for its own call's new events.
// The call ID is a long random ID that only the caller's browser knows.

import { eventsSince } from "@/lib/proof/captions";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const callId = url.searchParams.get("call") ?? "";
  const after = Number(url.searchParams.get("after") ?? 0) || 0;
  if (!/^[0-9a-f-]{36}$/i.test(callId)) return Response.json({ error: "Unknown call." }, { status: 400 });
  try {
    return Response.json({ events: await eventsSince(callId, after) }, { headers: { "cache-control": "no-store" } });
  } catch (err) {
    console.error("[proof/events]", err instanceof Error ? err.message : err);
    return Response.json({ error: "Couldn't load the call." }, { status: 502 });
  }
}
