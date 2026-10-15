"use client";

// Setup step 2: prove the number is yours, so Doch can call from it.
// Twilio calls the number and the user types the code shown here on their phone's keypad.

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
    setCode("");
    setPass("");
    setPhase("starting");
    try {
      const res = await fetch("/api/verify/start", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ phone: mobile }),
      });
      const data = (await res.json().catch(() => ({}))) as { status?: string; code?: string; already?: boolean; ringsInSec?: number; error?: string };
      if (!res.ok || !data.status) {
        setStartError(data.error ?? "We couldn't start the call. Try again.");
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
        }
        else if (data.status === "failed") {
          setReason(data.reason ?? "not-confirmed");
          setPhase("failed");
        }
      } catch {
        // try again on the next tick
      }
    }, 2000);
    return () => window.clearInterval(timer);
  }, [phase, mobile, code]);

  return { phase, code, already, reason, startError, pass, ringsAt, start, reset };
}

export type Verification = ReturnType<typeof useVerification>;

const FAIL_COPY: Record<FailReason, { title: string; body: string }> = {
  missed: { title: "You missed the call", body: "No problem. Have your phone ready and we'll call again." },
  "not-confirmed": { title: "That didn't go through", body: "The call ended before the code was confirmed. Try again and type the code while the call is still on." },
  timeout: { title: "We didn't hear back", body: "The call took too long. Try again." },
};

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

  // Seconds until the phone rings, ticking down once a second.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (phase !== "calling") return;
    const timer = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(timer);
  }, [phase]);
  const secondsLeft = phase === "calling" ? Math.max(0, Math.ceil((verify.ringsAt - now) / 1000)) : 0;
  const countingDown = secondsLeft > 0;

  return (
    <div className="setup-step">
      <div>
        <p className="eyebrow">STEP 2 OF 3</p>
        <h1>{phase === "verified" ? "You're verified" : phase === "failed" && reason ? FAIL_COPY[reason].title : countingDown ? "Get ready" : "Answer the call"}</h1>
        <p className="intro">
          {phase === "verified"
            ? already
              ? `${formatPhone(mobile)} is already verified. Doch will call from it.`
              : `Doch will call from ${formatPhone(mobile)}.`
            : phase === "failed" && reason
              ? FAIL_COPY[reason].body
              : countingDown
                ? `We'll call you in ${secondsLeft} ${secondsLeft === 1 ? "second" : "seconds"}. Remember this code, you'll type it on your keypad.`
                : `We're calling ${formatPhone(mobile)}. Answer, tap Keypad and type the code below.`}
        </p>
      </div>

      {(phase === "calling" || phase === "starting") && (
        <>
          <div className="verify-code" aria-label={`Your code is ${code.split("").join(" ")}`}>
            {pretty}
          </div>
          <div className="waiting verify-waiting" aria-live="polite">
            <span className="pulse-dot" />
            {countingDown ? `Calling in ${secondsLeft} s` : "Waiting for the call to finish"}
          </div>
          <p className="supporting verify-note">The call is a short automated message in English. It only checks the number is yours.</p>
        </>
      )}

      {phase === "verified" && (
        <div className="verify-done">
          <StatusPill>Verified</StatusPill>
        </div>
      )}

      {phase === "failed" && (
        <div className="verify-actions">
          {verify.startError && (
            <p className="action-error" role="alert">
              {verify.startError}
            </p>
          )}
        </div>
      )}

      <button className="text-link" type="button" onClick={changeNumber}>
        Wrong number? Change it
      </button>

      {phase === "failed" ? (
        <PrimaryButton onClick={() => verify.start()}>{verify.phase === "starting" ? "Calling…" : "Call me again"}</PrimaryButton>
      ) : phase === "verified" ? (
        <PrimaryButton onClick={next}>Continue</PrimaryButton>
      ) : (
        <p className="supporting verify-footer">This screen moves on by itself once it worked.</p>
      )}
    </div>
  );
}
