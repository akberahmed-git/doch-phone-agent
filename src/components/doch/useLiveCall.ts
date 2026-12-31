"use client";

// Runs one real call: starts it on our server, then listens to the live event stream
// (captions, call status, Needs you questions) and keeps it all in one state object.

import { useCallback, useEffect, useRef, useState } from "react";
import type { CaptionEvent } from "@/lib/proof/captions";
import { PICKUP_ENDINGS } from "@/lib/proof/pickup";
import { factsWithProfile, proxyReasonFor } from "./validation";
import type { Address, EndReason, LineItem, LiveCallState, Plan, TimelineItem } from "./types";
import { stripArticle } from "@/lib/germanName";

const initialState: LiveCallState = {
  phase: "idle",
  plan: null,
  callId: null,
  startedAt: null,
  answeredAt: null,
  durationSec: null,
  endReason: null,
  error: null,
  timeline: [],
  activeQuestionId: null,
};

// Status labels come from /api/proof/status. Only these end the call.
const ENDINGS: Array<[string, EndReason]> = [
  ["Call ended", "completed"],
  ["No answer", "no-answer"],
  ["Line busy", "busy"],
  ["Call failed", "failed"],
  ["Call cancelled", "cancelled"],
];

function upsertLine(timeline: TimelineItem[], e: Extract<CaptionEvent, { type: "line" }>): TimelineItem[] {
  // A finished sentence replaces the grey "still talking" line of the same speaker.
  const partialId = e.id.replace(/-[^-]+$/, "-partial");
  // A finished sentence from either side also clears the other side's grey line: they've stopped
  // talking, and a partial that never got its final would otherwise sit there looking frozen.
  const next = e.final
    ? timeline.filter((i) => !(i.kind === "line" && (i.id === partialId || (!i.final && i.speaker !== e.speaker))))
    : [...timeline];
  const index = next.findIndex((i) => i.kind === "line" && i.id === e.id);
  const previous = index >= 0 ? (next[index] as LineItem) : undefined;
  const line: LineItem = {
    kind: "line",
    id: e.id,
    speaker: e.speaker,
    german: e.german,
    english: e.english ?? previous?.english,
    final: e.final,
  };
  if (index >= 0) next[index] = line;
  else next.push(line);
  return next;
}

// A line from ElevenLabs' own transcript (see /api/proof/live).
type LiveLine = { index: number; speaker: "business" | "doch"; text: string; english?: string };

// ElevenLabs' lines replace the captions: Doch's are exactly what it said, the business's are what
// Doch heard. The first time they arrive, the captions' finished lines go. Grey "still talking"
// lines stay as a sign someone is speaking, and go when that speaker's line arrives.
function applyLive(s: LiveCallState, lines: LiveLine[]): LiveCallState {
  if (lines.length === 0 || s.phase === "idle") return s;
  let timeline = s.timeline;
  if (!s.liveRecord) {
    // First time: put each ElevenLabs line where the matching caption line was, in order, so the
    // screen doesn't jump (fix 7). Caption lines left over after that go.
    const captionSlots = timeline.map((i, n) => (i.kind === "line" && i.final ? n : -1)).filter((n) => n >= 0);
    const placed = new Set<number>();
    lines.forEach((l, k) => {
      const slot = captionSlots[k];
      if (slot === undefined) return;
      const previous = timeline[slot] as LineItem;
      timeline = timeline.map((i, n) =>
        n === slot ? { kind: "line" as const, id: `el-${l.index}`, speaker: l.speaker, german: l.text, english: l.english ?? (previous.speaker === l.speaker ? previous.english : undefined), final: true } : i,
      );
      placed.add(slot);
    });
    timeline = timeline.filter((i, n) => !(i.kind === "line" && i.final && !i.id.startsWith("el-") && !placed.has(n)));
  }
  for (const l of lines) {
    const id = `el-${l.index}`;
    timeline = timeline.filter((i) => !(i.kind === "line" && !i.final && i.speaker === l.speaker));
    const index = timeline.findIndex((i) => i.kind === "line" && i.id === id);
    const previous = index >= 0 ? (timeline[index] as LineItem) : undefined;
    const line: LineItem = { kind: "line", id, speaker: l.speaker, german: l.text, english: l.english ?? previous?.english, final: true };
    if (index >= 0) timeline = timeline.map((i, n) => (n === index ? line : i));
    else timeline = [...timeline, line];
  }
  return { ...s, liveRecord: true, timeline };
}

function closeQuestion(s: LiveCallState, id: string, answer: string | null): LiveCallState {
  const timeline = s.timeline.map((i) =>
    i.kind === "question" && i.id === id && i.state === "pending"
      ? { ...i, state: answer ? ("answered" as const) : ("timeout" as const), answer }
      : i,
  );
  return { ...s, timeline, activeQuestionId: s.activeQuestionId === id ? null : s.activeQuestionId };
}

// Doch hung up at pickup (closed, keypad menu, too long in the queue). Twilio's own
// "Call ended" follows, but by then the call has already ended with this outcome.
const PICKUP_REASONS: Array<[string, EndReason]> = [
  [PICKUP_ENDINGS.closed, "closed"],
  [PICKUP_ENDINGS.phone_menu, "phone-menu"],
  [PICKUP_ENDINGS.queue_timeout, "queue-timeout"],
];

function endCall(s: LiveCallState, reason: EndReason, durationSec: number): LiveCallState {
  return {
    ...s,
    phase: "ended",
    endReason: reason,
    durationSec,
    queued: false,
    activeQuestionId: null,
    timeline: s.timeline
      .filter((i) => !(i.kind === "line" && !i.final))
      .map((i) => (i.kind === "question" && i.state === "pending" ? { ...i, state: "timeout" as const, answer: null } : i)),
  };
}

function applyStatus(s: LiveCallState, status: string): LiveCallState {
  if (s.phase === "ended") return s;
  if (status === "Waiting in their queue") return { ...s, queued: true };
  if (status.startsWith("Greeting heard") || status.startsWith("No greeting heard")) return { ...s, queued: false };
  const pickup = PICKUP_REASONS.find(([label]) => label === status);
  if (pickup) return endCall(s, pickup[1], s.answeredAt ? Math.round((Date.now() - s.answeredAt) / 1000) : 0);
  if (status.startsWith("Calling ") || status === "Dialling") {
    return s.phase === "starting" ? { ...s, phase: "dialling" } : s;
  }
  if (status === "Ringing") return { ...s, phase: "ringing" };
  if (status === "Answered") return { ...s, phase: "live", answeredAt: Date.now() };

  const match = status.match(/^(Call ended|No answer|Line busy|Call failed|Call cancelled)(?: \((\d+) s\))?$/);
  if (!match) return s;
  let reason = ENDINGS.find(([label]) => label === match[1])?.[1] ?? "completed";
  // Twilio says "completed" for a call that was rejected before anyone picked up.
  if (reason === "completed" && s.answeredAt === null) reason = "no-answer";
  const fallback = s.answeredAt ? Math.round((Date.now() - s.answeredAt) / 1000) : 0;
  return endCall(s, reason, match[2] ? Number(match[2]) : fallback);
}

function reduce(s: LiveCallState, e: CaptionEvent): LiveCallState {
  if (s.phase === "idle") return s;
  switch (e.type) {
    case "line":
      if (s.liveRecord) {
        // ElevenLabs' transcript is on screen: drop finished captions, keep only a "speaking" hint.
        if (e.final) return s;
        return { ...s, timeline: upsertLine(s.timeline, { ...e, german: "…", english: undefined }) };
      }
      return { ...s, timeline: upsertLine(s.timeline, e) };
    case "question": {
      if (s.timeline.some((i) => i.kind === "question" && i.id === e.id)) return s;
      const open = s.phase !== "ended" && new Date(e.expiresAt).getTime() > Date.now();
      return {
        ...s,
        timeline: [
          ...s.timeline,
          {
            kind: "question",
            id: e.id,
            questionEn: e.questionEn,
            questionDe: e.questionDe,
            why: e.why ?? "",
            options: e.options,
            expiresAt: e.expiresAt,
            state: open ? "pending" : "timeout",
            answer: open ? undefined : null,
          },
        ],
        activeQuestionId: open ? e.id : s.activeQuestionId,
      };
    }
    case "answered":
      return closeQuestion(s, e.id, e.answer);
    case "status":
      return applyStatus(s, e.status);
    case "error":
      // Shown on the live screen, but the call carries on (for example a translation hiccup).
      return { ...s, error: e.message };
  }
}

// How often the screen asks for new captions. About a second feels live.
const POLL_MS = 800;
// How often it asks for ElevenLabs' transcript. Slower: each request goes to ElevenLabs.
const LIVE_POLL_MS = 2_500;

export function useLiveCall() {
  const [state, setState] = useState<LiveCallState>(initialState);
  // Bumped on every new call, so an old call's polling loop knows to stop.
  const generation = useRef(0);
  // The running call's ID, for End call.
  const callIdRef = useRef<string | null>(null);

  const stopListening = useCallback(() => {
    generation.current += 1;
  }, []);

  // Asks the server for this call's new events until the call is cleared or replaced.
  const listen = useCallback((callId: string) => {
    const mine = ++generation.current;
    let after = 0;
    const tick = async () => {
      if (generation.current !== mine) return;
      try {
        const res = await fetch(`/api/proof/events?call=${callId}&after=${after}`, { cache: "no-store" });
        const data = (await res.json().catch(() => ({}))) as { events?: Array<{ id: number; event: CaptionEvent }> };
        if (generation.current !== mine) return;
        for (const { id, event } of data.events ?? []) {
          after = Math.max(after, id);
          setState((s) => reduce(s, event));
        }
      } catch {
        // A missed poll is fine: the next one catches up.
      }
      window.setTimeout(tick, POLL_MS);
    };
    void tick();

    // ElevenLabs' own transcript, every few seconds. If it has nothing, the captions stay.
    let conv = "";
    let have = 0;
    const liveTick = async () => {
      if (generation.current !== mine) return;
      try {
        const res = await fetch(`/api/proof/live?call=${callId}&have=${have}${conv ? `&conv=${encodeURIComponent(conv)}` : ""}`, { cache: "no-store" });
        const data = (await res.json().catch(() => ({}))) as { conversation?: string | null; lines?: LiveLine[] };
        if (generation.current !== mine) return;
        if (data.conversation) conv = data.conversation;
        const lines = data.lines ?? [];
        if (lines.length > 0) {
          have = Math.max(have, ...lines.map((l) => l.index + 1));
          setState((s) => applyLive(s, lines));
        }
      } catch {
        // Missed: the next one catches up.
      }
      window.setTimeout(liveTick, LIVE_POLL_MS);
    };
    window.setTimeout(liveTick, LIVE_POLL_MS);
  }, []);

  const start = useCallback(
    async (plan: Plan, userName: string, callerId: string | undefined, profile: { fullName: string; firstName?: string; email: string; mobile: string; verified: boolean; callerPass?: string; address: Address }) => {
      stopListening();
      setState({ ...initialState, phase: "starting", plan, startedAt: Date.now() });
      try {
        const res = await fetch("/api/proof/call", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            to: plan.phone.replace(/[\s()/-]/g, ""),
            // How Doch names the user: "Frau Malone" on business calls, the first name on personal ones.
            userName,
            // For bookings and record lookups, spelled if asked.
            userFullName: profile.fullName,
            userFirstName: profile.firstName || profile.fullName.split(" ")[0] || "",
            businessName: stripArticle(plan.germanName || plan.contactName),
            // Doch DE reads the "personal:" prefix and switches to its personal-call rules.
            relationship: plan.personal ? `personal: ${plan.connection.trim() || "someone the user knows"}` : plan.connection,
            callGoal: plan.goal,
            callType: plan.callType,
            clearedDetails: factsWithProfile(plan.facts, profile),
            availableTimes:
              plan.ifNotPossible === "earliest" && plan.times
                ? plan.personal
                  ? `${plan.times}. If they suggest something different, that's fine too.`
                  : `${plan.times}. If they can't do these times, another day is fine too, but only at a similar time of day (Monday to Friday, 8:00 to 18:00). For a different time of day, ask the user first.`
                : plan.times,
            secrets: plan.secrets,
            proxyReason: proxyReasonFor(plan, userName),
            callerId,
            callerPass: profile.callerPass,
          }),
        });
        const data = (await res.json().catch(() => ({}))) as { error?: string; callId?: string };
        if (!res.ok) {
          setState((s) => ({ ...s, phase: "ended", endReason: "error", durationSec: 0, error: data.error ?? "Couldn't start the call." }));
          return;
        }
        setState((s) => ({ ...(s.phase === "starting" ? { ...s, phase: "dialling" as const } : s), callId: data.callId ?? null }));
        if (data.callId) {
          callIdRef.current = data.callId;
          listen(data.callId);
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        setState((s) => ({ ...s, phase: "ended", endReason: "error", durationSec: 0, error: message }));
      }
    },
    [stopListening, listen],
  );

  // The user tapped End call. Returns an error message, or null when Twilio hung up.
  const hangUp = useCallback(async (): Promise<string | null> => {
    const callId = callIdRef.current;
    if (!callId) return "This call isn't running any more.";
    try {
      const res = await fetch("/api/proof/hangup", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ callId }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      return res.ok ? null : (data.error ?? "Couldn't end the call. Try again.");
    } catch {
      return "Couldn't end the call. Check your connection and try again.";
    }
  }, []);

  // The user answered (or the countdown ran out) on this device.
  const markAnswered = useCallback((id: string, answer: string | null) => {
    setState((s) => closeQuestion(s, id, answer));
  }, []);

  const clear = useCallback(() => {
    stopListening();
    setState(initialState);
  }, [stopListening]);

  // Keep listening a little after the call ends: the last sentences and their
  // translations arrive a few seconds after Twilio says the call is over.
  useEffect(() => {
    if (state.phase !== "ended") return;
    const timer = window.setTimeout(stopListening, 15_000);
    return () => window.clearTimeout(timer);
  }, [state.phase, stopListening]);

  useEffect(() => stopListening, [stopListening]);

  return { state, start, markAnswered, clear, hangUp };
}
