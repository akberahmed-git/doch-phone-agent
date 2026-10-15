// Status of our own verification call. If it ended and no code came in, mark it failed
// right away instead of making the user wait for the timeout.

import { callbackToken } from "@/lib/proof/config";
import { getState, setState } from "@/lib/verify";

export async function POST(request: Request) {
  const url = new URL(request.url);
  if (url.searchParams.get("token") !== callbackToken()) return new Response("Forbidden", { status: 403 });
  const phone = url.searchParams.get("phone") ?? "";
  const callStatus = String((await request.formData()).get("CallStatus") ?? "");
  if ((await getState(phone))?.status === "calling") {
    const missed = ["no-answer", "busy", "failed", "canceled"].includes(callStatus);
    await setState(phone, { status: "failed", reason: missed ? "missed" : "not-confirmed" });
  }
  return new Response(null, { status: 204 });
}
