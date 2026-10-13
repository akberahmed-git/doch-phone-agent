// Verifying the user's own number, so Doch can call from it.
// Twilio calls the number (in English) and the user types the code shown in the app.
// Twilio then tells /api/verify/callback whether it worked.
// In memory, on globalThis so it survives hot reloads. Moves to Supabase with the rest.

export type VerifyState =
  | { status: "calling"; code: string; startedAt: number }
  | { status: "verified" }
  | { status: "failed"; reason: "missed" | "not-confirmed" | "timeout" };

type Store = {
  states: Map<string, VerifyState>;
  attempts: Map<string, number[]>; // start times per number, for the rate limit
};

const g = globalThis as unknown as { __dochVerify?: Store };
function store(): Store {
  if (!g.__dochVerify) g.__dochVerify = { states: new Map(), attempts: new Map() };
  return g.__dochVerify;
}

// Twilio's call plus a bit of slack. After this we stop waiting.
const TIMEOUT_MS = 2 * 60_000;
const MAX_ATTEMPTS_PER_HOUR = 3;

export function getState(phone: string): VerifyState | null {
  const state = store().states.get(phone) ?? null;
  if (state?.status === "calling" && Date.now() - state.startedAt > TIMEOUT_MS) {
    const timedOut: VerifyState = { status: "failed", reason: "timeout" };
    store().states.set(phone, timedOut);
    return timedOut;
  }
  return state;
}

export function setState(phone: string, state: VerifyState) {
  store().states.set(phone, state);
}

// Stops anyone using the demo to ring a number over and over.
export function allowAttempt(phone: string): boolean {
  const hourAgo = Date.now() - 60 * 60_000;
  const recent = (store().attempts.get(phone) ?? []).filter((t) => t > hourAgo);
  if (recent.length >= MAX_ATTEMPTS_PER_HOUR) return false;
  store().attempts.set(phone, [...recent, Date.now()]);
  return true;
}
