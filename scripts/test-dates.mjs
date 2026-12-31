// Run: npm run test:dates
import { test } from "node:test";
import assert from "node:assert/strict";
import { briefingCalendar, dateProblem, nextCallTime, withinCallHours } from "../src/lib/dates.ts";

const NYE = "2026-12-31"; // a Thursday
const ok = (text, today = NYE) => assert.equal(dateProblem(text, today), null, text);
const bad = (text, pattern, today = NYE) => assert.match(dateProblem(text, today) ?? "no problem found", pattern, text);

test("catches the wrong date Doch gave on 31 Dec", () => {
  bad("Tue 6 Jan 9:00 to 12:00", /6 January is a Wednesday\. Tuesday is 5 January/);
  bad("Tuesday the sixth, Tuesday the 6th of January, morning", /Tuesday is 5 January/);
  bad("Tuesday, January 6th", /Tuesday is 5 January/);
  bad("Mon 4 Jan 9:00 to 12:00; Tue 6 Jan 9:00 to 12:00", /Tuesday is 5 January/);
  bad("Mon 5 and Wed 6 Jan", /Monday is 4 January/);
  bad("Tuesday 6 January 2027", /Tuesday is 5 January/);
});

test("leaves right dates alone", () => {
  ok("Tue 5 Jan 9:00 to 12:00; Wed 6 Jan 13:00 to 17:00");
  ok("Tuesday, the 5th of January 2027, 9 to 12");
  ok("Mon 4 or Tue 5 Jan, 9:00 to 12:00");
  ok("Thu 31 Dec after 18:00 (ask if possible)");
  ok("Tue 20 Oct 16:00 to 18:00; Wed 21 Oct 12:00 to 16:00", "2026-10-15");
  ok("Tues 5 Jan, Weds 6 Jan, Thurs 7 Jan, Sat 9 Jan");
});

test("leaves times without a date alone", () => {
  ok("");
  ok("Weekday mornings 8 to 12");
  ok("Tuesday 5 to 7, Monday 9 to 12");
  ok("Any Monday in March");
  ok("Monday may work, 9 to 12");
});

test("catches dates that passed or don't exist", () => {
  bad("Tue 29 Dec 9:00 to 12:00", /already passed/);
  bad("Wed 30 Dec", /already passed/, "2027-01-02");
  bad("Mon 31 Feb", /doesn't exist/);
});

test("the calendar has the right days, across the new year", () => {
  const cal = briefingCalendar(NYE, (iso) => iso === "2027-01-01").split("\n");
  assert.equal(cal[0], "Today is Thursday 31 December 2026");
  assert.equal(cal[1], "Friday this week: Friday 1 January (public holiday)");
  assert.ok(cal.includes("Monday next week: Monday 4 January"));
  assert.ok(cal.includes("Thursday next week: Thursday 7 January"));
  assert.ok(cal.includes("Wednesday in two weeks: Wednesday 13 January"));
  assert.equal(cal.at(-1), "Sunday in four weeks: Sunday 31 January");
  assert.equal(cal.length, 1 + 3 + 28);
  // On a Sunday, "next week" starts tomorrow.
  assert.equal(briefingCalendar("2027-01-03", () => false).split("\n")[1], "Monday next week: Monday 4 January");
  for (const line of cal.slice(1)) ok(line.split(": ")[1]);
});

test("knows when Doch may call", () => {
  assert.equal(withinCallHours(new Date("2027-01-04T07:00:00Z")), true); // Mon 8:00 in Berlin
  assert.equal(withinCallHours(new Date("2027-01-04T06:59:00Z")), false);
  assert.equal(withinCallHours(new Date("2027-01-04T17:00:00Z")), false); // 18:00
  assert.equal(withinCallHours(new Date("2027-01-02T10:00:00Z")), false); // Saturday
  assert.equal(withinCallHours(new Date("2027-07-05T06:00:00Z")), true); // 8:00 in summer time
});

test("says when Doch can call next", () => {
  const holiday = (iso) => iso === "2027-01-01";
  assert.equal(nextCallTime(holiday, new Date("2026-12-31T22:30:00Z")), "Mon 4 Jan at 8:00");
  assert.equal(nextCallTime(holiday, new Date("2027-01-04T05:00:00Z")), "today at 8:00");
  assert.equal(nextCallTime(holiday, new Date("2027-01-04T19:00:00Z")), "tomorrow at 8:00");
  assert.equal(nextCallTime(holiday, new Date("2027-01-04T05:00:00Z"), true), "tomorrow at 8:00");
  assert.equal(nextCallTime(holiday, new Date("2027-01-08T19:00:00Z")), "Mon 11 Jan at 8:00");
});
