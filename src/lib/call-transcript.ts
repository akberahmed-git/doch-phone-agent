// After a call: fetch ElevenLabs' own transcript of what Doch DE heard and said.
// It's more reliable than our live captions: it follows the call when it switches to English,
// and it doesn't drop half-finished sentences. The captions stay for the live screen only.
//
// We don't get a conversation ID when we register the call, so we find it by time: the Doch DE
// conversation that started closest to when the user tapped Make the call.

export type TranscriptLine = { speaker: "business" | "doch"; text: string };

const BASE = "https://api.elevenlabs.io/v1/convai";
const REQUEST_TIMEOUT_MS = 8_000;
// Give up after this and use the live captions, so the report never waits long.
const DEADLINE_MS = 30_000;
// The conversation starts after dialling, ringing and the business's greeting.
const MATCH_WINDOW_SECS = { before: 15, after: 120 };

type ListItem = { conversation_id: string; start_time_unix_secs?: number; status?: string };
type Conversation = {
  status?: string;
  transcript?: Array<{ role?: string; message?: string | null }>;
};

async function get<T>(path: string): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    headers: { "xi-api-key": process.env.ELEVENLABS_API_KEY! },
    cache: "no-store",
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`ElevenLabs said ${res.status}`);
  return (await res.json()) as T;
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function findConversation(startedAtMs: number): Promise<string | null> {
  const agent = encodeURIComponent(process.env.ELEVENLABS_AGENT_ID_CALL!);
  const data = await get<{ conversations?: ListItem[] }>(`/conversations?agent_id=${agent}&page_size=10`);
  const startedAt = startedAtMs / 1000;
  const candidates = (data.conversations ?? [])
    .filter((c) => typeof c.start_time_unix_secs === "number")
    .map((c) => ({ id: c.conversation_id, offset: c.start_time_unix_secs! - startedAt }))
    .filter((c) => c.offset >= -MATCH_WINDOW_SECS.before && c.offset <= MATCH_WINDOW_SECS.after)
    .sort((a, b) => Math.abs(a.offset) - Math.abs(b.offset));
  return candidates[0]?.id ?? null;
}

// Returns the transcript, or null if ElevenLabs can't give it to us in time.
// ElevenLabs needs a few seconds after hang-up to finish the conversation, so this tries a few times.
export async function callTranscript(startedAtMs: number): Promise<TranscriptLine[] | null> {
  if (!process.env.ELEVENLABS_API_KEY || !process.env.ELEVENLABS_AGENT_ID_CALL) return null;
  let id: string | null = null;
  const deadline = Date.now() + DEADLINE_MS;
  for (let attempt = 0; attempt < 4 && Date.now() < deadline; attempt++) {
    try {
      id ??= await findConversation(startedAtMs);
      if (id) {
        const convo = await get<Conversation>(`/conversations/${encodeURIComponent(id)}`);
        const lines = (convo.transcript ?? [])
          .filter((t) => typeof t.message === "string" && t.message.trim() !== "")
          .map((t) => ({ speaker: t.role === "agent" ? ("doch" as const) : ("business" as const), text: t.message!.trim() }));
        // "done" means the conversation is finished and the transcript is complete.
        if (lines.length > 0 && convo.status === "done") return lines;
        if (lines.length > 0 && attempt === 3) return lines;
      }
    } catch (err) {
      console.error("[summary] ElevenLabs transcript:", err instanceof Error ? err.message : err);
    }
    await wait(4_000);
  }
  return null;
}
