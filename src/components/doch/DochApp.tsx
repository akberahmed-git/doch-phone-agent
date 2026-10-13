"use client";

// The Doch app: one screen at a time inside a phone frame (full screen on a phone).
// Ported from the Figma Make prototype. The live call is real: it uses the same
// server routes as /proof (start call, live captions, Needs you answers).

import { useCallback, useEffect, useRef, useState } from "react";
import "./doch.css";
import { LiveCall, callSeconds } from "./LiveCall";
import type { BriefingResult } from "@/lib/briefing";
import { Brief } from "./Briefing";
import {
  AddContactSheet,
  CallReport,
  Calls,
  ContactDetailSheet,
  Contacts,
  EditPlanSheet,
  PlanSheet,
  ProfileScreen,
  SampleReport,
  Setup,
  sampleContacts,
  type ContactInfo,
} from "./screens";
import type { FinishedCall, Plan, Profile, SampleReportKind } from "./types";
import type { MainScreen } from "./ui";
import { useLiveCall } from "./useLiveCall";

type Screen = "setup" | MainScreen | "live" | "report";

const defaultProfile: Profile = { fullName: "Akber Ahmed", email: "", mobile: "+49", verified: false };

const defaultPlan: Plan = {
  contactName: "Hausverwaltung Müller",
  phone: "",
  germanName: "der Hausverwaltung Müller",
  connection: "Tenant at Beispielstraße 12",
  goal: "Report a broken light in the courtyard and book a time for the repair.",
  facts: "Name, address: Beispielstraße 12, 13347 Berlin",
  times: "Weekday mornings 8 to 12, this week or next",
  proxyChoice: "none",
  proxyOther: "",
  ifNotPossible: "check",
};

// What Doch EN collected, on top of the contact already picked. Anything it didn't
// collect stays empty, so the plan shows it as missing instead of keeping old values.
function planFromBriefing(plan: Plan, f: BriefingResult): Plan {
  return {
    ...plan,
    goal: f.call_goal ?? "",
    connection: f.connection ?? plan.connection,
    facts: [f.cleared_details, f.extra_facts].filter(Boolean).join("; "),
    times: f.available_times ?? "",
    ifNotPossible: f.if_not_possible?.toLowerCase().includes("earliest") ? "earliest" : "check",
    proxyChoice: f.proxy_reason ? "other" : "none",
    proxyOther: f.proxy_reason ?? "",
  };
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
  const [contacts, setContacts] = useState<ContactInfo[]>(sampleContacts);
  const [showSamples, setShowSamples] = useState(false);
  const [calls, setCalls] = useState<FinishedCall[]>([]);
  const [reportCallId, setReportCallId] = useState<string | null>(null);
  const [sampleKind, setSampleKind] = useState<SampleReportKind | null>(null);
  const [planOpen, setPlanOpen] = useState(false);
  const [editOpen, setEditOpen] = useState<false | "plain" | "errors">(false);
  const [addOpen, setAddOpen] = useState(false);
  const [detail, setDetail] = useState<ContactInfo | null>(null);
  const { state: call, start, markAnswered, clear } = useLiveCall();
  const [now, setNow] = useState(() => Date.now());
  const savedCallFor = useRef<number | null>(null);
  const screenRef = useRef<Screen>(screen);
  useEffect(() => {
    screenRef.current = screen;
  }, [screen]);

  // Restore what this browser remembers, after the first render (avoids a hydration mismatch).
  useEffect(() => {
    const setupDone = load<{ done: boolean }>("doch.setup", { done: false }).done;
    /* eslint-disable react-hooks/set-state-in-effect */
    setProfile(load("doch.profile", defaultProfile));
    // v2: plan fields switched from German to English, so older saved plans are dropped.
    setPlan(load("doch.plan.v2", defaultPlan));
    setContacts([...sampleContacts, ...load<{ list: ContactInfo[] }>("doch.contacts", { list: [] }).list]);
    setShowSamples(load<{ on: boolean }>("doch.samples", { on: false }).on);
    setScreen(setupDone ? "calls" : "setup");
    setReady(true);
    /* eslint-enable react-hooks/set-state-in-effect */
  }, []);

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
      return existing ? list.map((c) => (c.id === id ? { ...record, finishedAt: existing.finishedAt } : c)) : [record, ...list];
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

  const navigate = useCallback((next: MainScreen) => setScreen(next), []);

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
    start(plan, profile.fullName, profile.verified ? profile.mobile : undefined);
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

  const reportCall = calls.find((c) => c.id === reportCallId) ?? null;
  const activeQuestion = call.activeQuestionId !== null;

  return (
    <div className="doch-root">
      <div className="prototype-canvas">
        <div className="phone-frame">
          {screen === "setup" && (
            <Setup
              profile={profile}
              onDone={(p) => {
                setProfile(p);
                save("doch.profile", p);
                save("doch.setup", { done: true });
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
            />
          )}
          {screen === "brief" && (
            <Brief
              contacts={contacts}
              selected={plan.contactName}
              select={selectContact}
              navigate={navigate}
              openPlan={() => setPlanOpen(true)}
              openAdd={() => setAddOpen(true)}
              firstName={profile.fullName.split(" ")[0] || "there"}
              fullName={profile.fullName}
              connection={plan.connection}
              onBriefed={(fields) => {
                updatePlan(planFromBriefing(plan, fields));
                setPlanOpen(true);
              }}
            />
          )}
          {screen === "live" && call.phase !== "idle" && (
            <LiveCall
              state={call}
              userName={profile.fullName}
              goBack={() => setScreen("calls")}
              openReport={() => {
                setReportCallId(String(call.startedAt));
                setScreen("report");
              }}
              onAnswered={markAnswered}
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
          {screen === "report" && sampleKind && <SampleReport kind={sampleKind} done={finishReport} again={() => callAgain()} />}
          {screen === "report" && !sampleKind && reportCall && <CallReport call={reportCall} done={finishReport} again={() => callAgain(reportCall.plan)} />}
          {screen === "contacts" && <Contacts contacts={contacts} navigate={navigate} openAdd={() => setAddOpen(true)} openDetail={setDetail} />}
          {screen === "profile" && (
            <ProfileScreen
              profile={profile}
              navigate={navigate}
              showSamples={showSamples}
              setShowSamples={(on) => {
                setShowSamples(on);
                save("doch.samples", { on });
              }}
              restartSetup={() => {
                save("doch.setup", { done: false });
                setScreen("setup");
              }}
            />
          )}

          {planOpen && (
            <PlanSheet
              plan={plan}
              userName={profile.fullName}
              onClose={() => setPlanOpen(false)}
              onCall={startCall}
              onEdit={(showErrors) => setEditOpen(showErrors ? "errors" : "plain")}
              callBusy={callRunning}
            />
          )}
          {editOpen && (
            <EditPlanSheet
              plan={plan}
              showErrors={editOpen === "errors"}
              close={() => setEditOpen(false)}
              save={(next) => {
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
            />
          )}
        </div>
      </div>
    </div>
  );
}
