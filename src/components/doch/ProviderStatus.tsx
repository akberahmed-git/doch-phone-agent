"use client";

// A calm note when ElevenLabs, the voice service Doch runs on, is having problems.
// Shown on the briefing and before a call, so a slow start doesn't look like the user's fault.

import { useEffect, useState } from "react";

type Status = { degraded: boolean; incident: string | null };

export function useProviderStatus(): Status {
  const [status, setStatus] = useState<Status>({ degraded: false, incident: null });
  useEffect(() => {
    let alive = true;
    const check = async () => {
      try {
        const res = await fetch("/api/provider-status", { cache: "no-store" });
        const data = (await res.json()) as Status;
        if (alive) setStatus({ degraded: Boolean(data.degraded), incident: data.incident ?? null });
      } catch {
        // Can't tell: show nothing.
      }
    };
    void check();
    const timer = window.setInterval(check, 60_000);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, []);
  return status;
}

export function ProviderNotice({ status }: { status: Status }) {
  if (!status.degraded) return null;
  return (
    <div className="provider-notice" role="status">
      <strong>ElevenLabs is having problems right now</strong>
      <span>
        Doch runs on their voice service, so it may be slow to start or the call may drop. This isn&apos;t you or your phone.{" "}
        <a href="https://status.elevenlabs.io" target="_blank" rel="noreferrer">
          Check their status
        </a>
      </span>
    </div>
  );
}
