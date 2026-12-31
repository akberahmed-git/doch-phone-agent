"use client";

// Can Doch call right now? Shown before the briefing and on the plan (31 Dec review: people only
// found out about the calling hours after tapping Make the call, and then lost the plan).

import { useEffect, useState } from "react";
import type { Allowance } from "@/lib/limits";
import { nextCallTime } from "@/lib/dates";
import { isHoliday } from "@/lib/sample-call";
import type { Profile } from "./types";

// null: not known yet, or the check failed. Then nothing is shown and the server decides at the call.
export function useAllowance(profile: Profile, refreshOn: string): Allowance | null {
  const [state, setState] = useState<Allowance | null>(null);
  const { mobile, verified, callerPass } = profile;
  useEffect(() => {
    if (!verified || !callerPass) return;
    let alive = true;
    const check = async () => {
      try {
        const res = await fetch("/api/allowance", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ phone: mobile, pass: callerPass }) });
        const data = (await res.json()) as Allowance;
        if (alive) setState(res.ok ? data : null);
      } catch {
        if (alive) setState(null);
      }
    };
    void check();
    // Coming back to an open tab the next morning.
    const onShow = () => document.visibilityState === "visible" && void check();
    document.addEventListener("visibilitychange", onShow);
    return () => {
      alive = false;
      document.removeEventListener("visibilitychange", onShow);
    };
  }, [mobile, verified, callerPass, refreshOn]);
  return state;
}

// When a plan made now can be used, or null if that's now, unknown, or never (test calls used up).
export function callableFrom(a: Allowance | null): string | null {
  if (a?.blocked === "hours") return nextCallTime(isHoliday);
  if (a?.blocked === "daily") return nextCallTime(isHoliday, new Date(), true);
  if (a?.blocked === "off") return "later";
  return null;
}

export function CallNotice({ allowance: a }: { allowance: Allowance | null }) {
  if (!a) return null;
  if (!a.blocked) {
    if (a.callsLeft === null) return null;
    return <p className="calls-left">This is a demo. You have {a.callsLeft === 1 ? "1 test call" : `${a.callsLeft} test calls`} left.</p>;
  }
  const when = callableFrom(a);
  const [title, body] =
    a.blocked === "hours"
      ? [`Doch can call from ${when}`, "It calls Mon to Fri, 8:00 to 18:00, when businesses are open. Tell it what you need now, and your plan waits on Calls."]
      : a.blocked === "daily"
        ? ["Doch has made all its calls for today", `It can call again ${when}. Tell it what you need now, and your plan waits on Calls.`]
        : a.blocked === "used"
          ? ["You've used your test calls", "Thanks for trying Doch! Your reports stay on Calls."]
          : ["Doch is taking a break", "You can still make a plan. It waits on Calls until Doch is back."];
  return (
    <div className="call-notice" role="status">
      <strong>{title}</strong>
      <p>{body}</p>
    </div>
  );
}
