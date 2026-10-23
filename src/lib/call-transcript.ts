// After a call: fetch ElevenLabs' own transcript of what Doch DE heard and said.
// It's more reliable than our live captions: it follows the call when it switches to English,
// it has Doch's exact words, and it doesn't drop half-finished sentences. The captions stay
// for the live screen only.
//
// We find the conversation by our own call ID, which /api/proof/connect passes to Doch DE as the
// call_id dynamic variable. Matching by start time alone failed silently on the 15 Oct Praxis
// Atmaca call and the report fell back to the captions. Time is only the fallback now.

// secs: when the line started, in seconds from the start of the conversation (for latency logs).
export type TranscriptLine = { speaker: "business" | "doch"; text: string; secs?: number };

const BASE = "https://api.elevenlabs.io/v1/convai";
const REQUEST_TIMEOUT_MS = 8_000;
// Give up after this and use the live captions, so the report never waits long.
const DEADLINE_MS = 30_000;
// The conversation starts after dialling, ringing and the business's greeting.
// Wide on purpose: ringing plus a long greeting can take a while. call_id does the real matching.
const MATCH_WINDOW_SECS = { before: 15, after: 300 };

type ListItem = { conversation_id: string; start_time_unix_secs?: number; status?: string };
type Conversation = {
  status?: string;
  transcript?: Array<{ role?: string; message?: string | null; time_in_call_secs?: number }>;
  metadata?: { start_time_unix_secs?: number };
  conversation_initiation_client_data?: { dynamic_variables?: Record<string, unknown> };
};

// Voice direction tags like "[warmly]" are in the agent's text but never spoken.
const stripTags = (text: string) => text.replace(/\[[a-z][a-z -]*\]\s*/gi, "").trim();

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

// Newest conversations within the time window, closest to the start first.
async function candidates(startedAtMs: number): Promise<string[]> {
  const agent = encodeURIComponent(process.env.ELEVENLABS_AGENT_ID_CALL!);
  const data = await get<{ conversations?: ListItem[] }>(`/conversations?agent_id=${agent}&page_size=20`);
  const startedAt = startedAtMs / 1000;
  return (data.conversations ?? [])
    .filter((c) => typeof c.start_time_unix_secs === "number")
    .map((c) => ({ id: c.conversation_id, offset: c.start_time_unix_secs! - startedAt }))
    .filter((c) => c.offset >= -MATCH_WINDOW_SECS.before && c.offset <= MATCH_WINDOW_SECS.after)
    .sort((a, b) => Math.abs(a.offset) - Math.abs(b.offset))
    .map((c) => c.id);
}

const toLines = (convo: Conversation): TranscriptLine[] =>
  (convo.transcript ?? [])
    .filter((t) => typeof t.message === "string" && stripTags(t.message) !== "")
    .map((t) => ({
      speaker: t.role === "agent" ? ("doch" as const) : ("business" as const),
      text: stripTags(t.message!),
      ...(typeof t.time_in_call_secs === "number" ? { secs: t.time_in_call_secs } : {}),
    }));

// Returns the transcript, or null if ElevenLabs can't give it to us in time.
// ElevenLabs needs a few seconds after hang-up to finish the conversation, so this tries a few times.
// callId is our own call ID. Without it (older app versions) we fall back to the closest start time.
export async function callTranscript(startedAtMs: number, callId?: string): Promise<TranscriptLine[] | null> {
  return (await callRecord(startedAtMs, callId))?.lines ?? null;
}

// Same as callTranscript, plus the ElevenLabs conversation ID (needed to delete it when the
// business asked not to be recorded, see src/lib/no-recording.ts).
export async function callRecord(
  startedAtMs: number,
  callId?: string,
): Promise<{ conversationId: string; lines: TranscriptLine[] } | null> {
  if (!process.env.ELEVENLABS_API_KEY || !process.env.ELEVENLABS_AGENT_ID_CALL) return null;
  let id: string | null = null;
  let why = "no attempt finished";
  const deadline = Date.now() + DEADLINE_MS;
  for (let attempt = 0; attempt < 4 && Date.now() < deadline; attempt++) {
    try {
      let convo: Conversation | null = null;
      if (id) {
        convo = await get<Conversation>(`/conversations/${encodeURIComponent(id)}`);
      } else {
        const ids = await candidates(startedAtMs);
        if (ids.length === 0) why = "no Doch DE conversation started near this call";
        for (const candidate of ids) {
          const c = await get<Conversation>(`/conversations/${encodeURIComponent(candidate)}`);
          const theirs = c.conversation_initiation_client_data?.dynamic_variables?.call_id;
          if (!callId || String(theirs) === callId) {
            id = candidate;
            convo = c;
            break;
          }
        }
        if (ids.length > 0 && !id) why = `none of ${ids.length} nearby conversations has call_id ${callId}`;
      }
      if (convo) {
        const lines = toLines(convo);
        // "done" means the conversation is finished and the transcript is complete.
        if (lines.length > 0 && (convo.status === "done" || attempt === 3)) {
          console.log(`[summary] ElevenLabs conversation ${id} (${convo.status}, ${lines.length} lines)`);
          return { conversationId: id!, lines };
        }
        why = `conversation ${id} not finished yet (${convo.status ?? "no status"}, ${lines.length} lines)`;
      }
    } catch (err) {
      why = err instanceof Error ? err.message : String(err);
    }
    await wait(4_000);
  }
  console.error(`[summary] No ElevenLabs transcript, using live captions: ${why}`);
  return null;
}

// During the call: the conversation so far, so the live screen can show what Doch actually said
// and heard instead of re-recognised captions. ElevenLabs may not fill the transcript until a
// turn is finished (or at all while the call runs); then this returns no lines and the screen
// keeps the captions.
// knownId is the conversation ID from an earlier poll. It's only trusted if its call_id matches.
export async function liveTranscript(
  callId: string,
  startedAtMs: number,
  knownId?: string,
): Promise<{ conversationId: string | null; lines: TranscriptLine[]; startSecs?: number }> {
  if (!process.env.ELEVENLABS_API_KEY || !process.env.ELEVENLABS_AGENT_ID_CALL) return { conversationId: null, lines: [] };
  const ours = (c: Conversation) => String(c.conversation_initiation_client_data?.dynamic_variables?.call_id) === callId;
  if (knownId && /^[A-Za-z0-9_-]{8,80}$/.test(knownId)) {
    const c = await get<Conversation>(`/conversations/${encodeURIComponent(knownId)}`);
    if (ours(c)) return { conversationId: knownId, lines: toLines(c), startSecs: c.metadata?.start_time_unix_secs };
  }
  for (const candidate of await candidates(startedAtMs)) {
    const c = await get<Conversation>(`/conversations/${encodeURIComponent(candidate)}`);
    if (ours(c)) return { conversationId: candidate, lines: toLines(c), startSecs: c.metadata?.start_time_unix_secs };
  }
  return { conversationId: null, lines: [] };
}

// Deletes the conversation in ElevenLabs: its audio, transcript and analysis.
// Returns true if it's gone (or was never there).
export async function deleteConversation(conversationId: string): Promise<boolean> {
  if (!process.env.ELEVENLABS_API_KEY || !/^[A-Za-z0-9_-]{8,80}$/.test(conversationId)) return false;
  const res = await fetch(`${BASE}/conversations/${encodeURIComponent(conversationId)}`, {
    method: "DELETE",
    headers: { "xi-api-key": process.env.ELEVENLABS_API_KEY },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (res.ok || res.status === 404) return true;
  console.error(`[no-recording] ElevenLabs wouldn't delete ${conversationId}: ${res.status} ${(await res.text()).slice(0, 200)}`);
  return false;
}
