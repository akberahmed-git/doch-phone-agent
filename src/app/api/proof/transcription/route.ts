// Proof 1: Twilio posts every transcribed line here.
// Partial lines show German straight away. Final fragments are joined into whole utterances
// (see lib/proof/utterances.ts), then translated to English.

import { publish } from "@/lib/proof/captions";
import { callbackToken } from "@/lib/proof/config";
import { addFinal, flushAll } from "@/lib/proof/utterances";

export async function POST(request: Request) {
  const url = new URL(request.url);
  if (url.searchParams.get("token") !== callbackToken()) {
    return new Response("Forbidden", { status: 403 });
  }

  const form = await request.formData();
  const event = String(form.get("TranscriptionEvent") ?? "");
  const at = String(form.get("Timestamp") ?? new Date().toISOString());

  if (event === "transcription-started") {
    publish({ type: "status", status: "Live transcription started", at });
  } else if (event === "transcription-stopped") {
    flushAll();
    publish({ type: "status", status: "Live transcription stopped", at });
  } else if (event === "transcription-error") {
    publish({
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
      if (final) {
        addFinal(track, speaker, seq, german, at);
      } else {
        // Partials update one grey line per speaker until the final arrives.
        publish({ type: "line", id: `${track}-partial`, speaker, german, final: false, at });
      }
    }
  }

  return new Response(null, { status: 204 });
}
