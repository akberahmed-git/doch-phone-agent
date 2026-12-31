"use client";

// "Try a sample call": briefing, plan, live call and report with a made-up patient and practice.
// Uses the real screens, but keeps everything in memory: nothing is dialled, sent or saved.

import { useEffect, useState } from "react";
import { makeSample, SAMPLE_USER } from "@/lib/sample-call";
import { LiveCall } from "./LiveCall";
import { SampleBriefing } from "./SampleBriefing";
import { CallReport, PlanSheet } from "./screens";
import type { FinishedCall } from "./types";
import { useSampleCall } from "./useSampleCall";

export function SampleCall({
  realCallLabel,
  close,
  makeRealCall,
}: {
  realCallLabel: string;
  close: () => void;
  makeRealCall: () => void;
}) {
  const [sample] = useState(() => makeSample());
  const [stage, setStage] = useState<"briefing" | "plan" | "live" | "report">("briefing");
  const { state, summary, start, answer, hangUp, stop } = useSampleCall(sample);
  const ended = state.phase === "ended";

  // As on a real call: the report opens by itself 2 seconds after the call ends.
  useEffect(() => {
    if (!ended || stage !== "live") return;
    const timer = window.setTimeout(() => setStage("report"), 2000);
    return () => window.clearTimeout(timer);
  }, [ended, stage]);

  function backTo(next: "briefing" | "plan") {
    stop();
    setStage(next);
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
      {(stage === "briefing" || stage === "plan") && (
        <div className="sample-background" inert={stage === "plan"}>
          <SampleBriefing business={sample.plan.contactName} lines={sample.briefing} done={stage === "plan"} onDone={() => setStage("plan")} close={close} />
        </div>
      )}
      {stage === "plan" && (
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
      )}
      {stage === "live" && (
        <LiveCall
          state={state}
          userName={SAMPLE_USER.fullName}
          goBack={() => backTo("plan")}
          openReport={() => setStage("report")}
          onAnswered={(id, text) => void answer(id, text)}
          hangUp={hangUp}
          backToPlan={() => backTo("plan")}
          sample
        />
      )}
      {stage === "report" && (
        <CallReport
          call={report}
          userName={SAMPLE_USER.fullName}
          done={close}
          again={() => backTo("briefing")}
          retrySummary={() => undefined}
          sample={{ realCallLabel, makeRealCall }}
        />
      )}
      {/* On top of every step, sheets included, so nobody takes this for a real call. */}
      <span className="sample-tag">Sample call</span>
    </>
  );
}
