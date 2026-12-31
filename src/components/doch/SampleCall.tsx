"use client";

// "Try a sample call": briefing, plan, live call and report at a made-up practice.
// The visitor either talks to Doch or watches a scripted briefing. The call itself is always
// simulated: nobody is dialled, and nothing is saved in the app.

import { useEffect, useMemo, useState } from "react";
import { cleanName, defaultWishes, makeSample, PRACTICE, scriptedBriefing, visitor, type Wishes } from "@/lib/sample-call";
import { LiveCall } from "./LiveCall";
import { SampleBriefing } from "./SampleBriefing";
import { SampleVoice } from "./SampleVoice";
import { CallReport, PlanSheet } from "./screens";
import type { FinishedCall } from "./types";
import { BackButton, Shell } from "./ui";
import { useSampleCall } from "./useSampleCall";
import { startVoice, warmUp, type VoiceStart } from "./voiceStart";

export function SampleCall({ realCallLabel, close, makeRealCall }: { realCallLabel: string; close: () => void; makeRealCall: () => void }) {
  const [scripted] = useState(() => {
    const wishes = defaultWishes();
    return { wishes, briefing: scriptedBriefing(wishes) };
  });
  const [wishes, setWishes] = useState<Wishes>(scripted.wishes);
  const [name, setName] = useState("");
  const [nameMissing, setNameMissing] = useState(false);
  const [voice, setVoice] = useState<VoiceStart | null>(null);
  const [mode, setMode] = useState<"watch" | "talk">("talk");
  // Goes up each time they come back to change the plan, so Doch starts a fresh conversation.
  const [changes, setChanges] = useState(0);
  const [stage, setStage] = useState<"start" | "briefing" | "plan" | "live" | "report">("start");
  const sample = useMemo(() => (mode === "talk" ? makeSample(wishes, visitor(name)) : makeSample(wishes)), [mode, name, wishes]);
  const { state, summary, start, answer, hangUp, stop } = useSampleCall(sample);
  const ended = state.phase === "ended";

  // As on a real call: the report opens by itself 2 seconds after the call ends.
  useEffect(() => {
    if (!ended || stage !== "live") return;
    const timer = window.setTimeout(() => setStage("report"), 2000);
    return () => window.clearTimeout(timer);
  }, [ended, stage]);

  // Have a link to Doch ready on the two screens where the next tap starts a talk.
  useEffect(() => {
    if (stage === "start" || (stage === "plan" && mode === "talk")) warmUp();
  }, [mode, stage]);

  function backTo(next: "start" | "plan") {
    stop();
    setStage(next);
  }
  function watch() {
    setWishes(scripted.wishes);
    setMode("watch");
    setStage("briefing");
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
      {stage === "start" && (
        <Shell>
          <main className="screen-scroll sample-start">
            <BackButton onClick={close} />
            <h1>Book a check-up with Doch</h1>
            <p className="sample-lead">
              Pretend you need a check-up at {PRACTICE}, a made-up practice. Tell Doch when you&apos;re free, out loud, in English.
            </p>
            <form
              id="sample-start"
              onSubmit={(e) => {
                e.preventDefault();
                const clean = cleanName(name);
                if (!clean) {
                  setNameMissing(true);
                  return;
                }
                // First thing in the tap, or iPhones won't let Doch speak straight away.
                setVoice(startVoice());
                setName(clean);
                setMode("talk");
                setChanges(0);
                setStage("briefing");
              }}
            >
              <label className="sample-name">
                <span>What should Doch call you?</span>
                <input
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    setNameMissing(false);
                  }}
                  maxLength={24}
                  autoComplete="off"
                  aria-invalid={nameMissing || undefined}
                />
                {nameMissing && (
                  <small className="field-message" role="alert">
                    Add a first name. It doesn&apos;t have to be your real one.
                  </small>
                )}
              </label>
            </form>
            <div className="sample-start-actions">
              <button className="primary-button" type="submit" form="sample-start">
                Talk to Doch
              </button>
              <button className="text-link" type="button" onClick={watch}>
                Watch a sample instead
              </button>
              <p className="supporting">
                Uses your microphone. ElevenLabs and Claude process what you say, and the transcript is deleted from ElevenLabs after a day. Please don&apos;t share real health details. Nobody gets called.
              </p>
            </div>
          </main>
        </Shell>
      )}
      {(stage === "briefing" || stage === "plan") && (
        <div className="sample-background" inert={stage === "plan"}>
          {mode === "watch" ? (
            <SampleBriefing business={PRACTICE} lines={scripted.briefing} done={stage === "plan"} onDone={() => setStage("plan")} close={close} />
          ) : voice ? (
            <SampleVoice
              key={changes}
              first={voice}
              name={name}
              current={changes > 0 ? wishes : null}
              done={stage === "plan"}
              onBriefed={(next) => {
                setWishes(next);
                setStage("plan");
              }}
              otherWay={changes > 0 ? { label: "Keep the plan as it is", go: () => setStage("plan") } : { label: "Watch the sample", go: watch }}
              close={() => setStage(changes > 0 ? "plan" : "start")}
            />
          ) : null}
        </div>
      )}
      {stage === "plan" && (
        <PlanSheet
          plan={sample.plan}
          userName={sample.person.german}
          onClose={() => backTo("start")}
          onCall={() => {
            setStage("live");
            void start();
          }}
          callBusy={false}
          sample={{
            // One tap for the one choice that's quicker to tap than to say.
            setFallback: (fallback) => setWishes((w) => ({ ...w, fallback })),
            // Everything else by talking to Doch again, the way the plan was made.
            ...(mode === "talk"
              ? {
                  change: () => {
                    setVoice(startVoice());
                    setChanges((n) => n + 1);
                    setStage("briefing");
                  },
                }
              : {}),
          }}
        />
      )}
      {stage === "live" && (
        <LiveCall
          state={state}
          userName={sample.person.fullName}
          goBack={() => backTo("plan")}
          onAnswered={(id, text) => void answer(id, text)}
          hangUp={hangUp}
          backToPlan={() => backTo("plan")}
          sample
        />
      )}
      {stage === "report" && (
        <CallReport call={report} userName={sample.person.fullName} done={close} again={() => backTo("start")} retrySummary={() => undefined} sample={{ realCallLabel, makeRealCall }} />
      )}
      {/* On top of every step, sheets included, so nobody takes this for a real call. */}
      <span className="sample-tag">Sample call</span>
    </>
  );
}
