// Shared types for the Doch app screens.

// What Doch DE gets for one call. Until the Doch EN hand-over is built,
// the user fills these in by hand on the plan sheet. German fields go to Doch as written.
export type Plan = {
  contactName: string; // shown in the app, e.g. "Hausverwaltung Müller"
  phone: string; // +49…
  germanName: string; // with article, e.g. "der Hausverwaltung Müller"
  connection: string; // German, e.g. "Mieter in der Beispielstraße 12"; empty = first contact
  goal: string; // German
  facts: string; // German, what Doch may share
  times: string; // German, times the user accepts
  proxyReason: string; // German, optional
};

export type Profile = { fullName: string; email: string };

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
  options: string[];
  expiresAt: string;
  state: "pending" | "answered" | "timeout";
  answer?: string | null;
};

export type TimelineItem = LineItem | QuestionItem;

export type CallPhase = "idle" | "starting" | "dialling" | "ringing" | "live" | "ended";
export type EndReason = "completed" | "no-answer" | "busy" | "failed" | "cancelled" | "error";

export type LiveCallState = {
  phase: CallPhase;
  plan: Plan | null;
  startedAt: number | null;
  answeredAt: number | null;
  durationSec: number | null;
  endReason: EndReason | null;
  error: string | null;
  timeline: TimelineItem[];
  activeQuestionId: string | null;
};

export type FinishedCall = {
  id: string;
  plan: Plan;
  endReason: EndReason;
  durationSec: number;
  error: string | null;
  timeline: TimelineItem[];
  finishedAt: number;
};

export type SampleReportKind = "done" | "no-answer" | "declined" | "hung-up" | "follow-up";
