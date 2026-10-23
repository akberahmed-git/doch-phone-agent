"use client";

// Setup step 2: prove the number is yours, so Doch can call from it.
// Twilio calls the number and the user types the code shown here on their phone's keypad.
// Fix 8 (User 1 and User 2, 16 Oct): nothing happens until the user has read why and taps.
// Twilio makes the code and starts the call in one request, so the code shows on that tap
// and the phone rings a few seconds later.

import { useCallback, useEffect, useRef, useState } from "react";
import { PrimaryButton, StatusPill } from "./ui";
import { formatPhone } from "./validation";

type Phase = "idle" | "starting" | "calling" | "verified" | "failed";
type FailReason = "missed" | "not-confirmed" | "timeout";

export function useVerification(mobile: string) {
  const [phase, setPhase] = useState<Phase>("idle");
  const [code, setCode] = useState("");
  const [already, setAlready] = useState(false);
  const [reason, setReason] = useState<FailReason | null>(null);
  const [startError, setStartError] = useState("");
  const [pass, setPass] = useState("");
  // When the phone will ring (ms). Before then the screen counts down so people learn the code first.
  const [ringsAt, setRingsAt] = useState(0);
  // How long that countdown is in total (s), so the ring can empty from full.
  const [ringTotal, setRingTotal] = useState(15);
  // When they can ask for another call (ms), if the server said to wait.
  const [retryAt, setRetryAt] = useState(0);
  const busy = useRef(false);
  const phaseRef = useRef<Phase>("idle");
  useEffect(() => {
    phaseRef.current = phase;
  }, [phase]);

  // Returns true when the step can move on (calling, or already verified).
  const start = useCallback(async () => {
    if (busy.current) return false;
    busy.current = true;
    // If a retry fails to start, stay on the "try again" screen.
    const fallback: Phase = phaseRef.current === "failed" ? "failed" : "idle";
    setStartError("");
    setRetryAt(0);
    setCode("");
    setPass("");
    setPhase("starting");
    try {
      const res = await fetch("/api/verify/start", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ phone: mobile }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        status?: string;
        code?: string;
        already?: boolean;
        ringsInSec?: number;
        retryInSec?: number;
        error?: string;
      };
      if (!res.ok || !data.status) {
        setStartError(data.error ?? "We couldn't start the call. Try again.");
        if (data.retryInSec) setRetryAt(Date.now() + data.retryInSec * 1000);
        setPhase(fallback);
        return false;
      }
      if (data.status === "verified") {
        setAlready(Boolean(data.already));
        setPhase("verified");
        return true;
      }
      setCode(data.code ?? "");
      setRingsAt(Date.now() + (data.ringsInSec ?? 0) * 1000);
      setRingTotal(Math.max(1, data.ringsInSec ?? 15));
      setReason(null);
      setPhase("calling");
      return true;
    } catch {
      setStartError("No connection. Check your internet and try again.");
      setPhase(fallback);
      return false;
    } finally {
      busy.current = false;
    }
  }, [mobile]);

  const reset = useCallback(() => {
    setPhase("idle");
    setCode("");
    setPass("");
    setReason(null);
    setStartError("");
    setRetryAt(0);
  }, []);

  // While Twilio is calling, ask our server every 2 seconds how it went.
  useEffect(() => {
    if (phase !== "calling") return;
    const timer = window.setInterval(async () => {
      try {
        const res = await fetch(`/api/verify/status?phone=${encodeURIComponent(mobile)}&code=${encodeURIComponent(code)}`, { cache: "no-store" });
        const data = (await res.json()) as { status: string; reason?: FailReason; pass?: string };
        if (data.status === "verified") {
          setPass(data.pass ?? "");
          setPhase("verified");
        } else if (data.status === "failed") {
          setReason(data.reason ?? "not-confirmed");
          setPhase("failed");
        }
      } catch {
        // try again on the next tick
      }
    }, 2000);
    return () => window.clearInterval(timer);
  }, [phase, mobile, code]);

  return { phase, code, already, reason, startError, pass, ringsAt, ringTotal, retryAt, start, reset };
}

export type Verification = ReturnType<typeof useVerification>;

const FAIL_COPY: Record<FailReason, { title: string; body: string }> = {
  missed: { title: "You missed the call", body: "No problem. Have your phone ready and we'll call again. Your new code shows here first." },
  "not-confirmed": { title: "That didn't go through", body: "The call ended before the code was confirmed. Try again and type the code while the call is still on." },
  timeout: { title: "We didn't hear back", body: "The call took too long. Try again." },
};

// 1:45 style, for the "try again" countdown.
function clock(seconds: number) {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

// Circumference of the countdown ring (r = 48).
const RING_LENGTH = 2 * Math.PI * 48;

export function VerifyStep({ mobile, verify, changeNumber, next }: { mobile: string; verify: Verification; changeNumber: () => void; next: () => void }) {
  const { phase, code, already, reason } = verify;

  // Move on by itself shortly after it worked.
  const nextRef = useRef(next);
  useEffect(() => {
    nextRef.current = next;
  }, [next]);
  useEffect(() => {
    if (phase !== "verified") return;
    const timer = window.setTimeout(() => nextRef.current(), 1400);
    return () => window.clearTimeout(timer);
  }, [phase]);

  const pretty = code.length === 6 ? `${code.slice(0, 3)} ${code.slice(3)}` : code;

  // One clock for both countdowns: until the phone rings, and until they can try again.
  const [now, setNow] = useState(() => Date.now());
  const ticking = phase === "calling" || verify.retryAt > now;
  useEffect(() => {
    if (!ticking) return;
    const timer = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(timer);
  }, [ticking]);
  const ringsIn = phase === "calling" ? Math.max(0, Math.ceil((verify.ringsAt - now) / 1000)) : 0;
  const countingDown = ringsIn > 0;
  const waitFor = Math.max(0, Math.ceil((verify.retryAt - now) / 1000));

  const title =
    phase === "verified"
      ? "You're verified"
      : phase === "failed" && reason
        ? FAIL_COPY[reason].title
        : phase === "calling"
          ? countingDown
            ? "Here's your code"
            : "Answer the call"
          : "Prove this number is yours";

  const intro =
    phase === "verified"
      ? already
        ? `${formatPhone(mobile)} is already verified. Doch will call from it.`
        : `Doch will call from ${formatPhone(mobile)}.`
      : phase === "failed" && reason
        ? FAIL_COPY[reason].body
        : phase === "calling"
          ? countingDown
            ? `We'll call ${formatPhone(mobile)} and ask you to type this code on your keypad. Remember it or write it down.`
            : `We're calling ${formatPhone(mobile)}. Answer, tap Keypad and type the code below.`
          : "Doch calls businesses from your number, so we check it's yours. Tap below for a 6‑digit code. Then we call you and you type it on your keypad.";

  const showCode = phase === "calling" && code;
  const beforeCall = phase === "idle" || phase === "starting";
  const speakerTip = "Tip: put the call on speaker so you can see the code.";

  return (
    <div className="setup-step">
      <div>
        <p className="eyebrow">Step 2 of 3</p>
        <h1>{title}</h1>
        <p className="intro">{intro}</p>
      </div>

      {beforeCall && <p className="supporting verify-tip">{speakerTip}</p>}

      {showCode && (
        <>
          <div className="verify-code" aria-label={`Your code is ${code.split("").join(" ")}`}>
            {pretty}
          </div>
          {countingDown ? (
            // Twilio books the call together with the code, so this counts down to it. There's no button to start it (23 Oct).
            <div className="verify-ring" role="timer" aria-label={`Your phone rings in ${ringsIn} ${ringsIn === 1 ? "second" : "seconds"}`}>
              <svg viewBox="0 0 112 112" aria-hidden="true">
                <circle cx="56" cy="56" r="48" className="ring-track" />
                <circle cx="56" cy="56" r="48" className="ring-fill" style={{ strokeDashoffset: (RING_LENGTH * (1 - Math.min(1, Math.max(0, verify.ringsAt - now) / (verify.ringTotal * 1000)))).toFixed(1) }} />
              </svg>
              <span aria-hidden="true">
                <strong>{ringsIn}</strong>
                <small>{ringsIn === 1 ? "second" : "seconds"}</small>
              </span>
              <p aria-hidden="true">until your phone rings</p>
            </div>
          ) : (
            <div className="waiting verify-waiting" aria-live="polite">
              <span className="pulse-dot" />
              Waiting for the call to finish
            </div>
          )}
        </>
      )}

      {showCode && (
        <div className="verify-notes">
          <p className="supporting">It&apos;s a short automated call in English.</p>
          <p className="supporting">{speakerTip}</p>
        </div>
      )}

      {phase === "verified" && (
        <div className="verify-done">
          <StatusPill>Verified</StatusPill>
        </div>
      )}

      {verify.startError && phase !== "calling" && phase !== "verified" && (
        <p className="action-error setup-error" role="alert">
          {verify.startError}
          {waitFor > 0 && (
            <>
              <br />
              <strong className="verify-retry">You can try again in {clock(waitFor)}</strong>
            </>
          )}
        </p>
      )}

      {phase === "idle" || phase === "starting" || phase === "failed" ? (
        <PrimaryButton onClick={() => verify.start()} disabled={phase === "starting" || waitFor > 0}>
          {phase === "starting" ? "Getting your code…" : phase === "failed" ? "Call me again" : "Show my code"}
        </PrimaryButton>
      ) : phase === "verified" ? (
        <PrimaryButton onClick={next}>Continue</PrimaryButton>
      ) : null}

      <button className={phase === "calling" ? "text-link verify-bottom-link" : "text-link"} type="button" onClick={changeNumber}>
        Wrong number? Change it
      </button>
    </div>
  );
}
