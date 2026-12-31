"use client";

// "Try a sample call": plan, live call and report with a made-up patient and practice.
// Uses the real screens, but keeps everything in memory: nothing is dialled, sent or saved.

import { useEffect, useState, type ReactNode } from "react";
import { makeSample, SAMPLE_USER } from "@/lib/sample-call";
import { LiveCall } from "./LiveCall";
import { CallReport, PlanSheet } from "./screens";
import type { FinishedCall } from "./types";
import { useSampleCall } from "./useSampleCall";

export function SampleCall({
  background,
  realCallLabel,
  close,
  makeRealCall,
}: {
  background: ReactNode; // the screen it was opened from, shown behind the plan
  realCallLabel: string;
  close: () => void;
  makeRealCall: () => void;
}) {
  const [sample] = useState(() => makeSample());
  const [stage, setStage] = useState<"plan" | "live" | "report">("plan");
  const { state, summary, start, answer, hangUp, stop } = useSampleCall(sample);
  const ended = state.phase === "ended";

  // As on a real call: the report opens by itself 2 seconds after the call ends.
  useEffect(() => {
    if (!ended || stage !== "live") return;
    const timer = window.setTimeout(() => setStage("report"), 2000);
    return () => window.clearTimeout(timer);
  }, [ended, stage]);

  function playAgain() {
    stop();
    setStage("plan");
  }

  const report: FinishedCall = {
    id: "sample",
    plan: sample.plan,
    endReason: state.endReason ?? "completed",
    durationSec: state.durationSec ?? 0,
    error: null,
    timeline: state.timeline,
    finishedAt: 0,
    summaryState: "done",
    ...(summary ? { summary } : {}),
  };

  return (
    <>
      {stage === "plan" && (
        <>
          <div className="sample-background" inert>
            {background}
          </div>
          <PlanSheet
            plan={sample.plan}
            userName={SAMPLE_USER.spoken}
            onClose={close}
            onCall={() => {
              setStage("live");
              void start();
            }}
            callBusy={false}
            sample
          />
        </>
      )}
      {stage === "live" && (
        <LiveCall
          state={state}
          userName={SAMPLE_USER.fullName}
          goBack={playAgain}
          openReport={() => setStage("report")}
          onAnswered={(id, text) => void answer(id, text)}
          hangUp={hangUp}
          backToPlan={playAgain}
          sample
        />
      )}
      {stage === "report" && (
        <CallReport
          call={report}
          userName={SAMPLE_USER.fullName}
          done={close}
          again={playAgain}
          retrySummary={() => undefined}
          sample={{ realCallLabel, makeRealCall }}
        />
      )}
      {/* On top of every step, sheets included, so nobody takes this for a real call. */}
      <span className="sample-tag">Sample call</span>
    </>
  );
}
