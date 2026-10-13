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
export type TypedDetail = { label: string; value: string };
type FieldRequest = { label: string; kind: "number" | "text"; resolve: (result: string) => void };

// Doch never shares these by voice, so it never collects them on screen either.
const NEVER_COLLECT = /birth|geburt|insurance|versicher|iban|bank|card|karte|pin|password|passwort/i;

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
  onBriefed: (fields: BriefingResult, typed: TypedDetail[]) => void;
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
  const [field, setField] = useState<FieldRequest | null>(null);
  const [typed, setTyped] = useState<TypedDetail[]>([]);
  const typedRef = useRef<TypedDetail[]>([]);

  const conversation = useConversation({
    clientTools: {
      // Doch EN asks for an order or customer number: show a field instead of having it said out loud.
      show_input_field: (params: Record<string, unknown>) => {
        const label = String(params.label ?? "Number").slice(0, 60);
        if (NEVER_COLLECT.test(label)) {
          return "not_allowed: Doch never collects or shares this. Tell the user it won't be shared and carry on.";
        }
        return new Promise<string>((resolve) => {
          setField({ label, kind: params.kind === "text" ? "text" : "number", resolve });
        });
      },
    },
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
  }, [bubbles.length, field, typed.length]);

  async function start() {
    setError("");
    setBubbles([]);
    setTyped([]);
    typedRef.current = [];
    setField(null);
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
          onBriefed(data.fields, typedRef.current);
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
      field?.resolve("skipped");
      setField(null);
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
            {typed.map((t) => (
              <div className="brief-message you" key={t.label}>
                <small>You typed</small>
                <p>
                  {t.label}: {t.value}
                </p>
              </div>
            ))}
            {field && (
              <TypedField
                request={field}
                onDone={(value) => {
                  if (value) {
                    const next = [...typedRef.current.filter((t) => t.label !== field.label), { label: field.label, value }];
                    typedRef.current = next;
                    setTyped(next);
                    field.resolve("saved: the user typed it and it's in the plan. Don't ask them to say it.");
                  } else {
                    field.resolve("skipped: the user didn't type it. Ask if they want to go without it.");
                  }
                  setField(null);
                }}
              />
            )}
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

// The field Doch EN puts on screen for an order or customer number.
function TypedField({ request, onDone }: { request: FieldRequest; onDone: (value: string | null) => void }) {
  const [value, setValue] = useState("");
  const [error, setError] = useState("");
  const clean = value.trim();
  function save() {
    if (!clean) {
      setError(`Type the ${request.label.toLowerCase()} first, or skip it.`);
      return;
    }
    if (request.kind === "number" && !/^[\d\s/-]{3,30}$/.test(clean)) {
      setError("Use digits only. Check for typos.");
      return;
    }
    onDone(clean);
  }
  return (
    <form
      className="typed-field"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <label htmlFor="typed-field-input">{request.label}</label>
      <input
        id="typed-field-input"
        value={value}
        onChange={(e) => {
          setValue(request.kind === "number" ? e.target.value.replace(/[^\d\s/-]/g, "") : e.target.value);
          if (error) setError("");
        }}
        inputMode={request.kind === "number" ? "numeric" : "text"}
        autoComplete="off"
        autoFocus
        aria-invalid={error ? true : undefined}
        maxLength={40}
      />
      {error ? (
        <small className="field-message" role="alert">
          {error}
        </small>
      ) : (
        <small className="field-hint">Safer than saying it. Doch reads it to them during the call.</small>
      )}
      <div className="typed-field-actions">
        <button type="submit" className="primary-button">
          Save
        </button>
        <button type="button" className="text-link" onClick={() => onDone(null)}>
          Skip
        </button>
      </div>
    </form>
  );
}
