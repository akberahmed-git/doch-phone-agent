// The Doch EN agent ID, for connecting straight from the browser when the server can't get a
// link from ElevenLabs quickly. Only works while the agent is public (see ../session/route.ts).

export async function GET() {
  const agentId = process.env.ELEVENLABS_AGENT_ID_BRIEFING;
  if (!agentId) return Response.json({ error: "Doch isn't set up on this server yet." }, { status: 500 });
  return Response.json({ agentId });
}
