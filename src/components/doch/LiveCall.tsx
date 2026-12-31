"use client";

// The live call screen: real captions (English on top, German below),
// call status, and the Needs you sheet when Doch asks the user something.

import { PROVIDER_DOWN_NOTE, useProviderStatus } from "./ProviderStatus";
import { useEffect, useRef, useState } from "react";
import { getRecognition, hasRecognition, type Recognition } from "@/lib/speech";
import type { LineItem, LiveCallState, QuestionItem } from "./types";
import { BackButton, PrimaryButton, Shell, StatusPill, formatTime } from "./ui";

const STATUS_LABEL: Record<LiveCallState["phase"], string> = {
  idle: "",
  starting: "Dialling",
  dialling: "Dialling",
  ringing: "Ringing",
  live: "Live",
  ended: "Call ended",
};

function useNow(active: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const timer = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(timer);
  }, [active]);
  return now;
}

// Fix 7: one line saying what's happening now, worked out from the call itself, never written by the model.
function callStage(state: LiveCallState, asking: boolean): string {
  if (state.phase === "ended") return "Call ended";
  if (state.phase === "starting" || state.phase === "dialling") return "Calling";
  if (state.phase === "ringing") return "Ringing";
  if (state.phase !== "live") return "";
  if (state.queued) return "In their queue";
  if (asking) return "Needs you · they're on hold";
  const lines = state.timeline.filter((i): i is LineItem => i.kind === "line");
  const businessSpoke = lines.some((l) => l.speaker === "business" && l.final);
  const dochSpoke = lines.some((l) => l.speaker === "doch");
  if (lines.some((l) => l.speaker === "business" && !l.final)) return "They're talking";
  if (!businessSpoke) return dochSpoke ? "Introducing itself" : "Connecting";
  const last = [...lines].reverse().find((l) => l.final);
  return last?.speaker === "doch" ? "Waiting for their answer" : "Doch is answering";
}

export function callSeconds(state: LiveCallState, now: number) {
  if (state.phase === "ended") return state.durationSec ?? 0;
  return state.startedAt ? (now - state.startedAt) / 1000 : 0;
}

// Fix 7: a chat bubble per line. English is the main line; the German sits small underneath.
// While someone is still talking, or the English isn't back yet, only the German shows, small.
function CaptionLine({ line, businessLabel, live }: { line: LineItem; businessLabel: string; live: boolean }) {
  const who = line.speaker === "doch" ? "Doch" : businessLabel;
  const english = line.english?.trim() ?? "";
  // Once the call switches to English, the line and its "translation" are the same.
  const sameAsGerman = english !== "" && english === line.german.trim();
  return (
    <div className={`caption-line ${line.speaker === "doch" ? "doch" : ""} ${line.final ? "" : "partial"}`}>
      <small>{who}</small>
      {english ? (
        <p>{english}</p>
      ) : live ? (
        <p className="translating">{line.final ? "Translating…" : "Speaking…"}</p>
      ) : null}
      {/* After the call, a line that never got its English shows the German as the main line. */}
      {!sameAsGerman && line.german.trim() !== "…" && <p className={english || live ? "german" : ""}>{line.german}</p>}
    </div>
  );
}

function QuestionCard({ item, businessLabel }: { item: QuestionItem; businessLabel: string }) {
  const pill = item.state === "answered" ? "Answered" : item.state === "timeout" ? "No answer" : "Needs you";
  return (
    <div className="needs-answer">
      <span>
        <small>{businessLabel}</small>
        <strong>{item.questionEn}</strong>
        {item.why && <em className="why-line">Why Doch asked: {item.why}</em>}
        {item.state === "answered" && item.answer && <em>You: {item.answer}</em>}
      </span>
      <StatusPill>{pill}</StatusPill>
    </div>
  );
}

export function Transcript({ state, businessLabel, live = false }: { state: Pick<LiveCallState, "timeline">; businessLabel: string; live?: boolean }) {
  return (
    <>
      {state.timeline.map((item) =>
        item.kind === "line" ? (
          <CaptionLine line={item} businessLabel={businessLabel} live={live} key={item.id} />
        ) : (
          <QuestionCard item={item} businessLabel={businessLabel} key={item.id} />
        ),
      )}
    </>
  );
}

export function LiveCall({
  state,
  userName,
  goBack,
  openReport,
  onAnswered,
  hangUp,
  backToPlan,
  sample = false,
}: {
  state: LiveCallState;
  userName: string;
  goBack: () => void;
  openReport: () => void;
  onAnswered: (id: string, answer: string | null) => void;
  hangUp: () => Promise<string | null>;
  backToPlan: () => void;
  sample?: boolean; // the scripted sample call: no requests to our server
}) {
  const ended = state.phase === "ended";
  const now = useNow(!ended);
  const captionsRef = useRef<HTMLDivElement>(null);
  const [autoScroll, setAutoScroll] = useState(true);
  const name = state.plan?.contactName ?? "Call";
  const businessLabel = name;
  const question = state.timeline.find(
    (i): i is QuestionItem => i.kind === "question" && i.id === state.activeQuestionId && i.state === "pending",
  );
  const failedToStart = ended && state.endReason === "error";
  const provider = useProviderStatus(!sample);
  const waitingForPickup = state.phase === "starting" || state.phase === "dialling" || state.phase === "ringing";
  const statusLabel = state.phase === "live" && state.queued ? "In their queue" : STATUS_LABEL[state.phase];

  // Follow the newest line unless the user scrolled up to read.
  const lastItem = state.timeline[state.timeline.length - 1];
  const scrollKey = `${state.timeline.length}-${lastItem && lastItem.kind === "line" ? `${lastItem.german.length}-${lastItem.english?.length ?? 0}` : ""}-${ended}`;
  useEffect(() => {
    if (!autoScroll) return;
    const frame = window.requestAnimationFrame(() => {
      const list = captionsRef.current;
      list?.scrollTo({ top: list.scrollHeight, behavior: "smooth" });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [scrollKey, autoScroll]);

  // Only the user's own scrolling may stop the auto-follow. Scroll events from the app's
  // own smooth scrolling (while new lines keep growing the list) used to switch it off by mistake.
  const userScrollAt = useRef(0);
  const markUserScroll = () => {
    userScrollAt.current = Date.now();
  };
  const handleScroll = () => {
    const list = captionsRef.current;
    if (!list) return;
    const atBottom = list.scrollHeight - list.scrollTop - list.clientHeight < 60;
    if (atBottom) setAutoScroll(true);
    else if (Date.now() - userScrollAt.current < 1000) setAutoScroll(false);
  };
  const scrollToLatest = () => {
    setAutoScroll(true);
    captionsRef.current?.scrollTo({ top: captionsRef.current.scrollHeight, behavior: "smooth" });
  };

  const orbLabel = waitingForPickup ? STATUS_LABEL[state.phase] : ended ? "Finished" : "Doch";
  const stage = callStage(state, Boolean(question));
  // The glow follows whoever spoke last: teal for the business, coral for Doch (Two Voices).
  const lastLine = [...state.timeline].reverse().find((i): i is LineItem => i.kind === "line");
  const speaker = ended || !lastLine ? "none" : lastLine.speaker === "doch" ? "doch" : "them";

  return (
    <Shell className={`live-screen speaking-${speaker}`}>
      <main className={`live-layout ${question ? "is-asking" : ""}`} aria-hidden={question ? true : undefined}>
        <div className="live-pinned">
          <div className="live-heading">
            <BackButton onClick={goBack} />
            <div>
              <h1>{name}</h1>
              <p>{formatTime(callSeconds(state, now))}</p>
            </div>
            <StatusPill pulse={!ended}>{statusLabel}</StatusPill>
          </div>
          <div className={`live-orb ${waitingForPickup || ended ? "idle" : ""}`}>
            <span />
            <span />
            <span />
            <span />
            <small>{orbLabel}</small>
          </div>
          {stage && (
            <p className={`live-stage ${stage === "Needs you" ? "urgent" : ""}`} aria-live="polite">
              {stage}
            </p>
          )}
        </div>
        <div className="captions-wrap">
          <div
            className="captions"
            ref={captionsRef}
            onScroll={handleScroll}
            onWheel={markUserScroll}
            onTouchMove={markUserScroll}
            onPointerDown={markUserScroll}
            onKeyDown={markUserScroll}
            aria-live="polite"
          >
            {waitingForPickup && state.timeline.length === 0 && <p className="calling-copy">Calling {name}…</p>}
            <Transcript state={state} businessLabel={businessLabel} live={!ended} />
            {failedToStart && (
              <div className="call-error">
                <strong>The call didn&apos;t start</strong>
                {state.error}
                {provider.degraded && ` ${PROVIDER_DOWN_NOTE}`}
              </div>
            )}
            {ended && !failedToStart && <p className="call-ended-copy">Call ended · {formatTime(state.durationSec ?? 0)}</p>}
            {!ended && state.error && (
              <div className="call-error">
                <strong>Something went wrong on our side</strong>
                {state.error}
                {provider.degraded && ` ${PROVIDER_DOWN_NOTE}`}
              </div>
            )}
          </div>
          {!autoScroll && (
            <button className="latest-pill" type="button" onClick={scrollToLatest}>
              ↓ Latest
            </button>
          )}
        </div>
      </main>
      {failedToStart ? (
        <div className="live-ended-action">
          <PrimaryButton onClick={backToPlan}>Back to the plan</PrimaryButton>
        </div>
      ) : ended ? (
        <div className="live-ended-action">
          <PrimaryButton onClick={openReport}>See what happened</PrimaryButton>
        </div>
      ) : (
        <EndCallButton hangUp={hangUp} />
      )}
      {question && <QuestionSheet key={question.id} question={question} userName={userName} onClose={(answer) => onAnswered(question.id, answer)} sample={sample} />}
    </Shell>
  );
}

function QuestionSheet({
  question,
  userName,
  onClose,
  sample,
}: {
  question: QuestionItem;
  userName: string;
  onClose: (answer: string | null) => void;
  sample: boolean;
}) {
  const [secondsLeft, setSecondsLeft] = useState(() => Math.max(0, Math.round((new Date(question.expiresAt).getTime() - Date.now()) / 1000)));
  const [listening, setListening] = useState(false);
  const [spoken, setSpoken] = useState("");
  const [typing, setTyping] = useState(() => !hasRecognition());
  const [typed, setTyped] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const recognition = useRef<Recognition | null>(null);
  const spokenRef = useRef("");
  const firstName = userName.split(" ")[0] || "you";

  useEffect(() => {
    navigator.vibrate?.(80);
    const expires = new Date(question.expiresAt).getTime();
    const timer = window.setInterval(() => {
      const left = Math.max(0, Math.round((expires - Date.now()) / 1000));
      setSecondsLeft(left);
      if (left === 0) {
        window.clearInterval(timer);
        recognition.current?.stop();
        onClose(null);
      }
    }, 500);
    return () => window.clearInterval(timer);
    // onClose changes on every render of the parent; the countdown only depends on the question.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [question.expiresAt]);

  async function send(answer: string) {
    const text = answer.trim();
    if (sending) return;
    if (!text) {
      setError("Type an answer first, or tap one of the options.");
      return;
    }
    if (sample) {
      onClose(text);
      return;
    }
    setSending(true);
    setError("");
    try {
      const res = await fetch("/api/proof/answer", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ id: question.id, answer: text }),
      });
      if (res.status === 410) {
        onClose(null); // too late, Doch already moved on
        return;
      }
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setError(data.error ?? "Couldn't send your answer. Try again.");
        setSending(false);
        return;
      }
      onClose(text);
    } catch {
      setError("Couldn't send your answer. Check your connection.");
      setSending(false);
    }
  }

  function startListening() {
    const r = getRecognition();
    if (!r) {
      setTyping(true);
      return;
    }
    spokenRef.current = "";
    setSpoken("");
    r.lang = "en-GB";
    r.interimResults = true;
    r.continuous = true;
    r.onresult = (e) => {
      const text = Array.from(e.results)
        .map((res) => res[0]?.transcript ?? "")
        .join(" ")
        .trim();
      spokenRef.current = text;
      setSpoken(text);
    };
    r.onerror = (e) => {
      if (e.error === "not-allowed") setError("Allow the microphone to answer by voice, or type instead.");
      else if (e.error !== "aborted" && e.error !== "no-speech") setError("Didn't catch that. Try again or tap an answer.");
    };
    r.onend = () => setListening(false);
    recognition.current = r;
    r.start();
    setListening(true);
  }

  function stopListening() {
    if (!listening) return;
    recognition.current?.stop();
    setListening(false);
    // Give the recogniser a moment to deliver the last words.
    window.setTimeout(() => {
      if (spokenRef.current) send(spokenRef.current);
    }, 400);
  }

  const options = question.options.slice(0, 3);

  return (
    <div className="overlay ask-overlay">
      <div className="sheet-backdrop" />
      <section className="sheet question-sheet" role="dialog" aria-modal="true" aria-label="Doch needs you">
        <div className="grabber" />
        <StatusPill>Needs you</StatusPill>
        <h2>{question.questionEn}</h2>
        {question.why && <p className="why-line">Why Doch is asking: {question.why}</p>}
        {question.questionDe && <p className="they-said">They said: “{question.questionDe}”</p>}
        <p className="hold-line">Doch is holding the line: “Einen Moment bitte.”</p>
        <div className="waiting">
          <span className="pulse-dot" />
          Waiting for you · {formatTime(secondsLeft)}
        </div>
        <p className="timeout-note">If you don&apos;t answer, Doch tells them {firstName} will get back to them.</p>
        {options.length > 0 && (
          <div className="answer-list">
            {options.map((option) => (
              <button type="button" disabled={sending} onClick={() => send(option)} key={option}>
                {option}
              </button>
            ))}
          </div>
        )}
        {/* The sample is scripted, so it only understands the three answers above. */}
        {sample ? null : !typing ? (
          <div className="voice-answer">
            {spoken && <blockquote>“{spoken}”</blockquote>}
            {listening && (
              <div className="answer-wave" aria-hidden="true">
                {Array.from({ length: 9 }).map((_, index) => (
                  <span key={index} />
                ))}
              </div>
            )}
            <button
              className={`answer-mic ${listening ? "listening" : ""}`}
              type="button"
              disabled={sending}
              aria-label="Hold to answer by voice"
              onPointerDown={startListening}
              onPointerUp={stopListening}
              onPointerCancel={stopListening}
              onPointerLeave={stopListening}
              onContextMenu={(e) => e.preventDefault()}
            >
              <span className="mic-shape" />
            </button>
            <p>{sending ? "Sending…" : listening ? "Listening… release to send" : "Hold to answer by voice"}</p>
            <button className="text-link type-toggle" type="button" onClick={() => setTyping(true)}>
              Type instead
            </button>
          </div>
        ) : (
          <form
            className="type-answer"
            onSubmit={(e) => {
              e.preventDefault();
              send(typed);
            }}
          >
            <input
              value={typed}
              onChange={(e) => {
                setTyped(e.target.value);
                if (error) setError("");
              }}
              placeholder="Type your answer"
              aria-label="Your answer"
              aria-invalid={error ? true : undefined}
              autoFocus
            />
            <button type="submit" disabled={sending}>
              Send
            </button>
          </form>
        )}
        {error && <p className="answer-error">{error}</p>}
        <p className="answer-note">{sample ? "Pick one. On a real call you can also say or type your own answer." : "Doch will pass your answer on in German."}</p>
      </section>
    </div>
  );
}

// Ending a real call can't be undone, so the first tap asks. The second makes Doch say a polite
// goodbye to the business, then hang up.
function EndCallButton({ hangUp }: { hangUp: () => Promise<string | null> }) {
  const [step, setStep] = useState<"idle" | "confirm" | "ending">("idle");
  const [error, setError] = useState("");
  useEffect(() => {
    if (step !== "confirm") return;
    const timer = window.setTimeout(() => setStep("idle"), 4000);
    return () => window.clearTimeout(timer);
  }, [step]);
  async function tap() {
    if (step === "idle") {
      setError("");
      setStep("confirm");
      return;
    }
    if (step !== "confirm") return;
    setStep("ending");
    const problem = await hangUp();
    if (problem) {
      setError(problem);
      setStep("idle");
    }
  }
  return (
    <div className="live-exit">
      {error && <p className="action-error">{error}</p>}
      <button className={`text-link ${step === "confirm" ? "confirm" : ""}`} type="button" onClick={tap} disabled={step === "ending"}>
        {step === "confirm" ? "Tap again to hang up" : step === "ending" ? "Doch is saying goodbye…" : "End call"}
      </button>
    </div>
  );
}
