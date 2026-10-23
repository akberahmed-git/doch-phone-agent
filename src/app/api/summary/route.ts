// The app sends the finished call's transcript here and gets the written report back.

import { callRecord } from "@/lib/call-transcript";
import { forgetCall, recordingDeclined } from "@/lib/no-recording";
import { toEnglishMany } from "@/lib/proof/translate";
import { summarise, type SummaryInput } from "@/lib/summary";

// Waiting for ElevenLabs (up to 30 s) plus writing the summary.
export const maxDuration = 60;

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as (SummaryInput & { startedAt?: number; callId?: string }) | null;
  if (!body) return Response.json({ error: "Nothing to summarise yet." }, { status: 400 });

  // First choice: ElevenLabs' own transcript of the call. If it isn't available in time
  // (no start time, or ElevenLabs is slow), fall back to our live captions.
  const callId = typeof body.callId === "string" ? body.callId : undefined;
  const found = typeof body.startedAt === "number" ? await callRecord(body.startedAt, callId) : null;
  const record = found?.lines ?? null;
  const captions = Array.isArray(body.lines) ? body.lines : [];
  if (!record && captions.length === 0) {
    return Response.json({ error: "Nothing to summarise yet." }, { status: 400 });
  }
  console.log(`[summary] using ${record ? `ElevenLabs transcript (${record.length} lines)` : `live captions (${captions.length} lines)`}`);
  // Keep it to a sane size: a 7 minute call is well under this.
  const lines = record
    ? record.slice(-200).map((l) => ({ speaker: l.speaker, german: l.text.slice(0, 1000) }))
    : captions.slice(-200).map((l) => ({
        speaker: l.speaker === "doch" ? ("doch" as const) : ("business" as const),
        german: String(l.german ?? "").slice(0, 1000),
        english: l.english ? String(l.english).slice(0, 1000) : undefined,
      }));
  try {
    // The report's transcript: ElevenLabs' record, with English under each line.
    const englishPromise = record ? toEnglishMany(record.map((l) => l.text), [], record.map((l) => l.speaker)) : Promise.resolve([]);
    const summary = await summarise({
      userName: String(body.userName ?? "").slice(0, 100),
      business: String(body.business ?? "the business").slice(0, 100),
      goal: String(body.goal ?? "").slice(0, 1000),
      callType: String(body.callType ?? "").slice(0, 20),
      allowedFacts: String(body.allowedFacts ?? "").slice(0, 1000),
      times: String(body.times ?? "").slice(0, 500),
      fallback: String(body.fallback ?? "").slice(0, 20),
      secrets: String(body.secrets ?? "").slice(0, 500),
      today: String(body.today ?? new Date().toDateString()).slice(0, 40),
      lines,
      source: record ? "elevenlabs" : "captions",
      answers: Array.isArray(body.answers) ? body.answers.slice(0, 20) : [],
    });
    // The business never said a word: they hung up during the introduction, whatever the model thinks.
    if (!lines.some((l) => l.speaker === "business" && l.german.trim())) {
      summary.stage = "intro";
      summary.outcome = "not-done";
    }
    // They asked not to be recorded: the summary is all that stays. Delete the rest now.
    const dochSaid = lines.filter((l) => l.speaker === "doch").map((l) => l.german);
    if (recordingDeclined(dochSaid)) {
      await englishPromise.catch(() => null);
      const forgotten = await forgetCall(callId, found?.conversationId);
      return Response.json({ summary, recordingDeclined: true, forgotten });
    }
    const english = await englishPromise;
    const transcript = record?.map((l, i) => ({ speaker: l.speaker, text: l.text, english: english[i] && english[i] !== l.text ? english[i] : undefined }));
    return Response.json({ summary, transcript, source: record ? "elevenlabs" : "captions" });
  } catch (err) {
    console.error("[summary]", err instanceof Error ? err.message : err);
    return Response.json({ error: "Couldn't write the summary." }, { status: 502 });
  }
}
