"use client";

// The briefing in the sample call: the New call screen, with both sides scripted.
// No microphone and no ElevenLabs. It ends by itself and becomes the plan, as in the real app.

import { useEffect, useRef, useState } from "react";
import type { BriefingLine } from "@/lib/sample-call";
import { Shell } from "./ui";

const START_MS = 900;
const WRITING_MS = 1800;
// Long enough to read a line before the next one comes.
const readingMs = (text: string) => 900 + text.length * 26;

export function SampleBriefing({
  business,
  lines,
  done,
  onDone,
  close,
}: {
  business: string;
  lines: BriefingLine[];
  done: boolean; // already played: the plan sheet is open on top
  onDone: () => void;
  close: () => void;
}) {
  const [played, setPlayed] = useState(0);
  const count = done ? lines.length : played;
  const writing = !done && count === lines.length;
  const scroller = useRef<HTMLElement>(null);

  // One timer per step. Skipping (done) or leaving the screen clears it.
  useEffect(() => {
    if (done) return;
    const delay = count === 0 ? START_MS : writing ? readingMs(lines[count - 1].text) + WRITING_MS : readingMs(lines[count - 1].text);
    const timer = window.setTimeout(() => (writing ? onDone() : setPlayed(count + 1)), delay);
    return () => window.clearTimeout(timer);
    // onDone changes on every render of the parent; the timing only depends on the step.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [count, done, writing, lines]);

  // Scrolls only this list, never the page the app is embedded in.
  useEffect(() => {
    if (count === 0) return;
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: "smooth" });
  }, [count]);

  const last = count > 0 ? lines[count - 1] : null;
  const speaking = last?.role === "doch" && !writing;
  const label = done || writing ? "Writing up the plan…" : !last ? "Connecting…" : speaking ? "Doch is speaking" : "Listening…";

  return (
    <Shell>
      <main className="screen-scroll brief-scroll sample-briefing" ref={scroller}>
        <p className="calling-line">
          <span>
            Calling <strong>{business}</strong>
          </span>
          <button className="text-link" type="button" onClick={close}>
            Close
          </button>
        </p>
        <section className="voice-section">
          <h2 className="voice-title">Tell Doch what it&apos;s about</h2>
          <div className={`voice-orb ${speaking ? "orb-mode-2" : last && !writing ? "orb-mode-0" : "orb-mode-1"}`} aria-hidden="true">
            <span />
            <span />
            <span />
          </div>
          <p className="listening-label">{label}</p>
          <div className="brief-chat" aria-live="polite">
            {lines.slice(0, count).map((line, index) => (
              <div className={`brief-message ${line.role === "you" ? "you" : ""}`} key={index}>
                <small>{line.role === "you" ? "You" : "Doch"}</small>
                <p>{line.role === "you" ? `“${line.text}”` : line.text}</p>
              </div>
            ))}
            {writing && (
              <div className="brief-writing" role="status">
                <span className="brief-spinner" aria-hidden="true" />
                <span>
                  <strong>Writing up your plan</strong>
                  <small>This takes a few seconds. You&apos;ll check it before Doch calls.</small>
                </span>
              </div>
            )}
          </div>
        </section>
      </main>
      <div className="brief-exit sample-skip">
        <button className="text-link" type="button" onClick={onDone}>
          Skip to the plan
        </button>
      </div>
    </Shell>
  );
}
