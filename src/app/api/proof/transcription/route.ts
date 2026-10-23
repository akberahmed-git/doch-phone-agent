// Proof 1: Twilio posts every transcribed line here.
// Partial lines show German straight away. Final fragments are joined into whole utterances
// (see lib/proof/utterances.ts), then translated to English.

import { getCall } from "@/lib/proof/calls";
import { publishSafe } from "@/lib/proof/captions";
import { callbackToken } from "@/lib/proof/config";
import { addFinal, flushAll } from "@/lib/proof/utterances";

// Speed check (23 Oct 2026): how long after hand-over the business first hears Doch
// (the hello clip counts, it's Doch's voice). Logged once per call. In memory, so a second
// server instance may log a call twice; that's fine for a log.
const firstWordLogged = new Set<string>();

function logFirstWord(callId: string, connectedAt: string | null, at: string) {
  if (!connectedAt || firstWordLogged.has(callId)) return null;
  firstWordLogged.add(callId);
  const ms = Date.parse(at) - Date.parse(connectedAt);
  if (!Number.isFinite(ms)) return null;
  console.log(`[timing] first word from Doch: ${ms} ms after hand-over`);
  return publishSafe(callId, { type: "status", status: `First word from Doch: ${ms} ms after hand-over`, at });
}

export async function POST(request: Request) {
  const url = new URL(request.url);
  if (url.searchParams.get("token") !== callbackToken()) {
    return new Response("Forbidden", { status: 403 });
  }

  const call = await getCall(url.searchParams.get("call") ?? "");
  if (!call) return new Response(null, { status: 204 });
  const callId = call.id;
  const form = await request.formData();
  const event = String(form.get("TranscriptionEvent") ?? "");
  const at = String(form.get("Timestamp") ?? new Date().toISOString());

  if (event === "transcription-started") {
    await publishSafe(callId, { type: "status", status: "Live transcription started", at });
  } else if (event === "transcription-stopped") {
    await flushAll(callId, call.names);
    await publishSafe(callId, { type: "status", status: "Live transcription stopped", at });
  } else if (event === "transcription-error") {
    await publishSafe(callId, {
      type: "error",
      message: `Transcription error: ${form.get("TranscriptionError") ?? "unknown"}`,
      at,
    });
  } else if (event === "transcription-content") {
    const track = String(form.get("Track") ?? "");
    const speaker = track === "outbound_track" ? "doch" : "business";
    const final = String(form.get("Final")) === "true";
    const seq = String(form.get("SequenceId") ?? "");
    let german = "";
    try {
      german = (JSON.parse(String(form.get("TranscriptionData") ?? "{}")) as { transcript?: string })
        .transcript?.trim() ?? "";
      // The recogniser writes numbers as digits, which turns "eine KI" into "1 KI".
      german = german.replace(/\b1 (KI|Frage|Moment|Termin)\b/g, (_m, word: string) => (word === "Moment" || word === "Termin" ? `einen ${word}` : `eine ${word}`));
    } catch {
      german = "";
    }
    if (german) {
      if (speaker === "doch") await logFirstWord(callId, call.connected_at, at);
      if (final) {
        try {
          await addFinal(callId, track, seq, german, at, call.names);
        } catch (err) {
          console.error("[transcription]", err instanceof Error ? err.message : err);
        }
      } else {
        // Partials update one grey line per speaker until the final arrives.
        await publishSafe(callId, { type: "line", id: `${track}-partial`, speaker, german, final: false, at });
      }
    }
  }

  return new Response(null, { status: 204 });
}
