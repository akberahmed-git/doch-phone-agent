// Proof 1: the ask_user tool's webhook. ElevenLabs calls this when Doch DE needs the user.
// We show the question on the page and hold the request until the user answers (or 25 s pass).
// The JSON we return goes back to the model, which passes the answer on in German.

import { publish } from "@/lib/proof/captions";
import { callbackToken } from "@/lib/proof/config";
import { askUser } from "@/lib/proof/questions";

type Body = {
  question_en?: string;
  question_de?: string;
  options?: string[] | string;
};

export async function POST(request: Request) {
  const url = new URL(request.url);
  if (url.searchParams.get("token") !== callbackToken()) {
    return new Response("Forbidden", { status: 403 });
  }

  const body = (await request.json().catch(() => ({}))) as Body;
  const questionEn = (body.question_en ?? "").trim() || "Doch needs your answer.";
  const questionDe = (body.question_de ?? "").trim();
  const rawOptions = Array.isArray(body.options)
    ? body.options
    : String(body.options ?? "").split(/\s*[|;\n]\s*/);
  const options = rawOptions.map((o) => String(o).trim()).filter(Boolean).slice(0, 3);

  publish({ type: "status", status: `Needs you: "${questionEn}"`, at: new Date().toISOString() });
  const answer = await askUser(questionEn, questionDe, options);

  if (answer === null) {
    publish({ type: "status", status: "No answer from the user in time", at: new Date().toISOString() });
    return Response.json({
      status: "no_answer",
      instruction: "The user did not answer in time. Say the user will clarify it and get back to them.",
    });
  }
  publish({ type: "status", status: `User answered: "${answer}"`, at: new Date().toISOString() });
  return Response.json({
    status: "answered",
    answer,
    instruction: "Pass this answer on in German, in one short sentence. Do not add anything the user did not say.",
  });
}
