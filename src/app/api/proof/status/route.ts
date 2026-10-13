// Proof 1: Twilio call progress (ringing, answered, completed).

import { publishSafe } from "@/lib/proof/captions";
import { callbackToken } from "@/lib/proof/config";

const LABELS: Record<string, string> = {
  initiated: "Dialling",
  ringing: "Ringing",
  "in-progress": "Answered",
  answered: "Answered",
  completed: "Call ended",
  busy: "Line busy",
  "no-answer": "No answer",
  failed: "Call failed",
  canceled: "Call cancelled",
};

export async function POST(request: Request) {
  const url = new URL(request.url);
  if (url.searchParams.get("token") !== callbackToken()) {
    return new Response("Forbidden", { status: 403 });
  }
  const callId = url.searchParams.get("call") ?? "";
  if (!callId) return new Response(null, { status: 204 });
  const form = await request.formData();
  const status = String(form.get("CallStatus") ?? "");
  const duration = form.get("CallDuration");
  const label = LABELS[status] ?? status;
  await publishSafe(callId, {
    type: "status",
    status: duration ? `${label} (${duration} s)` : label,
    at: new Date().toISOString(),
  });
  return new Response(null, { status: 204 });
}
