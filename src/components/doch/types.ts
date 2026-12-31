// Shared types for the Doch app screens.

import type { CallSummary } from "@/lib/summary";
import type { Salutation } from "@/lib/intro";

// What Doch DE gets for one call. Until the Doch EN hand-over is built,
// the user fills these in by hand on the plan sheet. Everything is in English
// (Doch reads English and speaks German), except germanName, which Doch says word for word.
export type Plan = {
  contactName: string; // shown in the app, e.g. "Hausverwaltung Müller"
  phone: string; // +49…
  germanName: string; // said word for word, never with an article, e.g. "Hausverwaltung Müller"
  connection: string; // e.g. "Tenant at Beispielstraße 12"; empty = first contact
  personal: boolean; // someone the user knows (partner, friend), not a business
  goal: string;
  // From Doch EN. "information": the user only wants an answer, so Doch books nothing without asking (fix 4).
  callType: "appointment" | "information" | "other" | "";
  secrets: string; // what Doch must never mention, e.g. a surprise
  facts: string; // what Doch may share
  times: string; // times the user accepts
  // Why the user isn't calling themselves. "" = not chosen yet: Doch gives no reason.
  // The user picks their default once in setup (About you); each plan starts from it.
  proxyChoice: "" | "none" | "german" | "busy" | "other";
  proxyOther: string;
  ifNotPossible: "check" | "earliest"; // if those times are full. "earliest": another day is fine, at a similar time of day
};

export type Address = { street: string; part: string; floor: string; postcode: string; city: string };
// callerPass: signed by the server when this browser verified the number. Needed to place calls.
export type Profile = {
  // First name plus surname. Kept for everything that shows or says the whole name.
  fullName: string;
  // Split since 23 Oct so Doch knows the surname. Missing for people set up earlier (DochApp splits fullName).
  firstName?: string;
  surname?: string;
  // How Doch introduces them to businesses: "Frau Malone", "Herr Malone" or "Jo Malone". "" = not chosen yet.
  salutation?: Salutation;
  email: string;
  mobile: string;
  verified: boolean;
  callerPass?: string;
  address: Address;
  // Their own default for "why aren't you calling yourself", chosen in setup. Missing for people set up before 22 Oct.
  proxyChoice?: Plan["proxyChoice"];
  proxyOther?: string;
};

export type LineItem = {
  kind: "line";
  id: string;
  speaker: "business" | "doch";
  german: string;
  english?: string;
  final: boolean;
};

export type QuestionItem = {
  kind: "question";
  id: string;
  questionEn: string;
  questionDe: string;
  why?: string; // why Doch asked instead of deciding itself (explain choices)
  options: string[];
  expiresAt: string;
  state: "pending" | "answered" | "timeout";
  answer?: string | null;
};

export type TimelineItem = LineItem | QuestionItem;

export type CallPhase = "idle" | "starting" | "dialling" | "ringing" | "live" | "ended";
// closed, phone-menu and queue-timeout: Doch hung up at pickup before saying anything (fix 2).
export type EndReason = "completed" | "no-answer" | "busy" | "failed" | "cancelled" | "error" | "closed" | "phone-menu" | "queue-timeout";

export type LiveCallState = {
  phase: CallPhase;
  plan: Plan | null;
  // Our own call ID. Doch DE gets it as the call_id variable, so the report can find its transcript.
  callId: string | null;
  startedAt: number | null;
  answeredAt: number | null;
  durationSec: number | null;
  endReason: EndReason | null;
  error: string | null;
  timeline: TimelineItem[];
  activeQuestionId: string | null;
  // True once ElevenLabs' own transcript reaches the screen. From then on it replaces the captions.
  liveRecord?: boolean;
  // True while Doch waits out their queue recording or hold music, before anyone answers.
  queued?: boolean;
};

export type FinishedCall = {
  id: string;
  plan: Plan;
  endReason: EndReason;
  durationSec: number;
  error: string | null;
  timeline: TimelineItem[];
  finishedAt: number;
  callId?: string;
  summaryState?: "pending" | "done" | "failed";
  summary?: CallSummary;
  // ElevenLabs' own record of the call, more complete than the live captions.
  record?: RecordLine[];
  // The business asked not to be recorded: only the summary is kept, no transcript or captions.
  noRecording?: boolean;
};

export type RecordLine = { speaker: "business" | "doch"; text: string; english?: string };

export type SampleReportKind = "done" | "prescription" | "no-answer" | "declined" | "hung-up" | "follow-up";
