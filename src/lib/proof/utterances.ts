// Joins the transcriber's fragments into whole sentences before translating.
// Deepgram often finalises half a sentence at a time ("Akber Ahmed hat mich gebeten, das" /
// "zu übernehmen."). Translating each fragment alone gives odd English, so fragments from the
// same speaker are collected until they pause or the other side starts talking.
//
// On Vercel there's no server that stays running between requests, so the open sentence lives
// in Supabase, and the "have they paused?" check runs in after(), once Twilio has its reply.

import { after } from "next/server";
import { check, db } from "@/lib/db";
import { publish, publishSafe, type Speaker } from "./captions";
import { toEnglish } from "./translate";

const PAUSE_MS = 1200;
const TRACKS = ["inbound_track", "outbound_track"];

type Taken = { line_id: string; body: string };

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const speakerOf = (track: string): Speaker => (track === "outbound_track" ? "doch" : "business");

async function take(callId: string, track: string, version: number | null): Promise<Taken | null> {
  const rows = check(
    await db().rpc("take_utterance", { p_call: callId, p_track: track, p_version: version }),
    "close sentence",
  ) as Taken[] | null;
  return rows?.[0] ?? null;
}

async function translateAndPublish(callId: string, track: string, taken: Taken, names: string[], why: "pause" | "other side" | "call ended" = "pause") {
  try {
    const t0 = Date.now();
    const english = await toEnglish(taken.body, names);
    // Latency log (fix 7). After a pause, the English goes out PAUSE_MS + this long after the last words were recognised.
    console.log(`[timing] caption ${speakerOf(track)}: closed by ${why}${why === "pause" ? ` (+${PAUSE_MS} ms wait)` : ""}, translate ${Date.now() - t0} ms`);
    if (english) {
      await publish(callId, {
        type: "line",
        id: taken.line_id,
        speaker: speakerOf(track),
        german: taken.body,
        english,
        final: true,
        at: new Date().toISOString(),
      });
    }
  } catch (err) {
    await publishSafe(callId, { type: "error", message: err instanceof Error ? err.message : String(err), at: new Date().toISOString() });
  }
}

export async function addFinal(callId: string, track: string, seq: string, german: string, at: string, names: string[]) {
  // The other side started talking: close their sentence now.
  const other = TRACKS.find((t) => t !== track)!;
  const closed = await take(callId, other, null);
  if (closed) after(() => translateAndPublish(callId, other, closed, names, "other side"));

  const rows = check(
    await db().rpc("add_fragment", { p_call: callId, p_track: track, p_line: `${track}-${seq}`, p_body: german }),
    "add fragment",
  ) as Array<{ line_id: string; body: string; version: number }>;
  const open = rows[0];
  await publish(callId, { type: "line", id: open.line_id, speaker: speakerOf(track), german: open.body, final: true, at });

  // If nothing more arrives for this speaker within the pause, the sentence is finished.
  after(async () => {
    await wait(PAUSE_MS);
    const done = await take(callId, track, open.version);
    if (done) await translateAndPublish(callId, track, done, names);
  });
}

// The call is over: close and translate whatever is still open.
export async function flushAll(callId: string, names: string[]) {
  for (const track of TRACKS) {
    const closed = await take(callId, track, null);
    if (closed) after(() => translateAndPublish(callId, track, closed, names, "call ended"));
  }
}
