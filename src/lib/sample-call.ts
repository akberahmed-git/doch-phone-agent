// The scripted sample call: Ms Malone books a check-up at Praxis Yilmaz. Everyone in it is made up
// and nothing here talks to Twilio, ElevenLabs or our own server. It shows what a call looks like
// to people who don't want to verify a phone number first.

import type { Plan } from "@/components/doch/types";
import type { CallSummary } from "./summary";

export type ScriptLine = { speaker: "business" | "doch"; german: string; english: string };
export type BriefingLine = { role: "doch" | "you"; text: string };
export type SampleChoice = "take" | "morning" | "leave" | "timeout";

export const SAMPLE_USER = { fullName: "Sarah Malone", firstName: "Sarah", spoken: "Frau Malone" };

type Day = { iso: string; short: string; english: string; german: string };

function dayFrom(monday: Date, offset: number): Day {
  const d = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + offset);
  const germanMonth = d.toLocaleDateString("de-DE", { month: "long" });
  const weekday = d.toLocaleDateString("de-DE", { weekday: "long" });
  return {
    iso: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`,
    short: d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" }).replace(",", ""),
    english: d.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" }).replace(",", ""),
    german: `${weekday}, den ${d.getDate()}. ${germanMonth}`,
  };
}

// The dates move with today, so the sample never books a day in the past.
export function makeSample(today = new Date()) {
  // The Monday at least a week away.
  const monday = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 7);
  while (monday.getDay() !== 1) monday.setDate(monday.getDate() + 1);
  const tue = dayFrom(monday, 1);
  const wed = dayFrom(monday, 2);
  const thu = dayFrom(monday, 3);
  const nextTue = dayFrom(monday, 8);

  const plan: Plan = {
    contactName: "Praxis Yilmaz",
    // From the block of Berlin numbers reserved for films and fiction, so it can never ring anyone.
    phone: "+493023125042",
    germanName: "Praxis Yilmaz",
    connection: "Patient",
    personal: false,
    goal: "Book a check-up appointment",
    callType: "appointment",
    secrets: "",
    facts: "",
    times: `${tue.short} or ${wed.short}, 9:00 to 12:00`,
    proxyChoice: "german",
    proxyOther: "",
    ifNotPossible: "check",
  };

  // The briefing. Doch's first line is the real one (Doch EN's first message).
  const briefing: BriefingLine[] = [
    { role: "doch", text: `Hi ${SAMPLE_USER.firstName}, I'm Doch. I'll call Praxis Yilmaz for you. What's it about?` },
    { role: "you", text: "I need a check-up. I'm already a patient there." },
    { role: "doch", text: "Okay, a check-up. When could you go?" },
    { role: "you", text: `${tue.english} or ${wed.english}, between 9 and 12.` },
    { role: "doch", text: "If they can't do those, should I take the earliest they offer, or check with you first?" },
    { role: "you", text: "Check with me first." },
    { role: "doch", text: "Will do. The call comes from your number, so they'll see it. Are you ready to make the call?" },
    { role: "you", text: "Yes, go ahead." },
  ];

  const opening: ScriptLine[] = [
    { speaker: "business", german: "Praxis Yilmaz, guten Tag.", english: "Praxis Yilmaz, hello." },
    {
      speaker: "doch",
      german: "Guten Tag! Ich bin die digitale Sprachassistentin von Frau Malone und rufe bei Praxis Yilmaz an. Darf ich kurz eine Frage stellen?",
      english: "Hello! I'm Ms Malone's digital voice assistant, calling Praxis Yilmaz. May I ask a quick question?",
    },
    { speaker: "business", german: "Ja, worum geht es denn?", english: "Yes, what's it about?" },
    {
      speaker: "doch",
      german: `Frau Malone ist Patientin bei Ihnen und möchte einen Termin für einen Check-up. Geht es am ${tue.german}, oder am ${wed.german}, jeweils vormittags?`,
      english: `Ms Malone is a patient of yours and would like a check-up appointment. Would ${tue.english} or ${wed.english} work, in the morning?`,
    },
    {
      speaker: "business",
      german: `Da sind wir leider schon voll. Ich hätte noch ${thu.german}, um 14:30 Uhr.`,
      english: `I'm afraid we're already full then. I could do ${thu.english} at 14:30.`,
    },
    { speaker: "doch", german: "Einen Moment bitte, ich frage kurz nach.", english: "One moment please, I'll just check." },
  ];

  const options: Record<Exclude<SampleChoice, "timeout">, string> = {
    take: `Yes, take ${thu.short}, 14:30`,
    morning: "Take their next free morning",
    leave: "No, don't book anything",
  };

  const question = {
    questionEn: `They're full on both your mornings. They can do ${thu.short} at 14:30. Should I take it?`,
    questionDe: `Ich hätte noch ${thu.german}, um 14:30 Uhr.`,
    why: "It's outside the times you gave.",
    options: Object.values(options),
  };

  const thanks: ScriptLine = {
    speaker: "doch",
    german: "Vielen Dank für Ihre Hilfe. Einen schönen Tag noch, auf Wiederhören.",
    english: "Thank you for your help. Have a nice day, goodbye.",
  };
  const bye: ScriptLine = { speaker: "business", german: "Danke, Ihnen auch. Tschüss.", english: "Thanks, you too. Bye." };

  const endings: Record<SampleChoice, ScriptLine[]> = {
    take: [
      {
        speaker: "doch",
        german: `Ja, das passt. Also ${thu.german}, um 14:30 Uhr, für Frau Malone. Stimmt das so?`,
        english: `Yes, that works. So ${thu.english} at 14:30, for Ms Malone. Is that right?`,
      },
      { speaker: "business", german: "Genau, ist eingetragen.", english: "Exactly, that's booked in." },
      thanks,
      bye,
    ],
    morning: [
      {
        speaker: "doch",
        german: "Frau Malone bräuchte einen Vormittag. Wann wäre der nächste freie?",
        english: "Ms Malone would need a morning. When is the next free one?",
      },
      {
        speaker: "business",
        german: `Vormittags geht es erst wieder am ${nextTue.german}, um 9:15 Uhr.`,
        english: `The next morning we have is ${nextTue.english} at 9:15.`,
      },
      {
        speaker: "doch",
        german: `Den nehmen wir gerne. Also ${nextTue.german}, um 9:15 Uhr, für Frau Malone. Stimmt das so?`,
        english: `We'll gladly take that. So ${nextTue.english} at 9:15, for Ms Malone. Is that right?`,
      },
      { speaker: "business", german: "Ja, ist notiert.", english: "Yes, I've noted it down." },
      thanks,
      bye,
    ],
    leave: [
      {
        speaker: "doch",
        german: "Das passt Frau Malone leider nicht, dann lassen wir es für heute.",
        english: "Unfortunately that doesn't work for Ms Malone, so we'll leave it for today.",
      },
      { speaker: "business", german: "Kein Problem.", english: "No problem." },
      thanks,
      bye,
    ],
    timeout: [
      {
        speaker: "doch",
        german: "Das klärt Frau Malone noch und meldet sich bei Ihnen.",
        english: "Ms Malone will look into that and get back to you.",
      },
      { speaker: "business", german: "Alles klar.", english: "All right." },
      thanks,
      bye,
    ],
  };

  const shared = ["Your name", "That you're a patient there"];
  const base = { stage: "reached" as const, learned: [], userAnswers: [], shared };
  const full = `They're full on ${tue.short} and ${wed.short} in the morning.`;

  const summaries: Record<SampleChoice, CallSummary> = {
    take: {
      ...base,
      outcome: "done",
      headline: "Check-up booked",
      detail: `${thu.short}, 14:30`,
      agreed: [`Check-up at Praxis Yilmaz on ${thu.short} at 14:30.`],
      learned: [full],
      nextSteps: [],
      decisions: [],
      appointment: { date: thu.iso, time: "14:30", what: "Check-up" },
    },
    morning: {
      ...base,
      outcome: "done",
      headline: "Check-up booked",
      detail: `${nextTue.short}, 9:15`,
      agreed: [`Check-up at Praxis Yilmaz on ${nextTue.short} at 9:15.`],
      learned: [full],
      nextSteps: [],
      decisions: [{ what: `Agreed to ${nextTue.short}, 9:15`, why: "You told Doch to take their next free morning." }],
      appointment: { date: nextTue.iso, time: "09:15", what: "Check-up" },
    },
    leave: {
      ...base,
      outcome: "not-done",
      headline: "Nothing booked",
      detail: "You turned down the time they offered.",
      agreed: [],
      learned: [full, `They offered ${thu.short} at 14:30.`],
      nextSteps: [],
      decisions: [],
      appointment: null,
    },
    timeout: {
      ...base,
      outcome: "follow-up",
      headline: "Nothing booked yet",
      detail: "They offered a time and you didn't answer.",
      agreed: [],
      learned: [full, `They offered ${thu.short} at 14:30.`],
      nextSteps: ["Get back to Praxis Yilmaz. Doch told them you would."],
      decisions: [{ what: `Didn't agree to ${thu.short}, 14:30`, why: "It's outside the times you gave, and you didn't answer." }],
      appointment: null,
    },
  };

  // The visitor hung up. What was shared depends on how far Doch got.
  const stopped = (dochLines: number): CallSummary => ({
    ...base,
    shared: dochLines >= 2 ? shared : ["Your name"],
    outcome: "not-done",
    headline: "You ended the call",
    detail: "Nothing was booked.",
    agreed: [],
    nextSteps: [],
    decisions: [],
    appointment: null,
  });

  const choiceFor = (answer: string | null): SampleChoice =>
    answer === options.take ? "take" : answer === options.morning ? "morning" : answer === options.leave ? "leave" : "timeout";

  return { plan, briefing, opening, question, endings, summaries, stopped, choiceFor };
}

export type Sample = ReturnType<typeof makeSample>;
