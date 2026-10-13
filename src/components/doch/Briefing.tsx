"use client";

// The New call screen: pick who to call, then brief Doch EN by voice, in English.
// When the briefing ends, what Doch EN collected becomes the plan.

import { ConversationProvider, useConversation } from "@elevenlabs/react";
import { useEffect, useRef, useState } from "react";
import type { BriefingResult } from "@/lib/briefing";
import type { ContactInfo } from "./screens";
import { PageTitle, PrimaryButton, Shell, type MainScreen } from "./ui";

type Phase = "idle" | "connecting" | "live" | "writing" | "error";
type Bubble = { role: "doch" | "you"; text: string };

type Props = {
  contacts: ContactInfo[];
  selected: string;
  select: (contact: ContactInfo) => void;
  navigate: (screen: MainScreen) => void;
  openPlan: () => void;
  openAdd: () => void;
  firstName: string;
  fullName: string;
  connection: string;
  onBriefed: (fields: BriefingResult) => void;
};

export function Brief(props: Props) {
  return (
    <ConversationProvider>
      <BriefScreen {...props} />
    </ConversationProvider>
  );
}

function BriefScreen({ contacts, selected, select, navigate, openPlan, openAdd, firstName, fullName, connection, onBriefed }: Props) {
  const [phase, setPhase] = useState<Phase>("idle");
  const [bubbles, setBubbles] = useState<Bubble[]>([]);
  const [error, setError] = useState("");
  const conversationId = useRef<string | null>(null);
  const userEnded = useRef(false);
  const chatEnd = useRef<HTMLDivElement>(null);

  const conversation = useConversation({
    onConnect: ({ conversationId: id }) => {
      conversationId.current = id;
      setPhase("live");
    },
    onMessage: ({ message, role }) => {
      const text = message.trim();
      if (!text) return;
      setBubbles((list) => [...list, { role: role === "user" ? "you" : "doch", text }]);
    },
    onDisconnect: (details) => {
      if (details.reason === "error") {
        setError("The connection to Doch dropped. Try again.");
        setPhase("error");
        return;
      }
      // Doch EN hung up after "Shall I make the call?", or the user tapped Review the plan.
      if (conversationId.current) void collect(conversationId.current);
    },
    onError: (message) => {
      console.error("[briefing]", message);
    },
  });

  // Follow the newest bubble.
  useEffect(() => {
    chatEnd.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [bubbles.length]);

  async function start() {
    setError("");
    setBubbles([]);
    userEnded.current = false;
    conversationId.current = null;
    setPhase("connecting");
    try {
      await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      setError("Doch needs your microphone. Allow it in the browser's address bar, then try again.");
      setPhase("error");
      return;
    }
    try {
      const res = await fetch("/api/briefing/session", { cache: "no-store" });
      const data = (await res.json().catch(() => ({}))) as { signedUrl?: string; error?: string };
      if (!res.ok || !data.signedUrl) throw new Error(data.error ?? "Couldn't connect to Doch.");
      conversation.startSession({
        signedUrl: data.signedUrl,
        connectionType: "websocket",
        dynamicVariables: {
          // Different names, so whichever the Doch EN prompt uses is filled.
          user_first_name: firstName,
          first_name: firstName,
          user_name: fullName,
          business_name: selected,
          relationship: connection || "not saved",
        },
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't connect to Doch.");
      setPhase("error");
    }
  }

  async function collect(id: string) {
    setPhase("writing");
    // ElevenLabs takes a few seconds to analyse the conversation.
    for (let attempt = 0; attempt < 20; attempt++) {
      await new Promise((r) => setTimeout(r, attempt === 0 ? 1500 : 2000));
      try {
        const res = await fetch(`/api/briefing/result?id=${encodeURIComponent(id)}`, { cache: "no-store" });
        const data = (await res.json().catch(() => ({}))) as { status?: string; fields?: BriefingResult; error?: string };
        if (data.status === "done" && data.fields) {
          setPhase("idle");
          onBriefed(data.fields);
          return;
        }
        if (data.status === "failed" || (!res.ok && res.status !== 502)) break;
      } catch {
        // keep trying
      }
    }
    setError("Doch couldn't write up the plan. Check it and fill in what's missing.");
    setPhase("error");
    openPlan();
  }

  function reviewPlan() {
    if (phase === "live" || phase === "connecting") {
      userEnded.current = true;
      conversation.endSession();
      if (!conversationId.current) setPhase("idle");
      return;
    }
    if (phase === "writing") return;
    openPlan();
  }

  const speaking = conversation.isSpeaking;
  const orbClass = phase === "live" ? (speaking ? "orb-mode-2" : "orb-mode-0") : phase === "connecting" || phase === "writing" ? "orb-mode-1" : "idle";
  const label =
    phase === "idle"
      ? "Tap to start"
      : phase === "connecting"
        ? "Connecting…"
        : phase === "writing"
          ? "Writing up the plan…"
          : phase === "error"
            ? "Tap to try again"
            : speaking
              ? "Doch is speaking"
              : "Listening…";
  const busy = phase === "live" || phase === "connecting" || phase === "writing";

  return (
    <Shell current="brief" navigate={navigate}>
      <main className="screen-scroll brief-scroll">
        <PageTitle>Who should Doch call?</PageTitle>
        <div className="chip-scroll">
          {contacts.map((contact) => (
            <button className={selected === contact.name ? "selected" : ""} type="button" disabled={busy} onClick={() => select(contact)} key={contact.name}>
              {contact.name}
            </button>
          ))}
          <button type="button" disabled={busy} onClick={openAdd}>
            + Number
          </button>
        </div>
        <p className="supporting lookup">Don&apos;t know who to call? Look them up on Doctolib or Maps first, then add the number.</p>
        <section className="voice-section">
          <p className="section-label">TELL DOCH WHAT IT&apos;S ABOUT</p>
          <button
            className={`voice-orb ${orbClass}`}
            type="button"
            onClick={() => (phase === "idle" || phase === "error" ? start() : undefined)}
            aria-label={phase === "idle" || phase === "error" ? "Start talking to Doch" : label}
            disabled={busy}
          >
            <span />
            <span />
            <span />
          </button>
          <p className="listening-label" aria-live="polite">
            {label}
          </p>
          {error && (
            <p className="action-error brief-error" role="alert">
              {error}
            </p>
          )}
          {bubbles.length === 0 && phase !== "live" && (
            <p className="supporting brief-hint">Talk in English, like you would to a friend. Doch asks what it needs, then writes up the plan for you to check.</p>
          )}
          <div className="brief-chat">
            {bubbles.map((b, index) => (
              <div className={`brief-message ${b.role === "you" ? "you" : ""}`} key={index}>
                <small>{b.role === "you" ? "You" : "Doch"}</small>
                <p>{b.role === "you" ? `“${b.text}”` : b.text}</p>
              </div>
            ))}
            <div ref={chatEnd} />
          </div>
        </section>
      </main>
      <div className="bottom-action">
        <PrimaryButton onClick={reviewPlan}>{phase === "live" || phase === "connecting" ? "Done, review the plan" : phase === "writing" ? "Writing up the plan…" : "Review the plan"}</PrimaryButton>
      </div>
    </Shell>
  );
}
