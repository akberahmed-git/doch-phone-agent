// The sample call at Praxis Klein. The practice is made up and nobody is ever dialled.
// Two ways in: a scripted briefing (Sarah Malone), or the visitor talks to Doch and brings their
// own times. Either way the call is played from the script built here, so Doch can only agree to
// what the visitor's plan or their answer allows.

import type { Plan } from "@/components/doch/types";
import type { CallSummary } from "./summary";

export type ScriptLine = { speaker: "business" | "doch"; german: string; english: string };
export type BriefingLine = { role: "doch" | "you"; text: string };
// What the visitor told Doch: when they're free, and what to do if that doesn't work.
export type Slot = { date: string; from: string; to: string }; // YYYY-MM-DD, HH:MM, HH:MM
// fallback "earliest": another day is fine too, at the same time of day. Never a different time of day.
export type Wishes = { slots: Slot[]; fallback: "check" | "earliest" };
// german and english: how Doch names them. Never guesses Frau or Herr.
export type SamplePerson = { fullName: string; german: string; english: string; proxyChoice: Plan["proxyChoice"] };

export const PRACTICE = "Praxis Klein";
export const DEFAULT_NAME = "Sarah";
const SARAH: SamplePerson = { fullName: "Sarah Malone", german: "Frau Malone", english: "Ms Malone", proxyChoice: "german" };

// First names only: letters, spaces, hyphens and apostrophes.
export function cleanName(value: string): string {
  return value.replace(/[^\p{L}\p{M}' -]/gu, "").replace(/\s+/g, " ").trim().slice(0, 24) || DEFAULT_NAME;
}

const parse = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d);
};
const toIso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const addDays = (iso: string, days: number) => {
  const d = parse(iso);
  d.setDate(d.getDate() + days);
  return toIso(d);
};

// Public holidays in Berlin, so nobody books a check-up on New Year's Day.
function easterSunday(year: number): string {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const n = h + l - 7 * m + 114;
  return `${year}-${String(Math.floor(n / 31)).padStart(2, "0")}-${String((n % 31) + 1).padStart(2, "0")}`;
}
export function isHoliday(iso: string): boolean {
  if (["01-01", "03-08", "05-01", "10-03", "12-25", "12-26"].includes(iso.slice(5))) return true;
  const easter = easterSunday(Number(iso.slice(0, 4)));
  // Good Friday, Easter Monday, Ascension Day, Whit Monday.
  return [-2, 1, 39, 50].some((days) => addDays(easter, days) === iso);
}
const isClosed = (iso: string) => [0, 6].includes(parse(iso).getDay()) || isHoliday(iso);
const short = (iso: string) => parse(iso).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" }).replace(",", "");
const english = (iso: string) => parse(iso).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" }).replace(",", "");
const weekday = (iso: string) => parse(iso).toLocaleDateString("en-GB", { weekday: "long" });
const german = (iso: string) => {
  const d = parse(iso);
  return `${d.toLocaleDateString("de-DE", { weekday: "long" })}, den ${d.getDate()}. ${d.toLocaleDateString("de-DE", { month: "long" })}`;
};
const clock = (t: string) => t.replace(/^0/, "");
const list = (items: string[], word: string) => (items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} ${word} ${items[items.length - 1]}`);

type Part = "morning" | "afternoon" | "day";
const partOf = (s: Slot): Part => (s.to <= "13:00" ? "morning" : s.from >= "12:00" ? "afternoon" : "day");
const PART_DE: Record<Part, string> = { morning: "vormittags", afternoon: "nachmittags", day: "" };
const PART_EN: Record<Part, string> = { morning: "in the morning", afternoon: "in the afternoon", day: "" };

function timesLabel(slots: Slot[]): string {
  const same = slots.every((s) => s.from === slots[0].from && s.to === slots[0].to);
  return same
    ? `${list(slots.map((s) => short(s.date)), "or")}, ${clock(slots[0].from)} to ${clock(slots[0].to)}`
    : slots.map((s) => `${short(s.date)}, ${clock(s.from)} to ${clock(s.to)}`).join("; ");
}

// The scripted visitor: Tuesday or Wednesday morning, in the week that starts at least 7 days from now.
export function defaultWishes(today = new Date()): Wishes {
  let monday = addDays(toIso(today), 7);
  while (parse(monday).getDay() !== 1 || [1, 2, 3].some((n) => isHoliday(addDays(monday, n)))) monday = addDays(monday, 1);
  return { slots: [1, 2].map((n) => ({ date: addDays(monday, n), from: "09:00", to: "12:00" })), fallback: "check" };
}

// The scripted briefing. The questions are the ones the demo version of Doch asks out loud.
export function scriptedBriefing(wishes: Wishes): BriefingLine[] {
  return [
    { role: "doch", text: `Hi Sarah, I'm Doch. I'll call ${PRACTICE} to book your check-up. When are you free?` },
    { role: "you", text: `${list(wishes.slots.map((s) => english(s.date)), "or")}, between 9 and 12.` },
    { role: "doch", text: "If both days are full, can I book a different day, or should I check with you first?" },
    { role: "you", text: "Check with me first." },
    { role: "doch", text: `So, a check-up at ${PRACTICE}, Tuesday or Wednesday morning. If those are full, I'll check with you before booking anything else. Ready?` },
    { role: "you", text: "Yes, go ahead." },
  ];
}

// The plan so far in words Doch can say out loud, for when they come back to change something.
export function planInWords(wishes: Wishes): string {
  const oclock = (t: string) => {
    const [h, m] = t.split(":").map(Number);
    return `${h % 12 || 12}${m ? `:${String(m).padStart(2, "0")}` : ""} ${h < 12 ? "am" : "pm"}`;
  };
  const when = (s: Slot) => {
    const usual = ({ "09:00-12:00": "morning", "13:00-17:00": "afternoon", "09:00-17:00": "any time" } as Record<string, string | undefined>)[`${s.from}-${s.to}`];
    return `${english(s.date)}, ${usual ?? `${oclock(s.from)} to ${oclock(s.to)}`}`;
  };
  return (
    `${wishes.slots.map(when).join("; or ")}. ` +
    `Already decided, so don't ask about it again unless they bring it up: if those are full, ${wishes.fallback === "earliest" ? "a different day is fine, at the same time of day" : "check with them first"}`
  );
}

export function visitor(name: string): SamplePerson {
  const clean = cleanName(name);
  return { fullName: clean, german: clean, english: clean, proxyChoice: "none" };
}

export function makeSample(wishes: Wishes, who: SamplePerson = SARAH) {
  const slots = [...wishes.slots].sort((a, b) => (a.date + a.from).localeCompare(b.date + b.from));
  const listed = new Set(slots.map((s) => s.date));
  const lastDay = slots[slots.length - 1].date;
  const allSame = slots.every((s) => partOf(s) === partOf(slots[0]));

  // What the practice offers: always a day the visitor didn't name, so it's always outside the plan.
  let offer = addDays(lastDay, 1);
  while (isClosed(offer) || listed.has(offer)) offer = addDays(offer, 1);
  // If another day is fine, they offer the time of day the visitor asked for, so Doch may accept it.
  // Otherwise it can be any time, because Doch asks first.
  const similar = () => {
    const [hh, mm] = slots[0].from.split(":").map(Number);
    const half = `${String(hh + Math.floor((mm + 30) / 60)).padStart(2, "0")}:${String((mm + 30) % 60).padStart(2, "0")}`;
    return clock(half < slots[0].to ? half : slots[0].from);
  };
  const offerTime = wishes.fallback === "earliest" ? similar() : allSame && partOf(slots[0]) === "afternoon" ? "8:30" : "14:30";
  // The next time that does fit: the first day they named, in a later week.
  let next = addDays(slots[0].date, 7);
  while (next <= offer || isClosed(next)) next = addDays(next, 7);
  const nextPart = partOf(slots[0]);
  const [h, m] = slots[0].from.split(":").map(Number);
  const nextTime = `${h}:${String(Math.min(m + 15, 59)).padStart(2, "0")}`;

  const plan: Plan = {
    contactName: PRACTICE,
    // From the block of Berlin numbers reserved for films and fiction, so it can never ring anyone.
    phone: "+493023125042",
    germanName: PRACTICE,
    connection: "Patient",
    personal: false,
    goal: "Book a check-up appointment",
    callType: "appointment",
    secrets: "",
    facts: "",
    times: timesLabel(slots),
    proxyChoice: who.proxyChoice,
    proxyOther: "",
    ifNotPossible: wishes.fallback,
  };

  // Doch names at most three days out loud.
  const said = slots.slice(0, 3);
  const example = slots.length > 3;
  const askDe = allSame
    ? `${list(said.map((s) => `am ${german(s.date)}`), "oder")}${PART_DE[partOf(slots[0])] ? `, ${PART_DE[partOf(slots[0])]}` : ""}`
    : list(said.map((s) => `am ${german(s.date)}${PART_DE[partOf(s)] ? `, ${PART_DE[partOf(s)]}` : ""}`), "oder");
  const askEn = allSame
    ? `${list(said.map((s) => english(s.date)), "or")}${PART_EN[partOf(slots[0])] ? ` ${PART_EN[partOf(slots[0])]}` : ""}`
    : list(said.map((s) => `${english(s.date)}${PART_EN[partOf(s)] ? ` ${PART_EN[partOf(s)]}` : ""}`), "or");

  const start: ScriptLine[] = [
    { speaker: "business", german: `${PRACTICE}, guten Tag.`, english: `${PRACTICE}, hello.` },
    {
      speaker: "doch",
      german: `Guten Tag! Ich bin die digitale Sprachassistentin von ${who.german} und rufe bei ${PRACTICE} an. Darf ich kurz eine Frage stellen?`,
      english: `Hello! I'm ${who.english}'s digital voice assistant, calling ${PRACTICE}. May I ask a quick question?`,
    },
    { speaker: "business", german: "Ja, worum geht es denn?", english: "Yes, what's it about?" },
    {
      speaker: "doch",
      german: `${who.german} ist bei Ihnen in Behandlung und hätte gern einen Termin für einen Check-up. Geht es ${example ? "zum Beispiel " : ""}${askDe}?`,
      english: `${who.english} is a patient of yours and would like a check-up appointment. Would ${askEn} work${example ? ", for example" : ""}?`,
    },
    {
      speaker: "business",
      german: `Da sind wir leider schon voll. Ich hätte noch ${german(offer)}, um ${offerTime} Uhr.`,
      english: `I'm afraid we're already full then. I could do ${english(offer)} at ${offerTime}.`,
    },
  ];
  const hold: ScriptLine = { speaker: "doch", german: "Einen Moment bitte, ich frage kurz nach.", english: "One moment please, I'll just check." };
  const thanks: ScriptLine = {
    speaker: "doch",
    german: "Vielen Dank für Ihre Hilfe. Einen schönen Tag noch, auf Wiederhören.",
    english: "Thank you for your help. Have a nice day, goodbye.",
  };
  const bye: ScriptLine = { speaker: "business", german: "Danke, Ihnen auch. Tschüss.", english: "Thanks, you too. Bye." };
  const confirm = (iso: string, time: string, lead: { de: string; en: string }): ScriptLine => ({
    speaker: "doch",
    german: `${lead.de} Also ${german(iso)}, um ${time} Uhr, für ${who.german}. Stimmt das so?`,
    english: `${lead.en} So ${english(iso)} at ${time}, for ${who.english}. Is that right?`,
  });
  const later: ScriptLine = {
    speaker: "doch",
    german: `Das klärt ${who.german} noch und meldet sich bei Ihnen.`,
    english: `${who.english} will look into that and get back to you.`,
  };

  const shared = ["Your name", "That you're a patient there"];
  const full = "They're full at the times you gave.";
  const base = { stage: "reached" as const, learned: [full], userAnswers: [], shared, nextSteps: [] as string[], decisions: [] as CallSummary["decisions"] };
  const booked = (iso: string, time: string): Pick<CallSummary, "outcome" | "headline" | "detail" | "agreed" | "appointment"> => ({
    outcome: "done",
    headline: "Check-up booked",
    detail: `${short(iso)}, ${time}`,
    agreed: [`Check-up at ${PRACTICE} on ${short(iso)} at ${time}.`],
    appointment: { date: iso, time: time.padStart(5, "0"), what: "Check-up" },
  });

  // The visitor hung up. What was shared depends on how far Doch got.
  const stopped = (dochLines: number): CallSummary => ({
    ...base,
    learned: [],
    shared: dochLines >= 2 ? shared : ["Your name"],
    outcome: "not-done",
    headline: "You ended the call",
    detail: "Nothing was booked.",
    agreed: [],
    appointment: null,
  });

  type Ending = { option: string; lines: ScriptLine[]; summary: CallSummary };
  const build = (opening: ScriptLine[], question: { questionEn: string; questionDe: string; why: string }, endings: Ending[], timeout: Omit<Ending, "option">) => ({
    person: who,
    plan,
    opening,
    question: { ...question, options: endings.map((e) => e.option) },
    endingFor: (answer: string | null) => endings.find((e) => e.option === answer) ?? timeout,
    stopped,
  });

  // Another day is fine: Doch accepts the time by itself, and only asks about something the plan doesn't cover.
  if (wishes.fallback === "earliest") {
    const chose = { what: `Agreed to ${short(offer)}, ${offerTime}`, why: `Your days were full, and you said a different day was fine.${partOf(slots[0]) === "day" ? "" : ` It's still ${PART_EN[partOf(slots[0])]}, like you asked.`}` };
    const doctor = (name: string, de: string): Ending => ({
      option: name,
      lines: [
        confirm(offer, offerTime, { de, en: name === "Either is fine" ? "Either is fine." : `With ${name}, please.` }),
        { speaker: "business", german: "Genau, ist eingetragen.", english: "Exactly, that's booked in." },
        thanks,
        bye,
      ],
      summary: {
        ...base,
        ...booked(offer, offerTime),
        agreed: [`Check-up at ${PRACTICE} on ${short(offer)} at ${offerTime}${name === "Either is fine" ? "" : `, with ${name}`}.`],
        decisions: [chose],
      },
    });
    return build(
      [
        ...start,
        { speaker: "doch", german: "Das passt, den nehmen wir gerne.", english: "That works, we'll gladly take it." },
        { speaker: "business", german: "Gut. Lieber bei Dr. Klein oder bei Dr. Wolf?", english: "Good. With Dr Klein or Dr Wolf?" },
        hold,
      ],
      {
        questionEn: `Your days were full, so Doch took ${short(offer)} at ${offerTime}. Do you want to see Dr Klein or Dr Wolf?`,
        questionDe: "Lieber bei Dr. Klein oder bei Dr. Wolf?",
        why: "It isn't in your plan.",
      },
      [doctor("Dr Klein", "Bei Dr. Klein, bitte."), doctor("Dr Wolf", "Bei Dr. Wolf, bitte."), doctor("Either is fine", "Das ist beides in Ordnung.")],
      {
        lines: [later, { speaker: "business", german: "Alles klar, der Termin steht trotzdem.", english: "All right, the appointment still stands." }, thanks, bye],
        summary: { ...base, ...booked(offer, offerTime), decisions: [chose], nextSteps: [`Tell ${PRACTICE} which doctor you'd like. Doch said you would.`] },
      },
    );
  }

  const nextLabel = `${weekday(slots[0].date)}${nextPart === "day" ? "" : ` ${nextPart}`}`;
  return build(
    [...start, hold],
    {
      questionEn: `They're full at the times you gave. They can do ${short(offer)} at ${offerTime}. Should I take it?`,
      questionDe: `Ich hätte noch ${german(offer)}, um ${offerTime} Uhr.`,
      why: "It's outside the times you gave.",
    },
    [
      {
        option: `Yes, take ${short(offer)}, ${offerTime}`,
        lines: [confirm(offer, offerTime, { de: "Ja, das passt.", en: "Yes, that works." }), { speaker: "business", german: "Genau, ist eingetragen.", english: "Exactly, that's booked in." }, thanks, bye],
        summary: { ...base, ...booked(offer, offerTime) },
      },
      {
        option: `Take the next free ${nextLabel}`,
        lines: [
          {
            speaker: "doch",
            german: `Das passt leider nicht. Wann wäre der nächste freie ${parse(slots[0].date).toLocaleDateString("de-DE", { weekday: "long" })}${{ morning: "vormittag", afternoon: "nachmittag", day: "" }[nextPart]}?`,
            english: `Unfortunately that doesn't work. When is the next free ${nextLabel}?`,
          },
          { speaker: "business", german: `Das wäre ${german(next)}, um ${nextTime} Uhr.`, english: `That would be ${english(next)} at ${nextTime}.` },
          confirm(next, nextTime, { de: "Den nehmen wir gerne.", en: "We'll gladly take that." }),
          { speaker: "business", german: "Ja, ist notiert.", english: "Yes, I've noted it down." },
          thanks,
          bye,
        ],
        summary: { ...base, ...booked(next, nextTime), decisions: [{ what: `Agreed to ${short(next)}, ${nextTime}`, why: `You told Doch to take the next free ${nextLabel}.` }] },
      },
      {
        option: "No, don't book anything",
        lines: [
          { speaker: "doch", german: "Das passt leider nicht, dann lassen wir es für heute.", english: "Unfortunately that doesn't work, so we'll leave it for today." },
          { speaker: "business", german: "Kein Problem.", english: "No problem." },
          thanks,
          bye,
        ],
        summary: {
          ...base,
          outcome: "not-done",
          headline: "Nothing booked",
          detail: "You turned down the time they offered.",
          agreed: [],
          learned: [full, `They offered ${short(offer)} at ${offerTime}.`],
          appointment: null,
        },
      },
    ],
    {
      lines: [later, { speaker: "business", german: "Alles klar.", english: "All right." }, thanks, bye],
      summary: {
        ...base,
        outcome: "follow-up",
        headline: "Nothing booked yet",
        detail: "They offered a time and you didn't answer.",
        agreed: [],
        learned: [full, `They offered ${short(offer)} at ${offerTime}.`],
        nextSteps: [`Get back to ${PRACTICE}. Doch told them you would.`],
        decisions: [{ what: `Didn't agree to ${short(offer)}, ${offerTime}`, why: "It's outside the times you gave, and you didn't answer." }],
        appointment: null,
      },
    },
  );
}

export type Sample = ReturnType<typeof makeSample>;
