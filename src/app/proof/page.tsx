"use client";

// Proof 1 test page: start a call and watch German lines with English captions.
// Rough on purpose. Not part of the real app.

import { useEffect, useRef, useState } from "react";
import NeedsYouSheet, { type Question } from "./NeedsYouSheet";

type Line = {
  id: string;
  speaker: "business" | "doch";
  german: string;
  english?: string;
  final: boolean;
};

type Event =
  | ({ type: "line"; at: string } & Line)
  | { type: "status"; status: string; at: string }
  | { type: "error"; message: string; at: string }
  | ({ type: "question"; at: string } & Question)
  | { type: "answered"; id: string; answer: string | null; at: string };

export default function ProofPage() {
  const [to, setTo] = useState("+49");
  const [userName, setUserName] = useState("Akber Ahmed");
  const [businessName, setBusinessName] = useState("der Hausverwaltung Muster");
  const [relationship, setRelationship] = useState("Mieter in der Prinz-Eugen-Straße 10");
  const [clearedDetails, setClearedDetails] = useState("Name");
  const [availableTimes, setAvailableTimes] = useState("Montag bis Freitag, 9 bis 17 Uhr");
  const [proxyReason, setProxyReason] = useState("");
  const [callGoal, setCallGoal] = useState(
    "Einen Termin für eine Wasserhahn-Reparatur vereinbaren.",
  );
  const [lines, setLines] = useState<Line[]>([]);
  const [log, setLog] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [question, setQuestion] = useState<Question | null>(null);
  const bottom = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const source = new EventSource("/api/proof/stream");
    source.onmessage = (msg) => {
      const event = JSON.parse(msg.data) as Event;
      if (event.type === "line") {
        setLines((prev) => {
          const partialId = event.id.replace(/-[^-]+$/, "-partial");
          const next = event.final ? prev.filter((l) => l.id !== partialId) : [...prev];
          const i = next.findIndex((l) => l.id === event.id);
          const line: Line = {
            id: event.id,
            speaker: event.speaker,
            german: event.german,
            english: event.english ?? next[i]?.english,
            final: event.final,
          };
          if (i >= 0) next[i] = line;
          else next.push(line);
          return next;
        });
      } else if (event.type === "question") {
        // Only show questions that are still open (the stream replays history on reconnect).
        if (new Date(event.expiresAt).getTime() > Date.now()) {
          setQuestion({ id: event.id, questionEn: event.questionEn, questionDe: event.questionDe, options: event.options, expiresAt: event.expiresAt });
        }
      } else if (event.type === "answered") {
        setQuestion((q) => (q && q.id === event.id ? null : q));
      } else {
        const text = event.type === "error" ? `⚠ ${event.message}` : event.status;
        const time = new Date(event.at).toLocaleTimeString("de-DE");
        setLog((prev) => [...prev, `${time}  ${text}`]);
      }
    };
    return () => source.close();
  }, []);

  useEffect(() => {
    bottom.current?.scrollIntoView({ behavior: "smooth" });
  }, [lines]);

  async function startCall() {
    setBusy(true);
    setLines([]);
    setLog([]);
    try {
      const res = await fetch("/api/proof/call", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ to, userName, businessName, relationship, callGoal, clearedDetails, availableTimes, proxyReason }),
      });
      const data = await res.json();
      if (!res.ok) setLog((prev) => [...prev, `⚠ ${data.error}`]);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto w-full max-w-2xl px-4 py-8 font-sans">
      <h1 className="text-2xl font-semibold">Proof: live captions and Needs you</h1>
      <p className="mt-1 text-sm text-zinc-500">
        Test page. Starts a real call from your verified number, with Doch DE talking.
      </p>

      <section className="mt-6 grid gap-3">
        <label className="grid gap-1 text-sm">
          Number to call
          <input
            className="rounded border border-zinc-300 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900"
            value={to}
            onChange={(e) => setTo(e.target.value)}
            inputMode="tel"
          />
        </label>
        <label className="grid gap-1 text-sm">
          Business, as Doch says it (&quot;Bin ich hier richtig bei …?&quot;)
          <input
            className="rounded border border-zinc-300 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900"
            value={businessName}
            onChange={(e) => setBusinessName(e.target.value)}
          />
        </label>
        <label className="grid gap-1 text-sm">
          Calling on behalf of
          <input
            className="rounded border border-zinc-300 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900"
            value={userName}
            onChange={(e) => setUserName(e.target.value)}
          />
        </label>
        <label className="grid gap-1 text-sm">
          Connection to the business (empty if first contact)
          <input
            className="rounded border border-zinc-300 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900"
            value={relationship}
            onChange={(e) => setRelationship(e.target.value)}
            placeholder="e.g. Patientin bei Ihnen"
          />
        </label>
        <label className="grid gap-1 text-sm">
          Call goal (German)
          <input
            className="rounded border border-zinc-300 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900"
            value={callGoal}
            onChange={(e) => setCallGoal(e.target.value)}
          />
        </label>
        <label className="grid gap-1 text-sm">
          Facts Doch may share (German)
          <input
            className="rounded border border-zinc-300 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900"
            value={clearedDetails}
            onChange={(e) => setClearedDetails(e.target.value)}
            placeholder="e.g. Name, Adresse: …, Handynummer, E-Mail: …"
          />
        </label>
        <label className="grid gap-1 text-sm">
          Times you accept (German)
          <input
            className="rounded border border-zinc-300 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900"
            value={availableTimes}
            onChange={(e) => setAvailableTimes(e.target.value)}
            placeholder="e.g. werktags 8 bis 12 Uhr, diese oder nächste Woche"
          />
        </label>
        <label className="grid gap-1 text-sm">
          Why you are not calling yourself (optional, German)
          <input
            className="rounded border border-zinc-300 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900"
            value={proxyReason}
            onChange={(e) => setProxyReason(e.target.value)}
            placeholder="leave empty if no reason"
          />
        </label>
        <button
          className="mt-1 rounded bg-black px-4 py-2 font-medium text-white disabled:opacity-50 dark:bg-white dark:text-black"
          onClick={startCall}
          disabled={busy}
        >
          {busy ? "Starting…" : "Call"}
        </button>
      </section>

      <section className="mt-8">
        <h2 className="text-sm font-medium uppercase tracking-wide text-zinc-500">Call</h2>
        <div className="mt-2 grid gap-3">
          {lines.length === 0 && (
            <p className="text-sm text-zinc-500">Lines appear here once someone speaks.</p>
          )}
          {lines.map((line) => (
            <div
              key={line.id}
              className={`rounded-lg px-3 py-2 ${
                line.speaker === "doch"
                  ? "ml-8 bg-zinc-100 dark:bg-zinc-800"
                  : "mr-8 border border-zinc-200 dark:border-zinc-700"
              } ${line.final ? "" : "opacity-60"}`}
            >
              <div className="text-xs text-zinc-500">
                {line.speaker === "doch" ? "Doch" : "Business"}
              </div>
              <div className="text-base">{line.english ?? (line.final ? "…" : "")}</div>
              <div className="text-sm text-zinc-500">{line.german}</div>
            </div>
          ))}
          <div ref={bottom} />
        </div>
      </section>

      {question && <NeedsYouSheet key={question.id} question={question} onDone={() => setQuestion(null)} />}

      <section className="mt-8">
        <h2 className="text-sm font-medium uppercase tracking-wide text-zinc-500">Log</h2>
        <pre className="mt-2 whitespace-pre-wrap text-xs text-zinc-500">{log.join("\n")}</pre>
      </section>
    </main>
  );
}
