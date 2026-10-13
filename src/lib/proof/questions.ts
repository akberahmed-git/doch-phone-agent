// Proof 1: questions Doch asks the user mid-call ("Needs you").
// The ask_user tool's webhook waits here until the user answers on the page, or times out.
// In memory, on globalThis so it survives hot reloads.

import { randomBytes } from "node:crypto";
import { publish } from "./captions";

type Pending = { resolve: (answer: string | null) => void; timer: ReturnType<typeof setTimeout> };

const g = globalThis as unknown as { __dochQuestions?: Map<string, Pending> };
function pending(): Map<string, Pending> {
  if (!g.__dochQuestions) g.__dochQuestions = new Map();
  return g.__dochQuestions;
}

// How long the user has to answer. Must stay below the tool's response timeout in ElevenLabs (30 s).
export const ANSWER_WINDOW_MS = 25_000;

export function askUser(questionEn: string, questionDe: string, options: string[]): Promise<string | null> {
  const id = randomBytes(6).toString("hex");
  const now = Date.now();
  publish({
    type: "question",
    id,
    questionEn,
    questionDe,
    options: options.slice(0, 3),
    expiresAt: new Date(now + ANSWER_WINDOW_MS).toISOString(),
    at: new Date(now).toISOString(),
  });
  return new Promise((resolve) => {
    const timer = setTimeout(() => finish(id, null), ANSWER_WINDOW_MS);
    pending().set(id, { resolve, timer });
  });
}

// Returns false if the question is unknown or already closed.
export function answerQuestion(id: string, answer: string): boolean {
  if (!pending().has(id)) return false;
  finish(id, answer);
  return true;
}

function finish(id: string, answer: string | null) {
  const entry = pending().get(id);
  if (!entry) return;
  clearTimeout(entry.timer);
  pending().delete(id);
  publish({ type: "answered", id, answer, at: new Date().toISOString() });
  entry.resolve(answer);
}
