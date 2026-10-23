// How Doch introduces the user to a business (decided Fri 23 Oct 2026).
// The user picks "Frau", "Herr" or just their name once in setup. Doch stores that choice, never a gender.
//   Opening and general mentions: "Frau Malone" / "Herr Malone" / "Jo Malone"
//   Bookings and record lookups:  the full name, spelled if asked (Doch DE gets it as user_full_name)
//   Personal calls:                the first name only

export type Salutation = "" | "frau" | "herr" | "name";

export type NameParts = { firstName?: string; surname?: string; fullName?: string; salutation?: Salutation };

// For profiles saved before the name was split: everything up to the last space is the first name.
export function splitFullName(fullName: string): { firstName: string; surname: string } {
  const clean = fullName.trim().replace(/\s+/g, " ");
  const cut = clean.lastIndexOf(" ");
  return cut === -1 ? { firstName: clean, surname: "" } : { firstName: clean.slice(0, cut), surname: clean.slice(cut + 1) };
}

export function joinName(firstName: string, surname: string): string {
  return [firstName.trim(), surname.trim()].filter(Boolean).join(" ");
}

function parts(p: NameParts) {
  const firstName = (p.firstName ?? "").trim();
  const surname = (p.surname ?? "").trim();
  if (firstName || surname) return { firstName, surname, full: joinName(firstName, surname) };
  const split = splitFullName(p.fullName ?? "");
  return { ...split, full: joinName(split.firstName, split.surname) };
}

// What Doch says on a business call. No choice yet, or no surname: the full name.
export function introName(p: NameParts): string {
  const { surname, full } = parts(p);
  if (surname && p.salutation === "frau") return `Frau ${surname}`;
  if (surname && p.salutation === "herr") return `Herr ${surname}`;
  return full;
}

export function fullNameOf(p: NameParts): string {
  return parts(p).full;
}

export function firstNameOf(p: NameParts): string {
  return parts(p).firstName;
}

// The three choices, built from the name as it's typed. Empty until there's a first name and a surname.
export function salutationOptions(firstName: string, surname: string): Array<{ value: Salutation; label: string }> {
  const f = firstName.trim();
  const s = surname.trim();
  if (!f || !s) return [];
  return [
    { value: "frau", label: `Frau ${s}` },
    { value: "herr", label: `Herr ${s}` },
    { value: "name", label: `${f} ${s}` },
  ];
}

export const surnameHint = "Include every part of your surname, like Harris Ahmad or von der Leyen.";

// After "von" German needs the dative: "von Herrn Ahmed". "Frau" and plain names don't change.
export function dative(name: string): string {
  return name.replace(/^Herr /, "Herrn ");
}
