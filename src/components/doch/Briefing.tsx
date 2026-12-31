"use client";

// The New call screen, in two steps: first pick who to call, then brief Doch EN by voice,
// in English. When the briefing ends, what Doch EN collected becomes the plan.
// Coming from a contact's Call button (or Call again), the contact is already picked,
// so it opens straight on the second step.

import { PROVIDER_DOWN_NOTE, useProviderStatus } from "./ProviderStatus";
import { ConversationProvider, useConversation } from "@elevenlabs/react";
import { useEffect, useRef, useState } from "react";
import type { BriefingResult } from "@/lib/briefing";
import { berlinToday, briefingCalendar } from "@/lib/dates";
import { isHoliday } from "@/lib/sample-call";
import type { Allowance } from "@/lib/limits";
import { CallNotice } from "./Allowance";
import type { ContactInfo } from "./screens";
import { PageTitle, PrimaryButton, Shell, type MainScreen } from "./ui";

type Phase = "idle" | "connecting" | "live" | "writing" | "error";
type Bubble = { role: "doch" | "you"; text: string };
export type TypedDetail = { label: string; value: string };
type FieldRequest = { label: string; kind: "number" | "text"; resolve: (result: string) => void };

const LINK_MAX_AGE_MS = 5 * 60_000; // ElevenLabs links and tokens are short-lived
const LINK_TIMEOUT_MS = 45_000;
const QUICK_FALLBACK_MS = 3_000; // after this, connect straight to the agent
const SILENT_START_MS = 10_000; // Doch EN should have greeted you by now
const CONNECT_TIMEOUT_MS = 30_000;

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
  allowance: Allowance | null;
  onBriefed: (fields: BriefingResult, typed: TypedDetail[]) => void;
};

export function Brief(props: Props) {
  return (
    <ConversationProvider>
      <BriefScreen {...props} />
    </ConversationProvider>
  );
}

function BriefScreen({ contacts, selected, select, navigate, openPlan, openAdd, firstName, fullName, connection, allowance, onBriefed }: Props) {
  const [step, setStep] = useState<"who" | "what">(selected ? "what" : "who");
  const [phase, setPhase] = useState<Phase>("idle");
  const [bubbles, setBubbles] = useState<Bubble[]>([]);
  const [error, setError] = useState("");
  const conversationId = useRef<string | null>(null);
  const userEnded = useRef(false);
  const chatEnd = useRef<HTMLDivElement>(null);
  const [field, setField] = useState<FieldRequest | null>(null);
  const [typed, setTyped] = useState<TypedDetail[]>([]);
  const typedRef = useRef<TypedDetail[]>([]);

  // Getting a link from ElevenLabs can take a while, so ask for one as soon as the screen opens.
  // Either a WebSocket link or, when ElevenLabs is slow to make one, a WebRTC token.
  type Link = { signedUrl: string } | { conversationToken: string } | { agentId: string };
  const linkRef = useRef<{ link: Link; at: number } | null>(null);
  const connectTimer = useRef<number | null>(null);
  const [slow, setSlow] = useState(false);
  const messageCount = useRef(0);

  async function fetchLink(): Promise<Link> {
    // The server's link is best (works even once the agent is private), but if it hasn't
    // arrived after a few seconds, connect straight to the agent instead of waiting.
    const viaServer = (async (): Promise<Link> => {
      const res = await fetch("/api/briefing/session", { cache: "no-store", signal: AbortSignal.timeout(LINK_TIMEOUT_MS) });
      const data = (await res.json().catch(() => ({}))) as { signedUrl?: string; conversationToken?: string; agentId?: string; error?: string };
      if (res.ok && data.signedUrl) return { signedUrl: data.signedUrl };
      if (res.ok && data.conversationToken) return { conversationToken: data.conversationToken };
      if (res.ok && data.agentId) return { agentId: data.agentId };
      throw new Error(data.error ?? "Couldn't connect to Doch.");
    })();
    const direct = new Promise<Link>((resolve, reject) => {
      window.setTimeout(async () => {
        try {
          const res = await fetch("/api/briefing/agent", { cache: "no-store" });
          const data = (await res.json().catch(() => ({}))) as { agentId?: string; error?: string };
          if (data.agentId) resolve({ agentId: data.agentId });
          else reject(new Error(data.error ?? "Couldn't connect to Doch."));
        } catch (err) {
          reject(err);
        }
      }, QUICK_FALLBACK_MS);
    });
    try {
      return await Promise.any([viaServer, direct]);
    } catch (err) {
      const first = err instanceof AggregateError ? err.errors[0] : err;
      throw first instanceof Error ? first : new Error("Couldn't connect to Doch.");
    }
  }
  async function prefetch() {
    try {
      linkRef.current = { link: await fetchLink(), at: Date.now() };
    } catch {
      linkRef.current = null; // start() will try again
    }
  }
  useEffect(() => {
    void prefetch();
    // Only when the screen opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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
      if (connectTimer.current) window.clearTimeout(connectTimer.current);
      // Doch EN greets you straight away. If it stays silent, ElevenLabs is stuck.
      window.setTimeout(() => {
        if (messageCount.current > 0 || conversationId.current !== id) return;
        userEnded.current = false;
        conversation.endSession();
      }, SILENT_START_MS);
      setPhase("live");
    },
    onMessage: ({ message, role }) => {
      // Doch EN's voice uses tags like "[warmly]"; they're for the voice, not the chat.
      const text = message
        .replace(/\[[a-z][a-z ]{1,24}\]\s*/gi, "")
        .replace(/\s*\u2014\s*/g, ", ")
        .trim();
      if (!text) return;
      messageCount.current += 1;
      setBubbles((list) => [...list, { role: role === "user" ? "you" : "doch", text }]);
    },
    onDisconnect: (details) => {
      if (details.reason === "error") {
        setError("The connection to Doch dropped. Try again.");
        setPhase("error");
        return;
      }
      // Nothing was said: ElevenLabs connected but never got going (seen during their outage).
      // There's no briefing to write up, so say what happened instead.
      if (messageCount.current === 0) {
        setError(userEnded.current ? "" : "Doch connected but couldn't start talking. Try again in a few minutes.");
        setPhase(userEnded.current ? "idle" : "error");
        return;
      }
      // Doch EN hung up after "Shall I make the call?", or the user tapped End briefing.
      if (conversationId.current) void collect(conversationId.current);
    },
    onError: (message) => {
      console.error("[briefing]", message);
    },
  });

  // After a few seconds of connecting, say it's still working.
  useEffect(() => {
    if (phase !== "connecting") return;
    const timer = window.setTimeout(() => setSlow(true), 6000);
    return () => {
      window.clearTimeout(timer);
      setSlow(false);
    };
  }, [phase]);

  // Follow the newest bubble. Not before anything has happened, or the screen opens
  // scrolled down with the heading cut off under the wordmark.
  useEffect(() => {
    if (phase === "idle" && bubbles.length === 0 && !field && typed.length === 0) return;
    chatEnd.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [bubbles.length, field, typed.length, phase]);

  async function start() {
    if (!selected) {
      setStep("who");
      return;
    }
    setError("");
    setBubbles([]);
    messageCount.current = 0;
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
      // Use the link fetched when the screen opened, if it's still fresh.
      const ready = linkRef.current && Date.now() - linkRef.current.at < LINK_MAX_AGE_MS ? linkRef.current.link : null;
      linkRef.current = null;
      const link = ready ?? (await fetchLink());
      // If ElevenLabs doesn't answer in time, stop waiting and say so.
      connectTimer.current = window.setTimeout(() => {
        if (conversationId.current) return;
        conversation.endSession();
        setError("Doch couldn't connect. Try again in a minute.");
        setPhase("error");
      }, CONNECT_TIMEOUT_MS);
      const transport =
        "signedUrl" in link
          ? { signedUrl: link.signedUrl, connectionType: "websocket" as const }
          : "conversationToken" in link
            ? { conversationToken: link.conversationToken, connectionType: "webrtc" as const }
            : { agentId: link.agentId, connectionType: "webrtc" as const };
      conversation.startSession({
        ...transport,
        dynamicVariables: {
          // Different names, so whichever the Doch EN prompt uses is filled.
          user_first_name: firstName,
          first_name: firstName,
          user_name: fullName,
          business_name: selected,
          relationship: connection || "not saved",
          // So Doch looks dates up instead of working them out.
          calendar: briefingCalendar(berlinToday(), isHoliday),
        },
      });
    } catch (err) {
      setError(err instanceof Error && err.name !== "AbortError" ? err.message : "Doch couldn't connect. Try again in a minute.");
      setPhase("error");
    } finally {
      // Have a fresh link ready for next time.
      void prefetch();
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
        ? slow
          ? "Still connecting…"
          : "Connecting…"
        : phase === "writing"
          ? "Writing up the plan…"
          : phase === "error"
            ? "Tap to try again"
            : speaking
              ? "Doch is speaking"
              : "Listening…";
  const busy = phase === "live" || phase === "connecting" || phase === "writing";
  const provider = useProviderStatus();

  // No point in briefing Doch when it can never make the call.
  const noCallsLeft = allowance?.blocked === "used";

  if (step === "who") {
    return (
      <Shell current="brief" navigate={navigate}>
        <main className="screen-scroll brief-scroll">
          <PageTitle>Who should Doch call?</PageTitle>
          <p className="page-intro">Don&apos;t know who to call? Look them up on Doctolib or Maps first, then add the number.</p>
          <CallNotice allowance={allowance} />
          {/* People called before, then other saved contacts, plus whoever was just added. */}
          {contacts.length > 0 ? (
            <div className="list-section pick-list" role="radiogroup" aria-label="Who to call">
              {contacts.map((contact) => (
                <button
                  className={`pick-row ${selected === contact.name ? "selected" : ""}`}
                  type="button"
                  role="radio"
                  aria-checked={selected === contact.name}
                  onClick={() => select(contact)}
                  key={contact.name}
                >
                  <span>
                    <strong>{contact.name}</strong>
                    <small>{(contact.connection || "First contact").split(" at")[0]}</small>
                  </span>
                  <i className="pick-dot" aria-hidden="true" />
                </button>
              ))}
            </div>
          ) : (
            // Same empty state as Contacts, with the main button to add someone.
            <div className="calls-empty pick-empty">
              <h2>No one yet</h2>
              <p>Add the number of who Doch should call.</p>
              <PrimaryButton onClick={openAdd}>+ New contact</PrimaryButton>
            </div>
          )}
          {/* With contacts listed, Next is the main button, so New contact stays a quieter pill. */}
          {contacts.length > 0 && (
            <button className="pill-button" type="button" onClick={openAdd}>
              + New contact
            </button>
          )}
        </main>
        {contacts.length > 0 && (
          <div className="brief-next">
            <PrimaryButton onClick={() => setStep("what")} disabled={!selected || noCallsLeft}>
              Next
            </PrimaryButton>
          </div>
        )}
      </Shell>
    );
  }

  return (
    <Shell current="brief" navigate={navigate}>
      <main className="screen-scroll brief-scroll">
        <p className="calling-line">
          <span>
            Calling <strong>{selected}</strong>
          </span>
          <button className="text-link" type="button" disabled={busy} onClick={() => setStep("who")}>
            Change
          </button>
        </p>
        {!busy && bubbles.length === 0 && <CallNotice allowance={allowance} />}
        <section className="voice-section">
          <h2 className="voice-title">Tell Doch what it&apos;s about</h2>
          {bubbles.length === 0 && phase !== "live" && phase !== "connecting" && (
            <p className="voice-intro">Talk in English, like you would to a friend. Doch asks what it needs, then writes up the plan for you to check.</p>
          )}
          <button
            className={`voice-orb ${orbClass}`}
            type="button"
            onClick={() => (phase === "idle" || phase === "error" ? start() : undefined)}
            aria-label={phase === "idle" || phase === "error" ? "Start talking to Doch" : label}
            disabled={busy || noCallsLeft}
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
              {provider.degraded && ` ${PROVIDER_DOWN_NOTE}`}
            </p>
          )}
          {phase === "connecting" && slow && <p className="supporting brief-hint">This is taking longer than usual. Hang on a few more seconds.</p>}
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
            {phase === "writing" && (
              <div className="brief-writing" role="status" aria-live="polite">
                <span className="brief-spinner" aria-hidden="true" />
                <span>
                  <strong>Writing up your plan</strong>
                  <small>This takes a few seconds. You&apos;ll check it before Doch calls.</small>
                </span>
              </div>
            )}
            <div ref={chatEnd} />
          </div>
        </section>
      </main>
      {/* Doch EN ends the briefing itself once you say yes. During it, only a quiet way out;
          before it, a way to skip the briefing and fill in the plan yourself. */}
      {phase === "live" || phase === "connecting" ? (
        <div className="brief-exit">
          <button className="text-link" type="button" onClick={reviewPlan}>
            End briefing
          </button>
        </div>
      ) : phase !== "writing" ? (
        <div className="brief-exit">
          <button className="text-link" type="button" onClick={reviewPlan}>
            Skip, fill in the plan myself
          </button>
        </div>
      ) : null}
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
