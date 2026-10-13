"use client";

// "Needs you" sheet: slides up over the live captions when Doch needs the user.
// Up to three tappable answers, plus hold-to-talk (browser speech recognition, English)
// and a typed answer as a fallback. Rough on purpose; the real app gets the designed version.

import { useEffect, useRef, useState } from "react";

export type Question = {
  id: string;
  questionEn: string;
  questionDe: string;
  options: string[];
  expiresAt: string;
};

type Recognition = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};

function getRecognition(): Recognition | null {
  const w = window as unknown as {
    SpeechRecognition?: new () => Recognition;
    webkitSpeechRecognition?: new () => Recognition;
  };
  const Ctor = w.SpeechRecognition ?? w.webkitSpeechRecognition;
  return Ctor ? new Ctor() : null;
}

export default function NeedsYouSheet({ question, onDone }: { question: Question; onDone: () => void }) {
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [listening, setListening] = useState(false);
  const [spoken, setSpoken] = useState("");
  const [typed, setTyped] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const recognition = useRef<Recognition | null>(null);
  const spokenRef = useRef("");

  useEffect(() => {
    const tick = () =>
      setSecondsLeft(Math.max(0, Math.round((new Date(question.expiresAt).getTime() - Date.now()) / 1000)));
    tick();
    const t = setInterval(tick, 500);
    if ("vibrate" in navigator) navigator.vibrate?.(80);
    return () => clearInterval(t);
  }, [question.expiresAt]);

  async function send(answer: string) {
    const text = answer.trim();
    if (!text || sending) return;
    setSending(true);
    setError("");
    const res = await fetch("/api/proof/answer", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ id: question.id, answer: text }),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      setError(data.error ?? "Couldn't send the answer.");
      setSending(false);
      return;
    }
    onDone();
  }

  function startListening() {
    const r = getRecognition();
    if (!r) {
      setError("Voice isn't supported in this browser. Type your answer instead.");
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
      if (e.error !== "aborted") setError(`Voice error: ${e.error}`);
    };
    r.onend = () => setListening(false);
    recognition.current = r;
    r.start();
    setListening(true);
  }

  function stopListening() {
    recognition.current?.stop();
    setListening(false);
    // Give the recogniser a moment to deliver the last words.
    setTimeout(() => {
      if (spokenRef.current) send(spokenRef.current);
    }, 400);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/30 backdrop-blur-sm">
      <div className="w-full max-w-2xl rounded-t-3xl bg-white px-5 pb-8 pt-3 shadow-2xl dark:bg-zinc-900">
        <div className="mx-auto mb-4 h-1.5 w-10 rounded-full bg-zinc-300 dark:bg-zinc-700" />
        <div className="flex items-center justify-between">
          <span className="rounded-full bg-zinc-100 px-2.5 py-1 text-xs font-medium dark:bg-zinc-800">Needs you</span>
          <span className="text-xs text-zinc-500">Waiting for you · {secondsLeft}s</span>
        </div>
        <h2 className="mt-3 text-2xl font-semibold leading-tight">{question.questionEn}</h2>
        {question.questionDe && <p className="mt-1 text-sm text-zinc-500">They said: “{question.questionDe}”</p>}
        <p className="mt-2 text-sm text-zinc-500">Doch is holding the line: “Einen Moment bitte.”</p>

        {question.options.length > 0 && (
          <div className="mt-5 overflow-hidden rounded-xl border border-zinc-200 dark:border-zinc-700">
            {question.options.map((opt, i) => (
              <button
                key={opt}
                disabled={sending}
                onClick={() => send(opt)}
                className={`block w-full px-4 py-4 text-left text-base font-medium hover:bg-zinc-50 disabled:opacity-50 dark:hover:bg-zinc-800 ${
                  i > 0 ? "border-t border-zinc-200 dark:border-zinc-700" : ""
                }`}
              >
                {opt}
              </button>
            ))}
          </div>
        )}

        <div className="mt-6 flex flex-col items-center">
          {spoken && <p className="mb-3 text-center text-base italic">“{spoken}”</p>}
          <button
            disabled={sending}
            onPointerDown={startListening}
            onPointerUp={stopListening}
            onPointerLeave={() => listening && stopListening()}
            className={`flex h-16 w-16 items-center justify-center rounded-full bg-black text-white transition-transform disabled:opacity-50 dark:bg-white dark:text-black ${
              listening ? "scale-110" : ""
            }`}
            aria-label="Hold to answer by voice"
          >
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <rect x="9" y="3" width="6" height="11" rx="3" />
              <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
            </svg>
          </button>
          <span className="mt-2 text-sm text-zinc-500">
            {listening ? "Listening… release to send" : "Hold to answer by voice"}
          </span>
        </div>

        <form
          className="mt-5 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            send(typed);
          }}
        >
          <input
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            placeholder="Or type your answer"
            className="flex-1 rounded-lg border border-zinc-300 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-950"
          />
          <button disabled={sending || !typed.trim()} className="rounded-lg bg-black px-4 py-2 text-white disabled:opacity-40 dark:bg-white dark:text-black">
            Send
          </button>
        </form>

        {error && <p className="mt-3 text-sm text-red-600">{error}</p>}
        <p className="mt-4 text-center text-xs text-zinc-500">Doch will pass your answer on in German.</p>
      </div>
    </div>
  );
}
