// After the briefing ends, the page asks here for what Doch EN collected.
// ElevenLabs needs a few seconds to analyse the conversation, so this may say "processing" first.

import { BRIEFING_FIELDS, type BriefingField, type BriefingResult } from "@/lib/briefing";
import { requireEnv } from "@/lib/proof/config";

type Conversation = {
  agent_id?: string;
  status?: "initiated" | "in-progress" | "processing" | "done" | "failed";
  analysis?: { data_collection_results?: Record<string, { value?: unknown } | unknown> } | null;
};

export async function GET(request: Request) {
  const id = new URL(request.url).searchParams.get("id") ?? "";
  if (!/^[\w-]{6,80}$/.test(id)) return Response.json({ error: "Missing conversation id." }, { status: 400 });
  try {
    requireEnv(["ELEVENLABS_API_KEY", "ELEVENLABS_AGENT_ID_BRIEFING"]);
    const res = await fetch(`https://api.elevenlabs.io/v1/convai/conversations/${id}`, {
      headers: { "xi-api-key": process.env.ELEVENLABS_API_KEY! },
      cache: "no-store",
    });
    // Not there yet, right after the call ends.
    if (res.status === 404) return Response.json({ status: "processing" });
    const data = (await res.json().catch(() => ({}))) as Conversation;
    if (!res.ok) {
      console.error("[briefing/result] ElevenLabs said", res.status);
      return Response.json({ error: "Couldn't fetch the briefing." }, { status: 502 });
    }
    // Only briefings, never someone's phone call transcript.
    if (data.agent_id !== process.env.ELEVENLABS_AGENT_ID_BRIEFING) {
      return Response.json({ error: "Not a briefing." }, { status: 404 });
    }
    if (data.status === "failed") return Response.json({ status: "failed" });
    const results = data.analysis?.data_collection_results;
    if (data.status !== "done" || !results) return Response.json({ status: "processing" });

    const fields: BriefingResult = {};
    for (const key of Object.keys(BRIEFING_FIELDS) as BriefingField[]) {
      const entry = results[key];
      const value = entry && typeof entry === "object" && "value" in entry ? (entry as { value?: unknown }).value : entry;
      if (value !== null && value !== undefined && String(value).trim() && String(value).trim().toLowerCase() !== "null") {
        fields[key] = String(value).trim();
      }
    }
    return Response.json({ status: "done", fields });
  } catch (err) {
    console.error("[briefing/result]", err instanceof Error ? err.message : err);
    return Response.json({ error: "Something went wrong on our side." }, { status: 500 });
  }
}
