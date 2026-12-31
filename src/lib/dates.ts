// Real dates for Doch EN and the plan. On 31 Dec Doch EN twice said "Tuesday the 6th of January"
// when Tuesday was the 5th, so it now looks dates up in a calendar, and nothing gets called while
// a weekday and its date don't match.

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const DAY_MS = 86_400_000;

export function berlinToday(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Berlin", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

const at = (iso: string) => new Date(`${iso}T12:00:00Z`);
const plus = (d: Date, days: number) => new Date(d.getTime() + days * DAY_MS);
const long = (d: Date) => `${DAYS[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;

// Today and the next four full weeks, grouped the way people say them ("next Tuesday").
export function briefingCalendar(today: string, isHoliday: (iso: string) => boolean): string {
  const start = at(today);
  const lines = [`Today: ${long(start)} ${start.getUTCFullYear()}`];
  const toSunday = (7 - start.getUTCDay()) % 7;
  const names = ["This week", "Next week", "In two weeks", "In three weeks", "In four weeks"];
  for (let week = 0; week < names.length; week++) {
    const from = week === 0 ? 1 : toSunday + 1 + (week - 1) * 7;
    const to = toSunday + week * 7;
    const days: string[] = [];
    for (let n = from; n <= to; n++) {
      const d = plus(start, n);
      days.push(`${long(d)}${isHoliday(d.toISOString().slice(0, 10)) ? " (public holiday)" : ""}`);
    }
    if (days.length) lines.push(`${names[week]}: ${days.join(", ")}`);
  }
  return lines.join("\n");
}

const DAY = "(sun|mon|tue|wed|thu|fri|sat)(?:day|sday|nesday|rsday|urday|s|rs|r)?\\.?";
const MONTH = "(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\\.?";
// "Tue 5 Jan", "Tuesday, the 5th of January 2027".
const DAY_FIRST = new RegExp(`\\b${DAY},?\\s+(?:the\\s+)?(\\d{1,2})(?:st|nd|rd|th)?\\.?\\s+(?:of\\s+)?${MONTH}(?:,?\\s+(20\\d{2}))?\\b`, "gi");
// "Tuesday, January 5th".
const MONTH_FIRST = new RegExp(`\\b${DAY},?\\s+${MONTH}\\s+(?:the\\s+)?(\\d{1,2})(?:st|nd|rd|th)?\\b(?!:)(?:,?\\s+(20\\d{2}))?`, "gi");
// "Mon 4 and Tue 5 Jan": the first date borrows the month.
const NO_MONTH = new RegExp(`\\b${DAY},?\\s+(?:the\\s+)?(\\d{1,2})(?:st|nd|rd|th)?\\s*(?=(?:,|or|and|&|/)\\s*(?:(?:or|and)\\s+)?${DAY},?\\s+(?:the\\s+)?\\d{1,2}(?:st|nd|rd|th)?\\s+(?:of\\s+)?${MONTH})`, "gi");

const index = (list: string[], start: string) => list.findIndex((x) => x.toLowerCase().startsWith(start.toLowerCase()));

function check(weekday: number, day: number, month: number, year: number | null, today: Date): string | null {
  const real = (y: number) => {
    const d = new Date(Date.UTC(y, month, day, 12));
    return d.getUTCMonth() === month && d.getUTCDate() === day ? d : null;
  };
  const said = `${DAYS[weekday]} ${day} ${MONTHS[month]}`;
  // No year given: the one that puts the date between two months ago and ten months ahead.
  const y = today.getUTCFullYear();
  const date = year
    ? real(year)
    : ([y - 1, y, y + 1].map(real).find((d) => d && d.getTime() >= today.getTime() - 60 * DAY_MS && d.getTime() < today.getTime() + 306 * DAY_MS) ?? null);
  if (!date) return `${said} doesn't exist. Check the date.`;
  if (date.getUTCDay() !== weekday) {
    const near = [-3, -2, -1, 1, 2, 3].map((n) => plus(date, n)).find((d) => d.getUTCDay() === weekday)!;
    return `${day} ${MONTHS[month]} is a ${DAYS[date.getUTCDay()]}. ${DAYS[weekday]} is ${near.getUTCDate()} ${MONTHS[near.getUTCMonth()]}. Which one do you mean?`;
  }
  if (date.getTime() < today.getTime()) return `${said} has already passed. Pick a new date.`;
  return null;
}

// The first weekday and date in the text that don't belong together, or null if all is well.
// Text without a weekday next to a date ("weekday mornings") is always fine.
export function dateProblem(text: string, today = berlinToday()): string | null {
  const now = at(today);
  for (const m of text.matchAll(DAY_FIRST)) {
    const problem = check(index(DAYS, m[1]), Number(m[2]), index(MONTHS, m[3]), m[4] ? Number(m[4]) : null, now);
    if (problem) return problem;
  }
  for (const m of text.matchAll(MONTH_FIRST)) {
    const problem = check(index(DAYS, m[1]), Number(m[3]), index(MONTHS, m[2]), m[4] ? Number(m[4]) : null, now);
    if (problem) return problem;
  }
  for (const m of text.matchAll(NO_MONTH)) {
    const problem = check(index(DAYS, m[1]), Number(m[2]), index(MONTHS, m[4]), null, now);
    if (problem) return problem;
  }
  return null;
}
