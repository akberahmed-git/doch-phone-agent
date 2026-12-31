"use client";

// Plays the scripted sample call into the same state shape as a real one (useLiveCall),
// so the live call screen and the report can't tell the difference. No network requests.

import { useCallback, useEffect, useRef, useState } from "react";
import type { Sample, ScriptLine } from "@/lib/sample-call";
import type { CallSummary } from "@/lib/summary";
import type { EndReason, LiveCallState } from "./types";

const idle: LiveCallState = {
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

const QUESTION_ID = "sample-question";
// The same window as a real call (ANSWER_WINDOW_MS in lib/proof/questions.ts).
const ANSWER_MS = 25_000;

// Calm enough to read the English and glance at the German. Slower than reading speed, faster than
// real speech, because there is no sound to fill the time.
const speakingMs = (l: ScriptLine) => 900 + l.german.length * 14;
const readingMs = (l: ScriptLine) => 1200 + l.english.length * 33;
// "One moment please" gets a breath before Doch asks, and the answer another before the call goes on.
const BEFORE_QUESTION_MS = 1200;
const AFTER_ANSWER_MS = 1500;

export function useSampleCall(sample: Sample) {
  const [state, setState] = useState<LiveCallState>(idle);
  const [summary, setSummary] = useState<CallSummary | null>(null);
  // Bumped on every start, answer and hang-up, so an older run of the script stops.
  const run = useRef(0);
  const dochLines = useRef(0);
  const answered = useRef(false);

  const play = useCallback(async (mine: number, lines: ScriptLine[], prefix: string): Promise<boolean> => {
    for (const [n, line] of lines.entries()) {
      const id = `${prefix}-${n}`;
      const put = (final: boolean) =>
        setState((s) => ({
          ...s,
          timeline: [
            ...s.timeline.filter((i) => i.id !== id),
            { kind: "line", id, speaker: line.speaker, german: final ? line.german : "…", english: final ? line.english : undefined, final },
          ],
        }));
      put(false);
      await wait(speakingMs(line));
      if (run.current !== mine) return false;
      put(true);
      if (line.speaker === "doch") dochLines.current += 1;
      await wait(readingMs(line));
      if (run.current !== mine) return false;
    }
    return true;
  }, []);

  const end = useCallback((reason: EndReason, result: CallSummary | null) => {
    setSummary(result);
    setState((s) => ({
      ...s,
      phase: "ended",
      endReason: reason,
      durationSec: s.answeredAt && s.startedAt ? Math.round((Date.now() - s.startedAt) / 1000) : 0,
      activeQuestionId: null,
      timeline: s.timeline.filter((i) => !(i.kind === "line" && !i.final)),
    }));
  }, []);

  const start = useCallback(async () => {
    const mine = ++run.current;
    dochLines.current = 0;
    answered.current = false;
    setSummary(null);
    setState({ ...idle, phase: "dialling", plan: sample.plan, startedAt: Date.now() });
    await wait(1200);
    if (run.current !== mine) return;
    setState((s) => ({ ...s, phase: "ringing" }));
    await wait(2000);
    if (run.current !== mine) return;
    setState((s) => ({ ...s, phase: "live", answeredAt: Date.now() }));
    if (!(await play(mine, sample.opening, "opening"))) return;
    await wait(BEFORE_QUESTION_MS);
    if (run.current !== mine) return;
    setState((s) => ({
      ...s,
      activeQuestionId: QUESTION_ID,
      timeline: [...s.timeline, { kind: "question", id: QUESTION_ID, ...sample.question, expiresAt: new Date(Date.now() + ANSWER_MS).toISOString(), state: "pending" }],
    }));
  }, [play, sample]);

  const answer = useCallback(
    async (id: string, text: string | null) => {
      if (answered.current) return;
      answered.current = true;
      const mine = ++run.current;
      const ending = sample.endingFor(text);
      setState((s) => ({
        ...s,
        activeQuestionId: null,
        timeline: s.timeline.map((i) => (i.kind === "question" && i.id === id ? { ...i, state: text ? "answered" : "timeout", answer: text } : i)),
      }));
      await wait(AFTER_ANSWER_MS);
      if (run.current !== mine) return;
      if (await play(mine, ending.lines, "ending")) end("completed", ending.summary);
    },
    [end, play, sample],
  );

  const hangUp = useCallback(async (): Promise<string | null> => {
    run.current += 1;
    // Before Doch has said anything, nothing was shared: that's a cancelled call, as in the real app.
    if (dochLines.current === 0) end("cancelled", null);
    else end("completed", sample.stopped(dochLines.current));
    return null;
  }, [end, sample]);

  const stop = useCallback(() => {
    run.current += 1;
    setState(idle);
  }, []);

  useEffect(
    () => () => {
      run.current += 1;
    },
    [],
  );

  return { state, summary, start, answer, hangUp, stop };
}

function wait(ms: number) {
  return new Promise<void>((resolve) => window.setTimeout(resolve, ms));
}
