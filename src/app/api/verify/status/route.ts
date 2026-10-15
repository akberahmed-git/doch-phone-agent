// The setup screen asks this every couple of seconds while the verification call runs.
// Once verified, the screen that started it (it knows the code) also gets its caller pass.

import { issuePass } from "@/lib/callerPass";
import { getCode, getState } from "@/lib/verify";

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const phone = params.get("phone") ?? "";
  const code = params.get("code") ?? "";
  const state = await getState(phone);
  if (!state) return Response.json({ status: "unknown" });
  // Never send the code back here; the page already has it.
  if (state.status === "calling") return Response.json({ status: "calling" });
  if (state.status === "verified") {
    const stored = await getCode(phone);
    const pass = stored && code.length === 6 && code === stored ? issuePass(phone) : undefined;
    return Response.json({ status: "verified", pass });
  }
  return Response.json(state);
}
