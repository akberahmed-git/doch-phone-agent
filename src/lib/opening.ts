// How Doch DE opens a call (fix 1, agreed Tue 20 Oct 2026, Doch DE v0.16).
// Used by the server (dynamic variables) and by the plan screen (preview), so both say the same thing.
//
// What the business hears (30 Oct 2026, after 7 of 8 businesses hung up in the intro):
//   1. "Hallo, guten Tag."  a recorded clip Twilio plays the moment a person is heard
//      (public/audio/hello-de.mp3, `npm run hello:make`, played in /api/proof/connect)
//   2. the ElevenLabs First message, which is only the variable {{opening_line}}:
//      - greeting didn't name the business: "Spreche ich mit {{business_name}}?"  (one yes/no question)
//        and after their "Ja": {{ai_line}}
//      - greeting named the business: {{ai_line}} straight away
//      ai_line, greeting named the business: "Ich bin die digitale Sprachassistentin von {{user_name_dativ}} und rufe bei {{business_name}} an. Darf ich kurz eine Frage stellen?"
//      ai_line, after the check: "Ich bin die digitale Sprachassistentin von {{user_name_dativ}}. Darf ich kurz eine Frage stellen?" (the name was just said, not repeated)
//
// Why (Akber, 30 Oct): one fixed AI line for every business sounded like a script. A short question first
// is personal and easy to say yes to. The AI disclosure (AI Act Art. 50) now comes one turn later.
// If they name a different business, Doch apologises and hangs up (rule in the Doch DE prompt).
// Doch no longer asks to record, so src/lib/no-recording.ts stays dormant.

import { dative } from "./intro";

// Johanna is a female voice, so "Assistentin". Must match the First message in ElevenLabs.
export const ASSISTANT = "die digitale Sprachassistentin";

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

// The business check. If their greeting didn't name the business, Doch opens with a short yes/no
// question first ("Spreche ich mit X?") and only after the "Ja" says the AI line. If the greeting
// already named the business, the check is skipped and Doch goes straight to the AI line.
// Doch DE's prompt reads this variable: "offen" = ask first, "erledigt" = already confirmed.
export function businessCheck(named: boolean): string {
  return named ? "erledigt" : "offen";
}

export function openingTail(businessName: string): string {
  return ` und rufe bei ${businessName} an. ${EASY_QUESTION}`;
}

// The AI line. If the check already named the business, it is left out ("Ich bin die digitale
// Sprachassistentin von Herrn Ahmed. Darf ich kurz eine Frage stellen?"), so the name isn't said twice.
// If their greeting named the business, there was no check, so the line says it ("... und rufe bei X an.").
export function aiLine(userName: string, businessName: string, afterCheck: boolean): string {
  const base = `Ich bin ${ASSISTANT} von ${dative(userName)}`;
  return afterCheck ? `${base}. ${EASY_QUESTION}` : `${base}${openingTail(businessName)}`;
}

// What ElevenLabs says first (the whole First message is the {{opening_line}} variable).
export function openingLine(userName: string, businessName: string, named: boolean): string {
  return named ? aiLine(userName, businessName, false) : `Spreche ich mit ${businessName}?`;
}

// The whole first exchange as the business hears it, for the plan screen.
export function firstLine(userName: string, businessName: string): string {
  return `Hallo, guten Tag. ${openingLine(userName, businessName, false)} (Ja.) ${aiLine(userName, businessName, true)}`;
}
