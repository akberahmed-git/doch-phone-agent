// Proof 1: in-memory caption store for local testing.
// Lives on globalThis so it survives hot reloads in `next dev`.
// Replaced by Supabase Realtime once the app runs on Vercel.

export type Speaker = "business" | "doch";

export type CaptionEvent =
  | {
      type: "line";
      id: string;
      speaker: Speaker;
      german: string;
      english?: string;
      final: boolean;
      at: string;
    }
  | { type: "status"; status: string; at: string }
  | { type: "error"; message: string; at: string }
  // Doch needs the user: shown as the "Needs you" sheet.
  | { type: "question"; id: string; questionEn: string; questionDe: string; options: string[]; expiresAt: string; at: string }
  // The question was answered (or timed out); the sheet closes.
  | { type: "answered"; id: string; answer: string | null; at: string };

type Listener = (event: CaptionEvent) => void;

type Store = {
  events: CaptionEvent[];
  listeners: Set<Listener>;
};

const g = globalThis as unknown as { __dochProofStore?: Store };

function store(): Store {
  if (!g.__dochProofStore) {
    g.__dochProofStore = { events: [], listeners: new Set() };
  }
  return g.__dochProofStore;
}

export function publish(event: CaptionEvent) {
  const s = store();
  s.events.push(event);
  if (s.events.length > 500) s.events.shift();
  for (const listener of s.listeners) listener(event);
}

export function history(): CaptionEvent[] {
  return [...store().events];
}

export function reset() {
  store().events = [];
}

export function subscribe(listener: Listener): () => void {
  const s = store();
  s.listeners.add(listener);
  return () => s.listeners.delete(listener);
}
