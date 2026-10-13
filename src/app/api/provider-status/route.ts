// Is ElevenLabs (the voice service Doch runs on) having problems right now?
// Reads their public status page, so the app can say "this isn't you" instead of spinning.

const STATUS_URL = "https://status.elevenlabs.io/api/v2/summary.json";
// The parts of ElevenLabs a Doch call depends on.
const WATCHED = ["Conversations", "Telephony", "Quality"];

type Summary = {
  components?: Array<{ name: string; status: string }>;
  incidents?: Array<{ name: string; status: string; incident_updates?: Array<{ body: string }> }>;
};

export async function GET() {
  try {
    const res = await fetch(STATUS_URL, { signal: AbortSignal.timeout(5_000), next: { revalidate: 60 } });
    if (!res.ok) throw new Error(`status page said ${res.status}`);
    const data = (await res.json()) as Summary;
    const affected = (data.components ?? []).filter((c) => WATCHED.includes(c.name) && c.status !== "operational");
    const incident = (data.incidents ?? []).find((i) => i.status !== "resolved");
    return Response.json({
      degraded: affected.length > 0,
      incident: affected.length > 0 ? (incident?.name ?? null) : null,
      checkedAt: new Date().toISOString(),
    });
  } catch (err) {
    // If we can't tell, say nothing rather than guess.
    console.error("[provider-status]", err instanceof Error ? err.message : err);
    return Response.json({ degraded: false, incident: null, unknown: true });
  }
}
