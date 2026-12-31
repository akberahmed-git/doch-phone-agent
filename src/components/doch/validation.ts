// Field rules for the Doch forms: phone numbers, email, the call plan.
// Every function returns an error message, or null when the value is fine.

import { dateProblem } from "@/lib/dates";
import type { Address, Plan } from "./types";

export type Country = { iso: string; name: string; dial: string };

// Germany first, then alphabetical. Dial codes are unique prefixes, so a number
// like +49… always maps back to one country.
export const COUNTRIES: Country[] = [
  { iso: "DE", name: "Germany", dial: "49" },
  { iso: "AU", name: "Australia", dial: "61" },
  { iso: "AT", name: "Austria", dial: "43" },
  { iso: "BD", name: "Bangladesh", dial: "880" },
  { iso: "BE", name: "Belgium", dial: "32" },
  { iso: "BR", name: "Brazil", dial: "55" },
  { iso: "CN", name: "China", dial: "86" },
  { iso: "CZ", name: "Czechia", dial: "420" },
  { iso: "DK", name: "Denmark", dial: "45" },
  { iso: "EG", name: "Egypt", dial: "20" },
  { iso: "FR", name: "France", dial: "33" },
  { iso: "GR", name: "Greece", dial: "30" },
  { iso: "HU", name: "Hungary", dial: "36" },
  { iso: "IN", name: "India", dial: "91" },
  { iso: "ID", name: "Indonesia", dial: "62" },
  { iso: "IR", name: "Iran", dial: "98" },
  { iso: "IE", name: "Ireland", dial: "353" },
  { iso: "IT", name: "Italy", dial: "39" },
  { iso: "JP", name: "Japan", dial: "81" },
  { iso: "LU", name: "Luxembourg", dial: "352" },
  { iso: "MX", name: "Mexico", dial: "52" },
  { iso: "MA", name: "Morocco", dial: "212" },
  { iso: "NL", name: "Netherlands", dial: "31" },
  { iso: "NG", name: "Nigeria", dial: "234" },
  { iso: "NO", name: "Norway", dial: "47" },
  { iso: "PK", name: "Pakistan", dial: "92" },
  { iso: "PH", name: "Philippines", dial: "63" },
  { iso: "PL", name: "Poland", dial: "48" },
  { iso: "PT", name: "Portugal", dial: "351" },
  { iso: "RO", name: "Romania", dial: "40" },
  { iso: "RU", name: "Russia", dial: "7" },
  { iso: "SA", name: "Saudi Arabia", dial: "966" },
  { iso: "ZA", name: "South Africa", dial: "27" },
  { iso: "KR", name: "South Korea", dial: "82" },
  { iso: "ES", name: "Spain", dial: "34" },
  { iso: "SE", name: "Sweden", dial: "46" },
  { iso: "CH", name: "Switzerland", dial: "41" },
  { iso: "SY", name: "Syria", dial: "963" },
  { iso: "TR", name: "Türkiye", dial: "90" },
  { iso: "UA", name: "Ukraine", dial: "380" },
  { iso: "AE", name: "United Arab Emirates", dial: "971" },
  { iso: "GB", name: "United Kingdom", dial: "44" },
  { iso: "US", name: "United States", dial: "1" },
  { iso: "VN", name: "Vietnam", dial: "84" },
];

export const GERMANY = COUNTRIES[0];

export function flag(iso: string) {
  return String.fromCodePoint(...[...iso.toUpperCase()].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65));
}

// "+4917612345678" -> Germany + "17612345678". Empty -> Germany + "".
export function parsePhone(value: string): { country: Country; digits: string } {
  const all = value.replace(/\D/g, "");
  if (!all) return { country: GERMANY, digits: "" };
  const country = [...COUNTRIES].sort((a, b) => b.dial.length - a.dial.length).find((c) => all.startsWith(c.dial)) ?? GERMANY;
  return { country, digits: all.slice(country.dial.length) };
}

export function joinPhone(country: Country, digits: string) {
  return `+${country.dial}${digits}`;
}

export function formatPhone(value: string) {
  const { country, digits } = parsePhone(value);
  return digits ? `+${country.dial} ${digits}` : "";
}

// mode "call": a number Doch will call (German only).
// mode "own": the user's own mobile, any country.
export function phoneError(value: string, mode: "call" | "own"): string | null {
  const { country, digits } = parsePhone(value);
  if (!digits) return mode === "call" ? "Add the number Doch should call." : "Add your mobile number.";
  if (mode === "call" && country.iso !== "DE") return "Doch can only call German numbers for now.";
  if (country.iso === "DE") {
    const mobile = /^1[5-7]/.test(digits);
    const [min, max] = mobile ? [10, 11] : [6, 12];
    if (digits.length < min) return "This number looks incomplete. Check you have all the digits.";
    if (digits.length > max) return "This number has too many digits. Check it again.";
    return null;
  }
  if (digits.length < 6) return "This number looks incomplete. Check you have all the digits.";
  if (digits.length > 14) return "This number has too many digits. Check it again.";
  return null;
}

export function emailError(value: string): string | null {
  const v = value.trim();
  if (!v) return "Add your email. Businesses use it to send you confirmations.";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v)) return "This email doesn't look right. Check for typos.";
  return null;
}

export function requiredError(value: string, message: string): string | null {
  return value.trim() ? null : message;
}

export function postcodeError(value: string): string | null {
  if (!value) return null; // optional
  return /^\d{5}$/.test(value) ? null : "German postcodes have 5 digits.";
}

export function planErrors(plan: Plan) {
  const goal = plan.goal.trim();
  return {
    contactName: requiredError(plan.contactName, "Add who Doch is calling."),
    phone: phoneError(plan.phone, "call"),
    germanName: requiredError(plan.germanName, "Add how Doch should say the name in German."),
    goal: !goal ? "Tell Doch what the call is about." : goal.length < 10 ? "Add a little more so Doch can explain it." : null,
    times: dateProblem(plan.times),
    proxyOther: plan.proxyChoice === "other" && !plan.proxyOther.trim() ? "Write the reason, or pick one above." : null,
  };
}

export function hasErrors(errors: Record<string, string | null>) {
  return Object.values(errors).some(Boolean);
}

// Why the user isn't calling themselves, chosen once in setup (22 Oct), options settled 23 Oct.
// Each option shows the sentence Doch says, and that German sentence is what Doch DE gets, so the screen and the call match.
// "who" is how Doch introduces the user, e.g. "Frau Malone".
const PROXY_LINES: Array<{ value: Exclude<Plan["proxyChoice"], "" | "other">; label: string; german: (who: string) => string }> = [
  { value: "german", label: "My German isn't good enough for phone calls", german: (who) => `${who} spricht leider nicht so gut Deutsch.` },
  { value: "busy", label: "I'm busy at work during their hours", german: (who) => `${who} ist während Ihrer Öffnungszeiten bei der Arbeit.` },
  { value: "none", label: "Just say I asked Doch to handle it", german: (who) => `${who} hat mich gebeten, das zu übernehmen.` },
];

export const PROXY_OPTIONS: Array<{ value: Plan["proxyChoice"]; label: string }> = PROXY_LINES.map(({ value, label }) => ({ value, label }));

// The options with the German line under each one.
export function proxyOptions(who: string): Array<{ value: Plan["proxyChoice"]; label: string; hint: string }> {
  const name = who.trim() || "Ihr Name";
  return PROXY_LINES.map((o) => ({ value: o.value, label: o.label, hint: `„${o.german(name)}“` }));
}

// What Doch DE gets as proxy_reason: the German sentence for a chosen option, the user's own words for "other"
// (Doch says those in German), "" when nothing is chosen.
export function proxyReasonFor(plan: Plan, who: string) {
  if (plan.proxyChoice === "other") return plan.proxyOther.trim();
  const line = PROXY_LINES.find((o) => o.value === plan.proxyChoice);
  return line && who.trim() ? line.german(who.trim()) : "";
}

export function proxyLabelFor(plan: Pick<Plan, "proxyChoice" | "proxyOther">) {
  if (plan.proxyChoice === "") return "Not set, so Doch won't give a reason";
  if (plan.proxyChoice === "other") return plan.proxyOther.trim() || "Not set";
  return PROXY_OPTIONS.find((o) => o.value === plan.proxyChoice)?.label ?? "Not set";
}

export function formatAddress(a: Address) {
  const line = [a.street, a.part, a.floor].filter(Boolean).join(", ");
  const town = [a.postcode, a.city].filter(Boolean).join(" ");
  return [line, town].filter(Boolean).join(", ");
}

// How the number is said on the phone: German numbers with the leading 0 ("0176 64445332"),
// others with their country code.
export function spokenPhone(value: string) {
  const { country, digits } = parsePhone(value);
  if (!digits) return "";
  return country.iso === "DE" ? `0${digits.slice(0, 3)} ${digits.slice(3)}` : `+${country.dial} ${digits}`;
}

// The plan says which details may be shared ("name, email, address"); Doch also needs the
// values themselves, from the profile. The phone number is always shared: it's the caller ID.
export function factsWithProfile(facts: string, profile: { email: string; mobile: string; verified: boolean; address: Address }) {
  const parts = [facts.trim()];
  const phone = spokenPhone(profile.mobile);
  if (phone) parts.push(profile.verified ? `phone number (the number this call comes from): ${phone}` : `phone number: ${phone}`);
  if (profile.email.trim() && /e-?mail/i.test(facts) && !facts.includes("@")) parts.push(`email address: ${profile.email.trim()}`);
  const address = formatAddress(profile.address);
  if (address && /address|adresse|anschrift/i.test(facts) && !/\d{5}/.test(facts)) parts.push(`address: ${address}`);
  return parts.filter(Boolean).join("; ");
}
