// How Doch DE opens a call (fix 1, agreed Tue 20 Oct 2026, Doch DE v0.16).
// Used by the server (dynamic variables) and by the plan screen (preview), so both say the same thing.
//
// What the business hears (30 Oct 2026, after 7 of 8 businesses hung up in the intro):
//   1. "Hallo, guten Tag."  a recorded clip Twilio plays the moment a person is heard
//      (public/audio/hello-de.mp3, `npm run hello:make`, played in /api/proof/connect)
//   2. the ElevenLabs First message, fixed word for word (AI Act Art. 50 disclosure first):
//      "Ich bin die KI-gestützte Sprachassistentin von {{user_name_dativ}}{{opening_tail}}"
// and the server picks the tail. It always names the business, whether or not their greeting did:
//      " und rufe bei {{business_name}} an. Darf ich kurz eine Frage stellen?"
//
// Why: the recording question made the intro long and heavy, and people hung up before the real question.
// Now the AI line, the business name and one easy question come in two short sentences, and the actual
// question follows their yes. If the greeting names a different business, Doch apologises and hangs up
// (rule in the Doch DE prompt). Doch no longer asks to record, so src/lib/no-recording.ts stays dormant.

import { dative } from "./intro";

// Johanna is a female voice, so "Assistentin". Must match the First message in ElevenLabs.
export const ASSISTANT = "die KI-gestützte Sprachassistentin";

// The one easy question that ends the opening. Must match the Doch DE prompt.
export const EASY_QUESTION = "Darf ich kurz eine Frage stellen?";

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

// The business check Doch DE sees in its prompt. The opening now always says the business name,
// so there is no separate question. The prompt still hangs up politely if they name someone else.
export function businessCheck(): string {
  return "(nicht nötig)";
}

export function openingTail(businessName: string): string {
  return ` und rufe bei ${businessName} an. ${EASY_QUESTION}`;
}

// The whole first line as the business hears it (clip plus First message), for the plan screen.
export function firstLine(userName: string, businessName: string): string {
  return `Hallo, guten Tag. Ich bin ${ASSISTANT} von ${dative(userName)}${openingTail(businessName)}`;
}
