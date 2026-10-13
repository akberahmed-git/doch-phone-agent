"use client";

// Is ElevenLabs, the voice service Doch runs on, having problems? Only used to explain an error
// after something has already failed, never as a warning up front.

import { useEffect, useState } from "react";

type Status = { degraded: boolean; incident: string | null };

export const PROVIDER_DOWN_NOTE = "ElevenLabs, the voice service Doch runs on, is having problems right now, so this isn't you.";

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
        // Can't tell: say nothing extra.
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
