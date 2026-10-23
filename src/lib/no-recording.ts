// When the business says no to being recorded, Doch carries on without recording (23 Oct 2026).
// To keep that promise, nothing from the call is kept once the report is written:
//   - ElevenLabs: the whole conversation (audio, transcript, analysis) is deleted
//   - Supabase: the call's live screen events (captions, what was heard at pickup) and caption fragments
//   - the browser: the report keeps the written summary only, no transcript or captions
// The call row stays (number, plan, times) for the call limits, and so do the user's own answers.
//
// How we know: Doch DE says this line word for word when they decline (rule in the Doch DE prompt).

import { deleteConversation } from "@/lib/call-transcript";
import { db } from "@/lib/db";

export const NO_RECORDING_LINE = "Kein Problem, dann zeichne ich nichts auf.";

// True if Doch said it won't record. Matched loosely: captions write "zeichne ich nichts auf" too.
export function recordingDeclined(dochLines: string[]): boolean {
  return dochLines.some((l) => /zeichne ich nichts auf/i.test(l));
}

export type Forgotten = { elevenlabs: boolean; captions: boolean };

export async function forgetCall(callId: string | undefined, conversationId: string | undefined): Promise<Forgotten> {
  const elevenlabs = conversationId ? await deleteConversation(conversationId).catch(() => false) : true;
  let captions = true;
  if (callId && /^[0-9a-f-]{36}$/i.test(callId)) {
    const [events, fragments] = await Promise.all([
      db().from("call_events").delete().eq("call_id", callId),
      db().from("utterances").delete().eq("call_id", callId),
    ]);
    captions = !events.error && !fragments.error;
    if (!captions) console.error("[no-recording] couldn't delete captions:", events.error?.message ?? fragments.error?.message);
  }
  console.log(`[no-recording] call ${callId ?? "?"}: ElevenLabs ${elevenlabs ? "deleted" : "NOT deleted"}, captions ${captions ? "deleted" : "NOT deleted"}`);
  return { elevenlabs, captions };
}
