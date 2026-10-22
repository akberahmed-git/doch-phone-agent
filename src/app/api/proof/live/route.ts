// The live call screen asks this every few seconds for ElevenLabs' own transcript of the call so far.
// Doch's lines there are exactly what it said, and the business's lines are what Doch heard and
// acted on. The Twilio captions re-recognise both sides from the phone audio, in German only, so
// they garble English calls and Doch's own words (16 Oct self-test: "Akber Ahmed will be home"
// showed as "where are you hanging out?").
// If ElevenLabs has nothing yet, this returns no lines and the screen keeps the captions.

import { liveTranscript } from "@/lib/call-transcript";
import { getCall } from "@/lib/proof/calls";
import { toEnglishMany } from "@/lib/proof/translate";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const call = await getCall(url.searchParams.get("call") ?? "").catch(() => null);
  if (!call) return Response.json({ error: "Unknown call." }, { status: 400 });
  // Lines the screen already has. The last one is sent again, in case it was still being finished.
  const have = Math.max(0, Number(url.searchParams.get("have") ?? 0) || 0);
  const created = (call as unknown as { created_at?: string }).created_at;
  const startedAt = created ? new Date(created).getTime() : Date.now();
  try {
    const t0 = Date.now();
    const { conversationId, lines, startSecs } = await liveTranscript(call.id, startedAt, url.searchParams.get("conv") ?? undefined);
    const fetched = Date.now();
    const from = Math.max(0, Math.min(have, lines.length) - 1);
    const fresh = lines.slice(from);
    const english = fresh.length > 0 ? await toEnglishMany(fresh.map((l) => l.text), call.names ?? [], fresh.map((l) => l.speaker)) : [];
    // Latency log (fix 7): how long after a line started it's ready for the screen. The screen asks every 2.5 s on top.
    const brandNew = lines.slice(have);
    if (brandNew.length > 0) {
      const ready = Date.now();
      const lags = brandNew.map((l) => (startSecs && typeof l.secs === "number" ? `${l.speaker} ${((ready - (startSecs + l.secs) * 1000) / 1000).toFixed(1)}s` : `${l.speaker} ?`));
      console.log(`[timing] elevenlabs: ${brandNew.length} new line(s), ready after line start: ${lags.join(", ")} (fetch ${fetched - t0} ms, translate ${ready - fetched} ms)`);
    }
    return Response.json(
      {
        conversation: conversationId,
        lines: fresh.map((l, i) => ({ index: from + i, speaker: l.speaker, text: l.text, english: english[i] })),
      },
      { headers: { "cache-control": "no-store" } },
    );
  } catch (err) {
    console.error("[proof/live]", err instanceof Error ? err.message : err);
    return Response.json({ conversation: null, lines: [] }, { headers: { "cache-control": "no-store" } });
  }
}
