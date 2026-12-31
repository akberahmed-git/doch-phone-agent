"use client";

// The Doch app: one screen at a time inside a phone frame (full screen on a phone).
// Ported from the Figma Make prototype. The live call is real: it uses the same
// server routes as /proof (start call, live captions, Needs you answers).

import { useCallback, useEffect, useRef, useState } from "react";
import "./doch.css";
import { LiveCall, callSeconds } from "./LiveCall";
import type { BriefingResult } from "@/lib/briefing";
import { Brief, type TypedDetail } from "./Briefing";
import {
  AddContactSheet,
  CallReport,
  Calls,
  ContactDetailSheet,
  Contacts,
  EditPlanSheet,
  PlanSheet,
  groupFor,
  ProfileScreen,
  SampleReport,
  Setup,
  sampleContacts,
  type ContactInfo,
} from "./screens";
import { callableFrom, useAllowance } from "./Allowance";
import { SampleCall } from "./SampleCall";
import type { FinishedCall, Plan, Profile, SampleReportKind } from "./types";
import type { MainScreen } from "./ui";
import { useLiveCall } from "./useLiveCall";
import { stripArticle } from "@/lib/germanName";
import { firstNameOf, introName } from "@/lib/intro";

type Screen = "setup" | MainScreen | "live" | "report";

const defaultProfile: Profile = {
  // Empty for every new user. It used to say "Akber Ahmed", and Emma (16 Oct) had to type over it.
  fullName: "",
  email: "",
  mobile: "+49",
  verified: false,
  address: { street: "", part: "", floor: "", postcode: "", city: "Berlin" },
};

// Blank: a new call starts empty, whether the user briefs Doch or fills in the plan themselves.
const defaultPlan: Plan = {
  contactName: "",
  phone: "",
  germanName: "",
  connection: "",
  personal: false,
  goal: "",
  callType: "",
  secrets: "",
  facts: "",
  times: "",
  proxyChoice: "",
  proxyOther: "",
  ifNotPossible: "check",
};

// Every new plan starts from the reason the user chose in setup, never one picked for them.
function proxyDefaults(profile: Profile): Pick<Plan, "proxyChoice" | "proxyOther"> {
  return { proxyChoice: profile.proxyChoice ?? "", proxyOther: profile.proxyChoice === "other" ? (profile.proxyOther ?? "") : "" };
}

function callTypeFrom(value: string | undefined): Plan["callType"] {
  const v = (value ?? "").trim().toLowerCase();
  return v === "appointment" || v === "information" || v === "other" ? v : "";
}

// What Doch EN collected, on top of the contact already picked. Anything it didn't
// collect stays empty, so the plan shows it as missing instead of keeping old values.
function planFromBriefing(plan: Plan, f: BriefingResult, typed: TypedDetail[]): Plan {
  return {
    ...plan,
    goal: f.call_goal ?? "",
    callType: callTypeFrom(f.call_type),
    connection: f.connection ?? plan.connection,
    // Someone the user knows: no office hours, first name only, no "tenant/patient" line (15 Oct lunch call).
    personal: f.contact_kind ? f.contact_kind.toLowerCase().includes("personal") : plan.personal,
    secrets: f.secrets ?? "",
    // Numbers the user typed on screen go straight in, never through the conversation.
    facts: [f.cleared_details, f.extra_facts, ...typed.map((t) => `${t.label}: ${t.value}`)].filter(Boolean).join("; "),
    times: f.available_times ?? "",
    ifNotPossible: f.if_not_possible?.toLowerCase().includes("earliest") ? "earliest" : "check",
    // A reason given in the briefing wins for this call. Otherwise the user's own default from setup stays.
    // (It used to default to "My German isn't strong enough" for everyone, chosen for them.)
    proxyChoice: f.proxy_reason ? "other" : plan.proxyChoice,
    proxyOther: f.proxy_reason ?? plan.proxyOther,
  };
}

// The same errand: same contact, same reason.
function samePlan(a: Plan, b: Plan) {
  return a.contactName === b.contactName && a.goal === b.goal;
}

// Browser storage is a convenience only: the app works the same without it.
function load<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? ({ ...fallback, ...JSON.parse(raw) } as T) : fallback;
  } catch {
    return fallback;
  }
}
function save(key: string, value: unknown) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // private window or storage blocked: fine
  }
}

export default function DochApp() {
  const [ready, setReady] = useState(false);
  const [screen, setScreen] = useState<Screen>("setup");
  const [profile, setProfile] = useState<Profile>(defaultProfile);
  const [plan, setPlan] = useState<Plan>(defaultPlan);
  const [contacts, setContacts] = useState<ContactInfo[]>([]);
  const [showSamples, setShowSamples] = useState(false);
  const [calls, setCalls] = useState<FinishedCall[]>([]);
  const [reportCallId, setReportCallId] = useState<string | null>(null);
  const [sampleKind, setSampleKind] = useState<SampleReportKind | null>(null);
  // The sample call only exists on "?sample", the link the case study embeds. The live app never offers it.
  const [sampleLink, setSampleLink] = useState(false);
  const [sampleOpen, setSampleOpen] = useState(false);
  // 1 when they come from a "make a live call" link: no need to see the welcome first.
  const [setupStart, setSetupStart] = useState<0 | 1>(0);
  const [planOpen, setPlanOpen] = useState(false);
  const [editOpen, setEditOpen] = useState<false | "plain" | "errors">(false);
  const [addOpen, setAddOpen] = useState(false);
  const [detail, setDetail] = useState<ContactInfo | null>(null);
  const [editing, setEditing] = useState<ContactInfo | null>(null);
  // Contacts deleted by the user, so New call doesn't bring them back from call history.
  const [removed, setRemoved] = useState<string[]>([]);
  // Plans made while Doch couldn't call (evening, weekend). They wait on Calls.
  const [waiting, setWaiting] = useState<Plan[]>([]);
  const { state: call, start, markAnswered, clear, hangUp } = useLiveCall();
  const [now, setNow] = useState(() => Date.now());
  const savedCallFor = useRef<number | null>(null);
  const screenRef = useRef<Screen>(screen);
  useEffect(() => {
    screenRef.current = screen;
  }, [screen]);
  const profileRef = useRef<Profile>(profile);
  useEffect(() => {
    profileRef.current = profile;
  }, [profile]);

  // Restore what this browser remembers, after the first render (avoids a hydration mismatch).
  useEffect(() => {
    const setupDone = load<{ done: boolean }>("doch.setup", { done: false }).done;
    /* eslint-disable react-hooks/set-state-in-effect */
    setProfile(load("doch.profile", defaultProfile));
    // v2: plan fields switched from German to English, so older saved plans are dropped.
    setPlan(load("doch.plan.v2", defaultPlan));
    // Only this browser's own contacts. The sample ones show on Contacts only with "Show sample calls" on.
    setContacts(load<{ list: ContactInfo[] }>("doch.contacts", { list: [] })
        .list.filter((c) => !c.sample)
        // Contacts saved before the no-article rule may still say "der …".
        .map((c) => ({ ...c, german: stripArticle(c.german) })));
    setShowSamples(load<{ on: boolean }>("doch.samples", { on: false }).on);
    setRemoved(load<{ list: string[] }>("doch.contacts.removed", { list: [] }).list);
    setWaiting(load<{ list: Plan[] }>("doch.waiting", { list: [] }).list);
    // A summary still "pending" from a closed tab will never arrive: offer Try again instead.
    setCalls(load<{ list: FinishedCall[] }>("doch.calls", { list: [] }).list.map((c) => (c.summaryState === "pending" ? { ...c, summaryState: "failed" } : c)));
    // Links from the case study. "?sample" always opens on the welcome, also for people who are set up
    // (it's what the embed shows). "?call" goes straight to a real call: number first, or New call if that's done.
    const link = new URLSearchParams(window.location.search);
    setSampleLink(link.has("sample"));
    if (link.has("call")) setSetupStart(1);
    setScreen(link.has("sample") || !setupDone ? "setup" : link.has("call") ? "brief" : "calls");
    setReady(true);
    /* eslint-enable react-hooks/set-state-in-effect */
  }, []);

  // Remember this browser's calls (the latest 30), so reports and upcoming appointments survive a reload.
  useEffect(() => {
    if (ready) save("doch.calls", { list: calls.slice(0, 30) });
  }, [calls, ready]);

  useEffect(() => {
    if (ready) save("doch.waiting", { list: waiting });
  }, [waiting, ready]);

  // A plan stops waiting once its call really starts. If the call is refused, the plan is kept.
  useEffect(() => {
    const used = call.plan;
    if (!used) return;
    const refused = call.phase === "ended" && call.endReason === "error" && !call.callId;
    if (!refused && !call.callId) return;
    /* eslint-disable-next-line react-hooks/set-state-in-effect */
    setWaiting((list) => (refused ? [used, ...list.filter((p) => !samePlan(p, used))] : list.filter((p) => !samePlan(p, used))));
  }, [call.plan, call.phase, call.endReason, call.callId]);

  const callAllowance = useAllowance(profile, `${screen}-${planOpen}`);
  const from = callableFrom(callAllowance);

  const callRunning = call.phase !== "idle" && call.phase !== "ended";

  // Tick for the live banner timer on the Calls screen.
  useEffect(() => {
    if (!callRunning) return;
    const timer = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(timer);
  }, [callRunning]);

  // Doch needs the user: bring the live call to the front, wherever they are.
  useEffect(() => {
    if (!call.activeQuestionId) return;
    /* eslint-disable-next-line react-hooks/set-state-in-effect */
    setScreen("live");
    setPlanOpen(false);
    setEditOpen(false);
    setAddOpen(false);
    setDetail(null);
  }, [call.activeQuestionId]);

  // When the call ends, keep it in the Calls list and open its report after 2 seconds.
  useEffect(() => {
    if (call.phase !== "ended" || !call.plan || !call.startedAt || call.endReason === "error") return;
    const id = String(call.startedAt);
    const record: FinishedCall = {
      id,
      plan: call.plan,
      ...(call.callId ? { callId: call.callId } : {}),
      endReason: call.endReason ?? "completed",
      durationSec: call.durationSec ?? 0,
      error: call.error,
      timeline: call.timeline,
      finishedAt: Date.now(),
    };
    // Late translations keep updating the saved call.
    /* eslint-disable-next-line react-hooks/set-state-in-effect */
    setCalls((list) => {
      const existing = list.find((c) => c.id === id);
      // Keep the summary fields already on the saved call. If they asked not to be recorded,
      // late captions never come back into it.
      const timeline = existing?.noRecording ? record.timeline.filter((i) => i.kind !== "line") : record.timeline;
      return existing ? list.map((c) => (c.id === id ? { ...existing, ...record, timeline, finishedAt: existing.finishedAt } : c)) : [record, ...list];
    });
  }, [call]);

  // Separate from the effect above, so late captions don't cancel the timer.
  const endedCallId = call.phase === "ended" && call.endReason !== "error" && call.startedAt ? String(call.startedAt) : null;
  useEffect(() => {
    if (!endedCallId || savedCallFor.current === Number(endedCallId)) return;
    savedCallFor.current = Number(endedCallId);
    const timer = window.setTimeout(() => {
      // Only jump to the report if they're still watching the call.
      if (screenRef.current !== "live") return;
      setReportCallId(endedCallId);
      setScreen("report");
    }, 2000);
    return () => window.clearTimeout(timer);
  }, [endedCallId]);

  // Write the summary a few seconds after a real conversation ends, once the last
  // sentences and translations are in.
  const callsRef = useRef(calls);
  useEffect(() => {
    callsRef.current = calls;
  }, [calls]);
  const summarise = useCallback(
    async (id: string) => {
      const setSummary = (patch: Partial<FinishedCall>) => setCalls((list) => list.map((c) => (c.id === id ? { ...c, ...patch } : c)));
      const saved = callsRef.current.find((c) => c.id === id);
      const lines = saved?.timeline.filter((i) => i.kind === "line" && i.final) ?? [];
      // No captions is fine: the server reads ElevenLabs' transcript first.
      if (!saved) {
        setSummary({ summaryState: "failed" });
        return;
      }
      setSummary({ summaryState: "pending" });
      try {
        const res = await fetch("/api/summary", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            userName: profile.fullName,
            business: saved.plan.contactName,
            goal: saved.plan.goal,
            callType: saved.plan.callType ?? "",
            allowedFacts: saved.plan.facts,
            times: saved.plan.times,
            fallback: saved.plan.ifNotPossible ?? "",
            secrets: saved.plan.secrets ?? "",
            today: new Date().toDateString(),
            // Lets the server find this call's transcript in ElevenLabs.
            startedAt: Number(saved.id),
            callId: saved.callId,
            lines: lines.map((l) => (l.kind === "line" ? { speaker: l.speaker, german: l.german, english: l.english } : null)).filter(Boolean),
            answers: saved.timeline
              .filter((i) => i.kind === "question")
              .map((q) => (q.kind === "question" ? { question: q.questionEn, answer: q.state === "answered" ? (q.answer ?? null) : null } : null))
              .filter(Boolean),
          }),
        });
        const data = (await res.json().catch(() => ({}))) as {
          summary?: FinishedCall["summary"];
          transcript?: FinishedCall["record"];
          recordingDeclined?: boolean;
        };
        if (!res.ok || !data.summary) throw new Error("no summary");
        if (data.recordingDeclined) {
          // They asked not to be recorded: keep the summary and your own answers, drop every caption line.
          setSummary({
            summaryState: "done",
            summary: data.summary,
            record: undefined,
            noRecording: true,
            timeline: saved.timeline.filter((i) => i.kind !== "line"),
          });
          return;
        }
        setSummary({ summaryState: "done", summary: data.summary, ...(data.transcript?.length ? { record: data.transcript } : {}) });
      } catch {
        setSummary({ summaryState: "failed" });
      }
    },
    [profile.fullName],
  );
  const summarisedFor = useRef<string | null>(null);
  const talkedCallId = call.phase === "ended" && call.endReason === "completed" && call.startedAt ? String(call.startedAt) : null;
  useEffect(() => {
    if (!talkedCallId || summarisedFor.current === talkedCallId) return;
    summarisedFor.current = talkedCallId;
    setCalls((list) => list.map((c) => (c.id === talkedCallId ? { ...c, summaryState: "pending" } : c)));
    const timer = window.setTimeout(() => void summarise(talkedCallId), 6000);
    return () => window.clearTimeout(timer);
  }, [talkedCallId, summarise]);

  // A new call starts blank, so nothing from an earlier call (contact, goal, times) carries over.
  // (Opening a contact and tapping Call, or Call again on a report, keeps that contact.)
  const navigate = useCallback((next: MainScreen) => {
    if (next === "brief" && screenRef.current !== "brief") {
      setPlan(() => {
        const fresh = { ...defaultPlan, ...proxyDefaults(profileRef.current) };
        save("doch.plan.v2", fresh);
        return fresh;
      });
    }
    setScreen(next);
  }, []);

  function unremove(name: string) {
    if (!removed.includes(name)) return;
    const gone = removed.filter((n) => n !== name);
    setRemoved(gone);
    save("doch.contacts.removed", { list: gone });
  }

  function updatePlan(next: Plan) {
    setPlan(next);
    save("doch.plan.v2", next);
  }

  function selectContact(contact: ContactInfo) {
    // The sample contacts' numbers are made up, so the number is never copied over.
    updatePlan({
      ...plan,
      contactName: contact.name,
      germanName: contact.german,
      connection: contact.connection,
      phone: contact.name === plan.contactName ? plan.phone : contact.sample ? "" : contact.phone,
    });
  }

  function startCall() {
    setPlanOpen(false);
    setScreen("live");
    start(plan, spokenName(plan), profile.verified ? profile.mobile : undefined, profile);
  }

  // How Doch names the user on this call: "Frau Malone" (their choice in setup) on business calls,
  // the first name on personal calls. Full name until they've chosen.
  function spokenName(p: Plan) {
    return p.personal ? firstNameOf(profile) || profile.fullName : introName(profile);
  }

  // The sample stays a sample: a real call opens the live app in its own tab.
  function openLiveApp() {
    window.open("/?call", "_blank", "noopener");
  }

  // Label their number in Twilio with their name. Fire and forget: never blocks anything.
  function labelNumber(p: Profile) {
    if (!p.verified) return;
    fetch("/api/verify/name", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ phone: p.mobile, name: p.fullName, pass: p.callerPass }),
    }).catch(() => {});
  }

  function finishReport() {
    setReportCallId(null);
    setSampleKind(null);
    if (call.phase === "ended") clear();
    setScreen("calls");
  }

  function callAgain(source?: Plan) {
    if (source) updatePlan(source);
    setReportCallId(null);
    setSampleKind(null);
    if (call.phase === "ended") clear();
    setScreen("brief");
    setPlanOpen(true);
  }

  if (!ready) return <div className="doch-root" />;

  // New call lists people this user has called before, newest first, then their other saved
  // contacts, plus whoever is picked right now (e.g. a contact just added). A new user sees none.
  const calledContacts: ContactInfo[] = [];
  for (const c of calls) {
    const name = c.plan.contactName;
    if (!name || removed.includes(name) || calledContacts.some((x) => x.name === name)) continue;
    const saved = contacts.find((x) => x.name === name);
    calledContacts.push(saved ?? { name, phone: c.plan.phone, group: "Other", connection: c.plan.connection, german: c.plan.germanName || name });
  }
  for (const c of contacts) {
    if (!c.sample && !calledContacts.some((x) => x.name === c.name)) calledContacts.push(c);
  }
  if (plan.contactName && !calledContacts.some((x) => x.name === plan.contactName)) {
    const saved = contacts.find((x) => x.name === plan.contactName);
    calledContacts.unshift(saved ?? { name: plan.contactName, phone: plan.phone, group: "Other", connection: plan.connection, german: plan.germanName || plan.contactName });
  }
  const contactsList = showSamples ? [...sampleContacts.filter((s) => !contacts.some((c) => c.name === s.name)), ...contacts] : contacts;

  // Newest first, so the first one seen per name is the last call.
  const lastCalls: Record<string, number> = {};
  for (const c of calls) lastCalls[c.plan.contactName] ??= c.finishedAt;

  const reportCall = calls.find((c) => c.id === reportCallId) ?? null;
  const activeQuestion = call.activeQuestionId !== null;

  if (sampleOpen) {
    return (
      <div className="doch-root">
        <div className="prototype-canvas">
          <div className="phone-frame">
            <SampleCall
              realCallLabel="Make a live call"
              close={() => setSampleOpen(false)}
              makeRealCall={openLiveApp}
            />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="doch-root">
      <div className="prototype-canvas">
        <div className="phone-frame">
          {screen === "setup" && (
            <Setup
              profile={profile}
              startAt={setupStart}
              onSample={sampleLink ? () => setSampleOpen(true) : undefined}
              onOwnNumber={openLiveApp}
              onDone={(p) => {
                setProfile(p);
                save("doch.profile", p);
                save("doch.setup", { done: true });
                labelNumber(p);
                setScreen("calls");
              }}
            />
          )}
          {screen === "calls" && (
            <Calls
              navigate={navigate}
              live={callRunning ? { name: call.plan?.contactName ?? "", seconds: callSeconds(call, now), needsYou: activeQuestion } : null}
              showSamples={showSamples}
              calls={calls}
              openLive={() => setScreen("live")}
              openCall={(id) => {
                setReportCallId(id);
                setScreen("report");
              }}
              openSample={(kind) => {
                setSampleKind(kind);
                setScreen("report");
              }}
              retry={(c) => callAgain(c?.plan)}
              waiting={waiting}
              from={from}
              openWaiting={(p) => callAgain(p)}
              removeWaiting={(p) => setWaiting((list) => list.filter((x) => !samePlan(x, p)))}
            />
          )}
          {screen === "brief" && (
            <Brief
              contacts={calledContacts}
              selected={plan.contactName}
              select={selectContact}
              navigate={navigate}
              openPlan={() => setPlanOpen(true)}
              openAdd={() => setAddOpen(true)}
              firstName={firstNameOf(profile) || "there"}
              fullName={profile.fullName}
              connection={plan.connection}
              allowance={callAllowance}
              onBriefed={(fields, typed) => {
                const next = planFromBriefing(plan, fields, typed);
                updatePlan(next);
                // If the briefing learned your connection to a saved contact, keep it, so Doch asks only once.
                const saved = contacts.find((c) => c.name === next.contactName);
                if (saved && !saved.connection && next.connection.trim()) {
                  const list = contacts.map((c) => (c === saved ? { ...c, connection: next.connection.trim(), group: c.group === "Other" ? groupFor(next.connection) : c.group } : c));
                  setContacts(list);
                  save("doch.contacts", { list: list.filter((c) => !c.sample) });
                }
                setPlanOpen(true);
              }}
            />
          )}
          {screen === "live" && call.phase !== "idle" && (
            <LiveCall
              state={call}
              userName={profile.fullName}
              goBack={() => setScreen("calls")}
              onAnswered={markAnswered}
              hangUp={hangUp}
              backToPlan={() => {
                clear();
                setScreen("brief");
                setPlanOpen(true);
              }}
            />
          )}
          {screen === "live" && call.phase === "idle" && (
            <Calls navigate={navigate} live={null} showSamples={showSamples} calls={calls} openLive={() => undefined} openCall={() => undefined} openSample={() => undefined} />
          )}
          {screen === "report" && sampleKind && <SampleReport kind={sampleKind} userName={profile.fullName} email={profile.email} done={finishReport} again={() => callAgain()} />}
          {screen === "report" && !sampleKind && reportCall && <CallReport call={reportCall} userName={profile.fullName} done={finishReport} again={() => callAgain(reportCall.plan)} retrySummary={() => void summarise(reportCall.id)} />}
          {screen === "contacts" && <Contacts contacts={contactsList} lastCalls={lastCalls} navigate={navigate} openAdd={() => setAddOpen(true)} openDetail={setDetail} />}
          {screen === "profile" && (
            <ProfileScreen
              profile={profile}
              updateProfile={(change) => {
                const next = { ...profile, ...change };
                setProfile(next);
                save("doch.profile", next);
                if (change.fullName) labelNumber(next);
              }}
              navigate={navigate}
              showSamples={showSamples}
              setShowSamples={(on) => {
                setShowSamples(on);
                save("doch.samples", { on });
              }}
              restartSetup={() => {
                save("doch.setup", { done: false });
                setSetupStart(0);
                setScreen("setup");
              }}
            />
          )}

          {planOpen && (
            <PlanSheet
              plan={plan}
              userName={spokenName(plan)}
              onClose={() => setPlanOpen(false)}
              onCall={startCall}
              onEdit={(showErrors) => setEditOpen(showErrors ? "errors" : "plain")}
              callBusy={callRunning}
              from={from}
              noCallsLeft={callAllowance?.blocked === "used"}
              onKeep={() => {
                setWaiting((list) => [plan, ...list.filter((p) => !samePlan(p, plan))]);
                setPlanOpen(false);
                setScreen("calls");
              }}
            />
          )}
          {editOpen && (
            <EditPlanSheet
              plan={plan}
              who={spokenName(plan)}
              showErrors={editOpen === "errors"}
              close={() => setEditOpen(false)}
              save={(next) => {
                // A waiting plan picks up the change too.
                setWaiting((list) => list.map((p) => (samePlan(p, plan) ? next : p)));
                updatePlan(next);
                setEditOpen(false);
              }}
            />
          )}
          {addOpen && (
            <AddContactSheet
              close={() => setAddOpen(false)}
              save={(contact) => {
                const next = [...contacts.filter((c) => c.name !== contact.name), contact];
                unremove(contact.name);
                setContacts(next);
                save("doch.contacts", { list: next.filter((c) => !c.sample) });
                setAddOpen(false);
                if (screen === "brief") {
                  updatePlan({ ...plan, contactName: contact.name, germanName: contact.german, connection: contact.connection, phone: contact.phone });
                }
              }}
            />
          )}
          {detail && (
            <ContactDetailSheet
              contact={detail}
              close={() => setDetail(null)}
              call={() => {
                selectContact(detail);
                setDetail(null);
                setScreen("brief");
              }}
              edit={() => {
                setEditing(detail);
                setDetail(null);
              }}
            />
          )}
          {editing && (
            <AddContactSheet
              initial={editing}
              close={() => setEditing(null)}
              save={(contact) => {
                const next = [...contacts.filter((c) => c.name !== editing.name && c.name !== contact.name), contact];
                unremove(contact.name);
                setContacts(next);
                save("doch.contacts", { list: next.filter((c) => !c.sample) });
                // A plan for this contact picks up the change too.
                if (plan.contactName === editing.name) {
                  updatePlan({ ...plan, contactName: contact.name, germanName: contact.german, connection: contact.connection, phone: contact.phone });
                }
                setEditing(null);
              }}
              remove={() => {
                const gone = [...removed.filter((n) => n !== editing.name), editing.name];
                setRemoved(gone);
                save("doch.contacts.removed", { list: gone });
                const next = contacts.filter((c) => c.name !== editing.name);
                setContacts(next);
                save("doch.contacts", { list: next.filter((c) => !c.sample) });
                setEditing(null);
              }}
            />
          )}
        </div>
      </div>
    </div>
  );
}
