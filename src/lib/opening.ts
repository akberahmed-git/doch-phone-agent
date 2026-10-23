// How Doch DE opens a call (fix 1, agreed Tue 20 Oct 2026, Doch DE v0.16).
// Used by the server (dynamic variables) and by the plan screen (preview), so both say the same thing.
//
// What the business hears, in two parts (23 Oct 2026, "answer fast"):
//   1. "Hallo, guten Tag."  a recorded clip Twilio plays the moment a person is heard
//      (public/audio/hello-de.mp3, `npm run hello:make`, played in /api/proof/connect)
//   2. the ElevenLabs First message, fixed word for word:
//      "Ich rufe für {{user_name_dativ}} an{{opening_tail}}"
// (user_name_dativ: "Herrn Ahmed"; after "für" it's the same form)
// and the server picks the tail. Both say "Ich bin eine KI-Assistentin." (AI Act Art. 50) before any
// question and before anything about the matter:
//   greeting didn't name the business: ". Ich bin eine KI-Assistentin. Bin ich richtig bei {{business_name}}?"
//   greeting named the business:       ", {{call_reason}}. Ich bin eine KI-Assistentin. Wäre es in Ordnung, …?"
//
// Name first, AI second (Akber's decision, 23 Oct 2026, replacing D-012's "AI in the first sentence"):
// "Hier ist die KI-Assistentin" as the very first words sounded like a robocall. Opening with who it's
// for sounds like a customer; the disclosure still comes in the same breath, before any question.

// "aufzeichne" if Doch DE keeps call audio, "mitschreibe" if real calls keep the transcript only.
// Change it here and in the v0.16 prompt together (handoff 20 Oct, check 1).
import { dative } from "./intro";

export const RECORD_VERB = "aufzeichne";

// "eine", not "seine/ihre": works whoever the user is. Johanna is a female voice, so "Assistentin".
export const AI_LINE = "Ich bin eine KI-Assistentin.";

// How Doch says who it's calling for. Must match the First message in ElevenLabs.
export function callingFor(name: string): string {
  return `Ich rufe für ${dative(name)} an`;
}

export const CONSENT_QUESTION = `Wäre es in Ordnung, wenn ich das Gespräch ${RECORD_VERB}?`;

// A short reason, said after the user's name: "…von Akber Ahmed, mit einer kurzen Preisfrage."
// Read from the goal (written in English, sometimes German). When unsure, the neutral fallback.
export function callReason(goal: string): string {
  const g = ` ${goal.toLowerCase()} `;
  if (/(price|prices|pricing|cost|costs|how much|quote|preis|kosten|kostet|angebot)/.test(g)) return "mit einer kurzen Preisfrage";
  if (/(repair|fix |fixed|broken|leak|leaking|not working|doesn't work|defekt|kaputt|reparatur|undicht|tropft)/.test(g)) return "wegen einer Reparatur";
  if (/(appointment|book|booking|check-up|checkup|slot|reschedule|cancel my|termin|vereinbaren)/.test(g)) return "wegen eines Termins";
  return "mit einer kurzen Frage";
}

// The business check Doch DE sees in its prompt. A question means the First message ended with it.
export function businessCheck(named: boolean, businessName: string): string {
  return named ? "(nicht nötig)" : `Bin ich richtig bei ${businessName}?`;
}

export function openingTail(named: boolean, businessName: string, reason: string): string {
  return named
    ? `, ${reason}. ${AI_LINE} ${CONSENT_QUESTION}`
    : `. ${AI_LINE} ${businessCheck(false, businessName)}`;
}

// The whole first line as the business hears it (clip plus First message), for the plan screen.
export function firstLine(userName: string, named: boolean, businessName: string, reason: string): string {
  return `Hallo, guten Tag. ${callingFor(userName)}${openingTail(named, businessName, reason)}`;
}
