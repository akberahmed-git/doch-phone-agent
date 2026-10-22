// Proof 1: the ask_user tool's webhook. ElevenLabs calls this when Doch DE needs the user.
// We show the question on the page and hold the request until the user answers (or 25 s pass).
// The JSON we return goes back to the model, which passes the answer on in German.

import { latestConnectedCall } from "@/lib/proof/calls";
import { publishSafe } from "@/lib/proof/captions";
import { callbackToken } from "@/lib/proof/config";
import { askUser } from "@/lib/proof/questions";

// The webhook can run for up to 25 s while the user answers.
export const maxDuration = 60;

type Body = {
  call_id?: string;
  question_en?: string;
  question_de?: string;
  why_en?: string; // why Doch is asking instead of deciding (explain choices)
  options?: string[] | string;
};

export async function POST(request: Request) {
  const url = new URL(request.url);
  if (url.searchParams.get("token") !== callbackToken()) {
    return new Response("Forbidden", { status: 403 });
  }

  const body = (await request.json().catch(() => ({}))) as Body;
  // ElevenLabs sends the call ID we gave it when the call started (dynamic variable call_id).
  const given = (url.searchParams.get("call_id") ?? body.call_id ?? "").trim();
  const callId = /^[0-9a-f-]{36}$/i.test(given) ? given : await latestConnectedCall();
  if (!callId) {
    return Response.json({ status: "no_answer", instruction: "The user can't be reached right now. In the language you are speaking with them, say the user will get back to them." });
  }
  const questionEn = (body.question_en ?? "").trim() || "Doch needs your answer.";
  const questionDe = (body.question_de ?? "").trim();
  const why = (body.why_en ?? "").trim().slice(0, 200);
  const rawOptions = Array.isArray(body.options)
    ? body.options
    : String(body.options ?? "").split(/\s*[|;\n]\s*/);
  const options = rawOptions.map((o) => String(o).trim()).filter(Boolean).slice(0, 3);

  await publishSafe(callId, { type: "status", status: `Needs you: "${questionEn}"`, at: new Date().toISOString() });
  let answer: string | null = null;
  try {
    answer = await askUser(callId, questionEn, questionDe, options, why);
  } catch (err) {
    console.error("[proof/ask]", err instanceof Error ? err.message : err);
  }

  if (answer === null) {
    await publishSafe(callId, { type: "status", status: "No answer from the user in time", at: new Date().toISOString() });
    return Response.json({
      status: "no_answer",
      instruction:
        "The user did not answer in time. In the language you are speaking with them, say the user will clarify it and get back to them.",
    });
  }
  await publishSafe(callId, { type: "status", status: `User answered: "${answer}"`, at: new Date().toISOString() });
  return Response.json({
    status: "answered",
    answer,
    instruction:
      "Pass this answer on in the language you are speaking with them (German unless they switched to English), in one short sentence. Do not add anything the user did not say. Do not ask the user this again.",
  });
}
