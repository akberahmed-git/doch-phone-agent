// How Doch DE opens a call (fix 1, agreed Tue 20 Oct 2026, Doch DE v0.16).
// Used by the server (dynamic variables) and by the plan screen (preview), so both say the same thing.
//
// What the business hears (23 Oct 2026, after 5 hang-ups in the intro: purpose first, short):
//   1. "Hallo, guten Tag."  a recorded clip Twilio plays the moment a person is heard
//      (public/audio/hello-de.mp3, `npm run hello:make`, played in /api/proof/connect)
//   2. the ElevenLabs First message, fixed word for word (AI Act Art. 50 disclosure first):
//      "Ich bin die KI-Assistentin von {{user_name_dativ}}{{opening_tail}}"
// and the server picks the tail:
//   greeting named the business:       " und habe eine kurze Preisfrage. Darf ich das Gespräch dafür kurz aufzeichnen?"
//   greeting didn't name the business: " und habe eine kurze Preisfrage. Bin ich richtig bei {{business_name}}?"
//
// Why: on 23 Oct every business that hung up did so in the intro, before Doch said what it wanted.
// The old opening took up to 25 s (who for, AI, business check, reason, recording) before the point.
// Now the AI line and the purpose come in one sentence, and the actual question follows their yes.
// If they say no to recording, Doch carries on and keeps nothing (src/lib/no-recording.ts).

import { dative } from "./intro";

// Johanna is a female voice, so "Assistentin". Must match the First message in ElevenLabs.
export const ASSISTANT = "die KI-Assistentin";

export const CONSENT_QUESTION = "Darf ich das Gespräch dafür kurz aufzeichnen?";

// Asking whether you need an appointment is a question, not a booking ("without an appointment",
// "do I need an appointment"). On 23 Oct a flu-jab question to a pharmacy came out as "wegen eines Termins".
function bookingIntent(g: string): boolean {
  const cleaned = g.replace(/(without|need|needs|require|requires|need to make|have to make|necessary to make) (an |a )?(appointment|booking)/g, " ");
  return /(book |book\b|booking|make an appointment|get an appointment|schedule|reschedule|cancel my|appointment for|slot|termin (vereinbaren|machen|buchen)|einen termin)/.test(cleaned);
}

type Kind = "price" | "repair" | "appointment" | "other";

function kindOf(goal: string): Kind {
  const g = ` ${goal.toLowerCase()} `;
  if (/(price|prices|pricing|cost|costs|how much|quote|preis|kosten|kostet|angebot)/.test(g)) return "price";
  if (/(repair|fix |fixed|broken|leak|leaking|not working|doesn't work|defekt|kaputt|reparatur|undicht|tropft)/.test(g)) return "repair";
  if (bookingIntent(g)) return "appointment";
  return "other";
}

// What Doch has: "…und habe eine kurze Preisfrage." Read from the goal (English, sometimes German).
export function callPurpose(goal: string): string {
  return { price: "eine kurze Preisfrage", repair: "eine Frage zu einer Reparatur", appointment: "eine Frage zu einem Termin", other: "eine kurze Frage" }[kindOf(goal)];
}

// The older form, still a dynamic variable for prompt lines that say "Ich rufe {{call_reason}} an".
export function callReason(goal: string): string {
  return { price: "mit einer kurzen Preisfrage", repair: "wegen einer Reparatur", appointment: "wegen eines Termins", other: "mit einer kurzen Frage" }[kindOf(goal)];
}

// The business check Doch DE sees in its prompt. A question means the First message ended with it.
export function businessCheck(named: boolean, businessName: string): string {
  return named ? "(nicht nötig)" : `Bin ich richtig bei ${businessName}?`;
}

export function openingTail(named: boolean, businessName: string, purpose: string): string {
  return named ? ` und habe ${purpose}. ${CONSENT_QUESTION}` : ` und habe ${purpose}. ${businessCheck(false, businessName)}`;
}

// The whole first line as the business hears it (clip plus First message), for the plan screen.
export function firstLine(userName: string, named: boolean, businessName: string, purpose: string): string {
  return `Hallo, guten Tag. Ich bin ${ASSISTANT} von ${dative(userName)}${openingTail(named, businessName, purpose)}`;
}
