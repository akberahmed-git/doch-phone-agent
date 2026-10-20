// Fix 2 (Tue 20 Oct 2026): what did Twilio hear when the call was picked up?
// Decided before Doch says a word, so the AI disclosure never goes into a welcome recording.
//
//   closed  "außerhalb unserer Sprechzeiten"            → hang up, outcome closed
//   menu    "drücken Sie die 1" (no way to stay on)     → hang up, outcome phone_menu
//           Doch can't press keys over Media Streams (claude/findings_paypal_ivr_2026-10-15.md)
//   queue   "Willkommen…", "bitte warten", or a stay-on menu ("oder bleiben Sie in der Leitung"),
//           or words Twilio isn't sure about (hold music)  → keep listening, max 2 minutes
//   human   anything else, e.g. "Praxis Atmaca, guten Tag" or "Hallo?" → hand over to Doch as today
//   empty   nothing heard                                 → first time: hand over (a silent person)

export type PickupKind = "closed" | "menu" | "queue" | "human" | "empty";

// Status lines the server publishes when it hangs up at pickup. The live screen reads them
// (useLiveCall.ts) to end the call with the right outcome, before Twilio's own "Call ended" arrives.
export const PICKUP_ENDINGS = {
  closed: "Hung up at pickup: closed",
  phone_menu: "Hung up at pickup: phone_menu",
  queue_timeout: "Hung up at pickup: queue_timeout",
} as const;

// How long Doch waits in a queue before giving up.
export const QUEUE_CAP_MS = 120_000;

// Twilio's speech confidence is 0 to 1. Hold music turned into words usually scores low.
// Provisional: pick the real cut-off from the logged pickups ("Heard at pickup" events), not a guess.
// Override with PICKUP_MIN_CONFIDENCE in Vercel without a code change.
export function minConfidence(): number {
  const v = Number(process.env.PICKUP_MIN_CONFIDENCE);
  return Number.isFinite(v) && v > 0 && v < 1 ? v : 0.3;
}

function normalise(s: string): string {
  return ` ${s.toLowerCase().replace(/[.,!?;:"„“()]/g, " ").replace(/\s+/g, " ").trim()} `;
}

const STAY_ON = [
  "bleiben sie in der leitung", "bleiben sie dran", "bitte bleiben sie", "warten sie bitte", "bitte warten sie",
  "werden automatisch verbunden", "automatisch weitergeleitet", "nächsten freien", "nächste freie",
];
const CLOSED = [
  "außerhalb", "ausserhalb", "geschlossen", "nicht erreichbar", "sprechzeiten sind", "öffnungszeiten sind",
  "geschäftszeiten sind", "sind wir nicht", "rufen sie uns während",
];
const MENU = ["drücken sie", "druecken sie", "wählen sie die", "taste"];
const QUEUE = [
  "willkommen", "verbunden", "warteschleife", "bitte warten", "etwas geduld", "nächste freie", "nächsten freien",
  "nächsten mitarbeiter", "alle leitungen", "zur zeit besetzt", "zurzeit besetzt", "momentan besetzt",
  "bitte bleiben sie dran", "ihr anruf ist uns wichtig", "einen augenblick geduld", "gespräch wird aufgezeichnet",
];

const has = (text: string, words: string[]) => words.some((w) => text.includes(w));

export function classifyPickup(speech: string, confidence: number | null): PickupKind {
  const text = normalise(speech);
  if (text.trim() === "") return "empty";
  // A menu that lets you stay on the line is a queue: wait for the person.
  if (has(text, STAY_ON)) return "queue";
  if (has(text, CLOSED)) return "closed";
  // "Für Termine die Eins" counts too, but "Was kann ich für Sie tun?" doesn't (no number).
  if (has(text, MENU) || / für .*\b(die )?(eins|zwei|drei|vier|fünf|[1-9])\b/.test(text)) return "menu";
  if (has(text, QUEUE)) return "queue";
  // Hold music heard as words. Twilio leaves Confidence out for some speech models: then trust the words.
  if (confidence !== null && confidence < minConfidence()) return "queue";
  return "human";
}
