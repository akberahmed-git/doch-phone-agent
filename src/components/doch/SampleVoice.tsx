"use client";

// The spoken briefing in the sample call: the visitor really talks to Doch (the "Doch EN Demo"
// agent in ElevenLabs), and what they say becomes their own plan. Nobody is called afterwards.

import { ConversationProvider, useConversation } from "@elevenlabs/react";
import { useEffect, useRef, useState } from "react";
import type { BriefingLine, Wishes } from "@/lib/sample-call";
import { planInWords, PRACTICE } from "@/lib/sample-call";
import { PrimaryButton, Shell } from "./ui";

type Phase = "connecting" | "live" | "writing" | "error";
type Props = {
  name: string;
  current: Wishes | null; // set when they come back to change their plan
  done: boolean;
  onBriefed: (wishes: Wishes) => void;
  otherWay: { label: string; go: () => void }; // offered when talking doesn't work
  close: () => void;
};

const CONNECT_TIMEOUT_MS = 20_000;
const SILENT_START_MS = 10_000;

export function SampleVoice(props: Props) {
  return (
    <ConversationProvider>
      <VoiceScreen {...props} />
    </ConversationProvider>
  );
}

function VoiceScreen({ name, current, done, onBriefed, otherWay, close }: Props) {
  const [phase, setPhase] = useState<Phase>("connecting");
  const [bubbles, setBubbles] = useState<BriefingLine[]>([]);
  const [error, setError] = useState("");
  const conversationId = useRef<string | null>(null);
  const spoke = useRef(false);
  const heard = useRef(false);
  const gone = useRef(false);
  const timers = useRef<number[]>([]);
  const scroller = useRef<HTMLElement>(null);

  const fail = (message: string) => {
    if (gone.current) return;
    setError(message);
    setPhase("error");
  };
  const later = (ms: number, run: () => void) => timers.current.push(window.setTimeout(run, ms));
  const clearTimers = () => {
    timers.current.forEach((t) => window.clearTimeout(t));
    timers.current = [];
  };

  const conversation = useConversation({
    onConnect: ({ conversationId: id }) => {
      if (gone.current) {
        conversation.endSession();
        return;
      }
      clearTimers();
      conversationId.current = id;
      setPhase("live");
      // Doch greets straight away. If it stays silent, something is stuck.
      later(SILENT_START_MS, () => {
        if (!heard.current) conversation.endSession();
      });
    },
    onMessage: ({ message, role }) => {
      // The voice uses tags like "[warmly]"; they're not for reading.
      const text = message
        .replace(/\[[a-z][a-z ]{1,24}\]\s*/gi, "")
        .replace(/\s*\u2014\s*/g, ", ")
        .trim();
      if (!text || gone.current) return;
      if (role === "user") spoke.current = true;
      else heard.current = true;
      setBubbles((list) => [...list, { role: role === "user" ? "you" : "doch", text }]);
    },
    onDisconnect: (details) => {
      clearTimers();
      if (gone.current) return;
      if (!heard.current) return fail("Doch can't talk right now. Try again in a minute.");
      if (!spoke.current) return fail("Doch didn't hear anything. Check your microphone and try again.");
      if (details.reason === "error") return fail("The connection dropped. Try again.");
      if (conversationId.current) void collect(conversationId.current);
    },
    onError: (message) => console.error("[demo briefing]", message),
  });

  async function start() {
    clearTimers();
    gone.current = false;
    setError("");
    setBubbles([]);
    spoke.current = false;
    heard.current = false;
    conversationId.current = null;
    setPhase("connecting");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      // Only asking for permission here: ElevenLabs opens its own.
      stream.getTracks().forEach((t) => t.stop());
    } catch {
      return fail("Doch needs your microphone. Allow it in your browser and try again.");
    }
    if (gone.current) return;
    try {
      const res = await fetch("/api/demo/session", { method: "POST" });
      const data = (await res.json().catch(() => ({}))) as { signedUrl?: string; today?: string };
      if (!res.ok || !data.signedUrl) throw new Error("no link");
      if (gone.current) return;
      later(CONNECT_TIMEOUT_MS, () => {
        if (conversationId.current) return;
        conversation.endSession();
        fail("Doch couldn't connect. Try again.");
      });
      conversation.startSession({
        signedUrl: data.signedUrl,
        connectionType: "websocket",
        dynamicVariables: {
          user_first_name: name,
          today: data.today ?? new Date().toDateString(),
          opening: current ? "Sure, what would you like to change?" : `Hi ${name}, I'm Doch. I'll call ${PRACTICE} to book your check-up. When are you free?`,
          current_plan: current ? planInWords(current) : "none",
        },
      });
    } catch {
      clearTimers();
      fail("Doch can't talk right now. Try again in a minute.");
    }
  }

  // ElevenLabs needs a moment to save the conversation, so ask a few times.
  async function collect(id: string) {
    setPhase("writing");
    for (let attempt = 0; attempt < 12; attempt++) {
      await new Promise((r) => setTimeout(r, attempt === 0 ? 1200 : 1800));
      if (gone.current) return;
      try {
        const res = await fetch("/api/demo/plan", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ id, current }),
        });
        const data = (await res.json().catch(() => ({}))) as { status?: string; wishes?: Wishes };
        if (gone.current) return;
        if (data.status === "done" && data.wishes) return onBriefed(data.wishes);
        if (data.status === "unclear") return fail("Doch didn't catch a day or time. Try again, for example “Tuesday morning”.");
        if (data.status === "failed") break;
      } catch {
        // keep trying
      }
    }
    fail("Doch couldn't write up the plan. Try again.");
  }

  // Starts once, straight from the tap on "Talk to Doch". Leaving the screen hangs up.
  const startRef = useRef(start);
  const endRef = useRef(() => conversation.endSession());
  useEffect(() => {
    endRef.current = () => conversation.endSession();
  });
  useEffect(() => {
    const timer = window.setTimeout(() => void startRef.current(), 0);
    return () => {
      window.clearTimeout(timer);
      gone.current = true;
      clearTimers();
      endRef.current();
    };
  }, []);

  // Scrolls only this list, never the page the app is embedded in.
  useEffect(() => {
    if (bubbles.length === 0) return;
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: "smooth" });
  }, [bubbles.length, phase]);

  const speaking = conversation.isSpeaking;
  const label =
    phase === "connecting" ? "Connecting…" : phase === "error" ? "Not connected" : phase === "writing" ? "Writing up the plan…" : speaking || bubbles.length === 0 ? "Doch is speaking" : "Your turn, Doch is listening";

  return (
    <Shell>
      <main className="screen-scroll brief-scroll sample-briefing" ref={scroller}>
        <p className="calling-line">
          <span>
            Calling <strong>{PRACTICE}</strong>
          </span>
          <button className="text-link" type="button" onClick={close}>
            Close
          </button>
        </p>
        <section className="voice-section">
          <h2 className="voice-title">{current ? "Tell Doch what to change" : "Tell Doch when you're free"}</h2>
          <div className={`voice-orb ${phase === "error" ? "idle" : phase === "live" ? (speaking ? "orb-mode-2" : "orb-mode-0") : "orb-mode-1"}`} aria-hidden="true">
            <span />
            <span />
            <span />
          </div>
          <p className="listening-label" aria-live="polite">
            {label}
          </p>
          <div className="brief-chat" aria-live="polite">
            {bubbles.map((b, index) => (
              <div className={`brief-message ${b.role === "you" ? "you" : ""}`} key={index}>
                <small>{b.role === "you" ? "You" : "Doch"}</small>
                <p>{b.role === "you" ? `“${b.text}”` : b.text}</p>
              </div>
            ))}
            {phase === "writing" && (
              <div className="brief-writing" role="status">
                <span className="brief-spinner" aria-hidden="true" />
                <span>
                  <strong>Writing up your plan</strong>
                  <small>This takes a few seconds. You&apos;ll check it before Doch calls.</small>
                </span>
              </div>
            )}
          </div>
          {phase === "error" && (
            <div className="sample-voice-error">
              <p className="action-error" role="alert">
                {error}
              </p>
              <PrimaryButton onClick={() => void start()}>Try again</PrimaryButton>
              <button className="text-link" type="button" onClick={otherWay.go}>
                {otherWay.label}
              </button>
            </div>
          )}
        </section>
      </main>
      {phase === "live" && !done && (
        <div className="brief-exit sample-skip">
          <button className="text-link" type="button" onClick={() => conversation.endSession()}>
            End briefing
          </button>
        </div>
      )}
    </Shell>
  );
}
