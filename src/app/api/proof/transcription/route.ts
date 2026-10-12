// Proof 1: Twilio posts every transcribed line here.
// Partial lines show German straight away. Final lines also get an English translation.

import { publish } from "@/lib/proof/captions";
import { callbackToken } from "@/lib/proof/config";
import { toEnglish } from "@/lib/proof/translate";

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
    } catch {
      german = "";
    }
    if (german) {
      // One id per utterance per track, so partials update in place until the final arrives.
      const id = `${track}-${final ? seq : "partial"}`;
      publish({ type: "line", id, speaker, german, final, at });
      if (final) {
        // Translate without holding up Twilio's request.
        toEnglish(german)
          .then((english) => {
            if (english) publish({ type: "line", id, speaker, german, english, final, at });
          })
          .catch((err) =>
            publish({
              type: "error",
              message: err instanceof Error ? err.message : String(err),
              at: new Date().toISOString(),
            }),
          );
      }
    }
  }

  return new Response(null, { status: 204 });
}
