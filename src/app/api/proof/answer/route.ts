// Proof 1: the page posts the user's answer to a "Needs you" question here.

import { answerQuestion } from "@/lib/proof/questions";

export async function POST(request: Request) {
  const { id, answer } = (await request.json().catch(() => ({}))) as { id?: string; answer?: string };
  const text = (answer ?? "").trim();
  if (!id || !text) return Response.json({ error: "Missing question id or answer." }, { status: 400 });
  const ok = await answerQuestion(id, text);
  if (!ok) return Response.json({ error: "This question has already closed." }, { status: 410 });
  return Response.json({ ok: true });
}
