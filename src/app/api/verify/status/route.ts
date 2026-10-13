// The setup screen asks this every couple of seconds while the verification call runs.

import { getState } from "@/lib/verify";

export async function GET(request: Request) {
  const phone = new URL(request.url).searchParams.get("phone") ?? "";
  const state = await getState(phone);
  if (!state) return Response.json({ status: "unknown" });
  // Never send the code back here; the page already has it.
  return Response.json(state.status === "calling" ? { status: "calling" } : state);
}
