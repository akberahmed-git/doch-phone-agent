"use client";

// The static Doch screens, ported from the Figma Make prototype.
// Setup, Calls, Brief, Contacts and Profile still use sample content.
// The plan sheet and the call report use real data.

import { useEffect, useRef, useState } from "react";
import { ChoiceField, PhoneField, SelectField, TextField, useValidation } from "./fields";
import { Transcript } from "./LiveCall";
import { VerifyStep, useVerification } from "./VerifyStep";
import { PROXY_OPTIONS, emailError, formatPhone, hasErrors, parsePhone, phoneError, planErrors, postcodeError, proxyLabelFor, requiredError } from "./validation";
import type { FinishedCall, Plan, Profile, SampleReportKind } from "./types";
import { BackButton, Icon, PageTitle, PrimaryButton, SheetFrame, Shell, StatusPill, formatTime, type MainScreen } from "./ui";

/* ---------- Setup ---------- */

export function Setup({ profile, onDone }: { profile: Profile; onDone: (profile: Profile) => void }) {
  const [step, setStep] = useState(1);
  const [mobile, setMobile] = useState(profile.mobile || "+49");
  const verify = useVerification(mobile);
  const [fullName, setFullName] = useState(profile.fullName);
  const [email, setEmail] = useState(profile.email);
  const [street, setStreet] = useState("Beispielstraße 12");
  const [part, setPart] = useState("");
  const [floor, setFloor] = useState("");
  const [postcode, setPostcode] = useState("13347");
  const [city, setCity] = useState("Berlin");
  const container = useRef<HTMLElement>(null);

  const step1 = useValidation({ mobile: phoneError(mobile, "own") }, { mobile: !parsePhone(mobile).digits });
  const step3 = useValidation(
    { fullName: requiredError(fullName, "Add your full name. Doch says it when it calls."), email: emailError(email), postcode: postcodeError(postcode) },
    { fullName: !fullName.trim(), email: !email.trim(), postcode: !postcode },
  );

  return (
    <div className="screen setup-screen">
      <div className="status-bar">
        <span>9:41</span>
        <span className="status-icons">● ᯤ ▰</span>
      </div>
      <main className="setup-content" ref={container}>
        <span className="wordmark setup-wordmark">Doch</span>
        <div className="step-dots" aria-label={`Step ${step} of 3`}>
          {[1, 2, 3].map((dot) => (
            <span className={step === dot ? "active" : ""} key={dot} />
          ))}
        </div>
        {step === 1 && (
          <div className="setup-step">
            <div>
              <p className="eyebrow">STEP 1 OF 3</p>
              <h1>Your number</h1>
            </div>
            <div className="form-section">
              <PhoneField label="Mobile number" value={mobile} onChange={setMobile} error={step1.show("mobile") ? phoneError(mobile, "own") : null} onBlur={step1.blur("mobile")} autoFocus />
            </div>
            <p className="supporting">Doch calls from your own number, so businesses see a normal call. We&apos;ll verify it once.</p>
            {verify.startError && (
              <p className="action-error setup-error" role="alert">
                {verify.startError}
              </p>
            )}
            <PrimaryButton
              onClick={() =>
                step1.submit(container.current, async () => {
                  if (await verify.start()) setStep(2);
                })
              }
            >
              {verify.phase === "starting" ? "Starting…" : "Verify my number"}
            </PrimaryButton>
          </div>
        )}
        {step === 2 && (
          <VerifyStep
            mobile={mobile}
            verify={verify}
            changeNumber={() => {
              verify.reset();
              setStep(1);
            }}
            next={() => setStep(3)}
          />
        )}
        {step === 3 && (
          <div className="setup-step about-step">
            <div>
              <p className="eyebrow">STEP 3 OF 3</p>
              <h1>About you</h1>
            </div>
            <div className="form-section compact">
              <TextField label="Full name" value={fullName} onChange={setFullName} autoComplete="name" error={step3.show("fullName") ? requiredError(fullName, "Add your full name. Doch says it when it calls.") : null} onBlur={step3.blur("fullName")} />
              <TextField label="Email" value={email} onChange={setEmail} type="email" inputMode="email" autoComplete="email" error={step3.show("email") ? emailError(email) : null} onBlur={step3.blur("email")} />
              <TextField label="Street and number (optional)" value={street} onChange={setStreet} autoComplete="street-address" />
              <TextField label="Building part (optional)" value={part} onChange={setPart} placeholder="e.g. Hinterhaus" />
              <div className="field-pair">
                <TextField label="Floor (optional)" value={floor} onChange={setFloor} placeholder="e.g. 2. OG" />
                <TextField label="Postcode (optional)" value={postcode} onChange={setPostcode} digitsOnly maxLength={5} autoComplete="postal-code" error={step3.show("postcode") ? postcodeError(postcode) : null} onBlur={step3.blur("postcode")} />
              </div>
              <TextField label="City (optional)" value={city} onChange={setCity} />
            </div>
            <p className="supporting">Doch only shares what you allow in each call. Your number and email are needed so businesses can reach you.</p>
            <PrimaryButton onClick={() => step3.submit(container.current, () => onDone({ fullName: fullName.trim(), email: email.trim(), mobile, verified: true }))}>Done</PrimaryButton>
          </div>
        )}
      </main>
    </div>
  );
}

/* ---------- Calls ---------- */

const sampleRows: Array<[string, string, string, SampleReportKind]> = [
  ["Hausverwaltung Müller", "Technician booked · Thu 15 Oct, 10:00", "Done", "done"],
  ["Praxis Dr. Yilmaz", "Prescription is on your health card", "Done", "done"],
  ["Saal Digital", "They'll email the invoice by Friday", "Follow up", "follow-up"],
  ["Bürgeramt Mitte", "No one picked up", "No answer", "no-answer"],
  ["Zahnarzt Praxis Nord", "Reception declined the call", "Didn't want an AI", "declined"],
  ["Stadtwerke", "Call ended early", "Hung up", "hung-up"],
];

export function callOutcome(call: FinishedCall): { line: string; pill: string } {
  switch (call.endReason) {
    case "completed":
      return { line: `Call finished · ${formatTime(call.durationSec)}`, pill: "Finished" };
    case "no-answer":
      return { line: "No one picked up", pill: "No answer" };
    case "busy":
      return { line: "The line was busy", pill: "Busy" };
    case "cancelled":
      return { line: "Call cancelled", pill: "Cancelled" };
    default:
      return { line: "The call didn't go through", pill: "Failed" };
  }
}

function dayLabel(ms: number) {
  const d = new Date(ms);
  return d.toDateString() === new Date().toDateString() ? "Today" : d.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

export function Calls({
  navigate,
  live,
  showSamples,
  calls,
  openLive,
  openCall,
  openSample,
}: {
  navigate: (screen: MainScreen) => void;
  live: { name: string; seconds: number; needsYou: boolean } | null;
  showSamples: boolean;
  calls: FinishedCall[];
  openLive: () => void;
  openCall: (id: string) => void;
  openSample: (kind: SampleReportKind) => void;
}) {
  const populated = showSamples || calls.length > 0;
  return (
    <Shell current="calls" navigate={navigate}>
      <main className="screen-scroll">
        <PageTitle>Calls</PageTitle>
        {live && (
          <button className="live-banner" type="button" onClick={openLive}>
            <span className="pulse-dot" />
            <span>
              <strong>Calling {live.name}</strong>
              <small>{formatTime(live.seconds)}</small>
            </span>
            {live.needsYou ? <StatusPill>Needs you</StatusPill> : <span />}
            <Icon name="chevron" />
          </button>
        )}
        {!populated && !live ? (
          <div className="calls-empty">
            <h2>No calls yet</h2>
            <p>Tell Doch who to call and what it&apos;s about. It makes the call in German and tells you what was agreed.</p>
            <PrimaryButton onClick={() => navigate("brief")}>Make your first call</PrimaryButton>
          </div>
        ) : (
          populated && (
            <section className="list-section call-list">
              {calls.map((call) => {
                const outcome = callOutcome(call);
                return (
                  <button type="button" onClick={() => openCall(call.id)} key={call.id}>
                    <span className="row-copy">
                      <strong>{call.plan.contactName}</strong>
                      <small>{outcome.line}</small>
                    </span>
                    <span className="row-trailing">
                      <small>{dayLabel(call.finishedAt)}</small>
                      <StatusPill>{outcome.pill}</StatusPill>
                    </span>
                  </button>
                );
              })}
              {showSamples &&
                sampleRows.map(([name, outcome, status, kind]) => (
                  <button type="button" onClick={() => openSample(kind)} key={name}>
                    <span className="row-copy">
                      <strong>{name}</strong>
                      <small>{outcome}</small>
                    </span>
                    <span className="row-trailing">
                      <small>{kind === "done" ? "Today" : "12 Oct"}</small>
                      <StatusPill>{status}</StatusPill>
                    </span>
                  </button>
                ))}
            </section>
          )
        )}
      </main>
      {populated && (
        <button className="floating-add" type="button" aria-label="New call" onClick={() => navigate("brief")}>
          <Icon name="plus" />
        </button>
      )}
    </Shell>
  );
}

/* ---------- Brief ---------- */

const briefing = [
  ["Doch", "Hi Akber, I'm Doch. I'll make this call for you. What's going on?"],
  ["You", "“The light in the courtyard still isn't fixed. It's dangerous at night. I'm free weekday mornings.”"],
  ["Doch", "Are you already a tenant there?"],
  ["You", "“Yes, at Beispielstraße 12.”"],
  ["Doch", "Which light is it, and since when?"],
  ["You", "“Not sure which one. Since last week.”"],
  ["Doch", "The call comes from your number, so they'll see it and can call you back."],
  ["Doch", "If they can't do your times, should I take the earliest they offer, or check with you first?"],
  ["You", "“Check with me first.”"],
];

export function Brief({
  contacts,
  selected,
  select,
  navigate,
  openPlan,
  openAdd,
  firstName,
}: {
  contacts: ContactInfo[];
  selected: string;
  select: (contact: ContactInfo) => void;
  navigate: (screen: MainScreen) => void;
  openPlan: () => void;
  openAdd: () => void;
  firstName: string;
}) {
  const modes = ["Listening…", "Thinking…", "Doch is speaking"];
  const [mode, setMode] = useState(0);
  useEffect(() => {
    const timer = window.setInterval(() => setMode((value) => (value + 1) % 3), 2200);
    return () => window.clearInterval(timer);
  }, []);
  const lines = briefing.map(([speaker, copy], index) => [speaker, index === 0 ? copy.replace("Akber", firstName) : copy]);
  return (
    <Shell current="brief" navigate={navigate}>
      <main className="screen-scroll brief-scroll">
        <PageTitle>Who should Doch call?</PageTitle>
        <div className="chip-scroll">
          {contacts.map((contact) => (
            <button className={selected === contact.name ? "selected" : ""} type="button" onClick={() => select(contact)} key={contact.name}>
              {contact.name}
            </button>
          ))}
          <button type="button" onClick={openAdd}>
            + Number
          </button>
        </div>
        <p className="supporting lookup">Don&apos;t know who to call? Look them up on Doctolib or Maps first, then add the number.</p>
        <section className="voice-section">
          <p className="section-label">TELL DOCH WHAT IT&apos;S ABOUT</p>
          <button className={`voice-orb orb-mode-${mode}`} type="button" onClick={() => setMode((mode + 1) % 3)} aria-label="Voice conversation">
            <span />
            <span />
            <span />
          </button>
          <p className="listening-label">{modes[mode]}</p>
          <p className="test-note">Sample briefing. The voice briefing gets connected next. For now, set the details on the plan.</p>
          <div className="brief-chat">
            {lines.map(([speaker, copy], index) => (
              <div className={`brief-message ${speaker === "You" ? "you" : ""}`} key={`${speaker}-${index}`}>
                <small>{speaker}</small>
                <p>{copy}</p>
              </div>
            ))}
          </div>
        </section>
      </main>
      <div className="bottom-action">
        <PrimaryButton onClick={openPlan}>Review the plan</PrimaryButton>
      </div>
    </Shell>
  );
}

/* ---------- Plan ---------- */

function ToggleRow({ label, note, locked = false }: { label: string; note?: string; locked?: boolean }) {
  return (
    <div className="setting-row">
      <span>
        <strong>{label}</strong>
        {note && <small>{note}</small>}
      </span>
      <span className={`toggle ${locked ? "locked" : ""}`}>
        <span />
      </span>
    </div>
  );
}

export function PlanSheet({
  plan,
  userName,
  onClose,
  onCall,
  onEdit,
  callBusy,
}: {
  plan: Plan;
  userName: string;
  onClose: () => void;
  onCall: () => void;
  onEdit: (showErrors: boolean) => void;
  callBusy: boolean;
}) {
  const [busyNote, setBusyNote] = useState(false);
  const errors = planErrors(plan);
  const phoneOk = !errors.phone;
  function makeTheCall() {
    if (callBusy) {
      setBusyNote(true);
      return;
    }
    // Something missing or wrong: open the form with the problems marked.
    if (hasErrors(errors)) {
      onEdit(true);
      return;
    }
    onCall();
  }
  return (
    <div className="overlay">
      <button className="sheet-backdrop" type="button" aria-label="Close plan" onClick={onClose} />
      <section className="sheet plan-sheet" role="dialog" aria-modal="true" aria-label="Here's the plan">
        <div className="grabber" />
        <h2>Here&apos;s the plan</h2>
        <div className="sheet-scroll">
          <p className="section-label">THE CALL</p>
          <div className="list-section detail-list">
            <p>
              <span>Calling</span>
              <strong>
                {plan.contactName || <span className="missing">Not set</span>}
                <br />
                {phoneOk ? formatPhone(plan.phone) : <span className="missing">{parsePhone(plan.phone).digits ? "Number needs fixing" : "Number missing"}</span>}
              </strong>
            </p>
            <p>
              <span>Your connection</span>
              <strong>{plan.connection || "First contact"}</strong>
            </p>
            <p>
              <span>Reason</span>
              <strong className={plan.goal ? "" : "missing"}>{plan.goal || "Not set"}</strong>
            </p>
            <p>
              <span>Can agree to</span>
              <strong className={plan.times ? "" : "missing"}>{plan.times || "Nothing, Doch will check with you"}</strong>
            </p>
            <p>
              <span>If they can&apos;t do your times</span>
              <strong>Doch checks with you first</strong>
            </p>
            <p>
              <span>If they ask why you&apos;re not calling</span>
              <strong>{proxyLabelFor(plan)}</strong>
            </p>
            <p className="full-note">Never outside Mon to Fri, 8:00 to 18:00.</p>
          </div>
          <p className="section-label">WHAT DOCH WILL SAY FIRST</p>
          <div className="list-section opening-copy">
            <em>“Guten Tag, ich rufe im Auftrag von {userName} an. Kurz vorab: Sie sprechen mit einer KI, das Gespräch wird aufgezeichnet.”</em>
            <p>Hello, I&apos;m calling on behalf of {userName}. Just so you know, you&apos;re speaking with an AI and the call is recorded.</p>
            <small>Speaks German. Switches to English only if they ask.</small>
          </div>
          <p className="section-label">WHAT DOCH WILL SHARE</p>
          <div className="list-section setting-list">
            <ToggleRow label="Details" note={plan.facts || "Nothing beyond your name"} locked />
            <ToggleRow label="Mobile number" note="Shown as caller ID" locked />
            <p className="full-note">Never shared: date of birth, insurance or bank details.</p>
          </div>
          <p className="sheet-note">If they ask for anything else, Doch pauses and asks you.</p>
          <p className="test-note">Test mode: until the voice briefing is connected, these details come from “Change something”. Doch reads them in English and speaks German.</p>
        </div>
        <div className="sheet-actions">
          {busyNote && (
            <p className="action-error" role="alert">
              A call is already running. Wait for it to end first.
            </p>
          )}
          <PrimaryButton onClick={makeTheCall}>Make the call</PrimaryButton>
          <button className="text-link" type="button" onClick={() => onEdit(false)}>
            Change something
          </button>
        </div>
      </section>
    </div>
  );
}

export function EditPlanSheet({ plan, close, save, showErrors }: { plan: Plan; close: () => void; save: (plan: Plan) => void; showErrors: boolean }) {
  const [draft, setDraft] = useState(plan);
  const container = useRef<HTMLDivElement>(null);
  const errors = planErrors(draft);
  const v = useValidation(errors, {
    contactName: !draft.contactName.trim(),
    phone: !parsePhone(draft.phone).digits,
    germanName: !draft.germanName.trim(),
    goal: !draft.goal.trim(),
  });
  const { setAttempted } = v;
  useEffect(() => {
    if (showErrors) setAttempted(true);
  }, [showErrors, setAttempted]);
  const set = (key: keyof Plan) => (value: string) => setDraft((d) => ({ ...d, [key]: value }));
  return (
    <SheetFrame title="Change the plan" close={close}>
      <div ref={container}>
        {v.attempted && hasErrors(errors) && (
          <p className="form-error-summary" role="alert">
            A few things need fixing before Doch can call.
          </p>
        )}
        <div className="form-section compact">
          <TextField label="Who" value={draft.contactName} onChange={set("contactName")} placeholder="Business or person" error={v.show("contactName") ? errors.contactName : null} onBlur={v.blur("contactName")} />
          <PhoneField label="Number" value={draft.phone} onChange={set("phone")} error={v.show("phone") ? errors.phone : null} onBlur={v.blur("phone")} />
          <TextField
            label="How Doch says it (German)"
            value={draft.germanName}
            onChange={set("germanName")}
            placeholder="der Hausverwaltung Müller"
            hint="Doch says this word for word: “Bin ich hier richtig bei …?”"
            error={v.show("germanName") ? errors.germanName : null}
            onBlur={v.blur("germanName")}
          />
          <TextField label="Your connection (optional)" value={draft.connection} onChange={set("connection")} placeholder="Tenant at …, Patient, Customer" hint="Leave empty if it's the first contact." />
          <TextField
            label="What the call is about"
            value={draft.goal}
            onChange={set("goal")}
            multiline
            rows={3}
            placeholder="Report a broken light in the courtyard and book a repair."
            error={v.show("goal") ? errors.goal : null}
            onBlur={v.blur("goal")}
          />
          <TextField label="What Doch may share (optional)" value={draft.facts} onChange={set("facts")} multiline placeholder="Name, address: …, email: …" hint="Empty means only your name." />
          <TextField label="Times you can do (optional)" value={draft.times} onChange={set("times")} placeholder="Weekday mornings 8 to 12" hint="Empty means Doch checks any time with you." />
          <ChoiceField
            label="If they ask why you're not calling yourself"
            name="proxy"
            options={PROXY_OPTIONS}
            value={draft.proxyChoice}
            onChange={(value) => setDraft((d) => ({ ...d, proxyChoice: value }))}
            other={draft.proxyOther}
            onOtherChange={set("proxyOther")}
            otherValue="other"
            otherPlaceholder="Other reason (optional)"
            error={v.show("proxyOther") ? errors.proxyOther : null}
          />
        </div>
        <PrimaryButton onClick={() => v.submit(container.current, () => save({ ...draft, contactName: draft.contactName.trim(), germanName: draft.germanName.trim() }))}>Save</PrimaryButton>
      </div>
    </SheetFrame>
  );
}

/* ---------- Reports ---------- */

const sampleReportContent: Record<SampleReportKind, { title: string; line: string; chip?: string }> = {
  done: { title: "Technician booked", line: "Thu 15 Oct, 10:00", chip: "Done" },
  "no-answer": { title: "No one picked up", line: "Doch let it ring for 45 seconds. Nothing was shared.", chip: "No answer" },
  declined: { title: "They didn't want to talk to an AI", line: "Doch said goodbye politely. Here's their number if you want to call yourself.", chip: "Didn't want an AI" },
  "hung-up": { title: "The call ended early", line: "They hung up after 0:38. Doch got as far as explaining the request.", chip: "Hung up" },
  "follow-up": { title: "Invoice on its way", line: "They'll email the invoice to akber@… by Friday.", chip: "Follow up" },
};

export function SampleReport({ kind, done, again }: { kind: SampleReportKind; done: () => void; again: () => void }) {
  const content = sampleReportContent[kind];
  const detailed = kind === "done";
  return (
    <Shell>
      <main className="screen-scroll report-scroll">
        <div className="report-heading">
          <BackButton onClick={done} />
          <PageTitle>{content.title}</PageTitle>
        </div>
        <div className="outcome-meta">
          <p>{content.line}</p>
          {content.chip && <StatusPill>{content.chip}</StatusPill>}
        </div>
        {kind === "declined" && (
          <div className="list-section report-group phone-row">
            <span>Phone</span>
            <strong>+49 30 555 0199</strong>
          </div>
        )}
        {(detailed || kind === "follow-up") && (
          <>
            <p className="section-label">WHAT WAS AGREED</p>
            <div className="list-section report-group">
              <p>{detailed ? "A technician will repair the courtyard light on Thursday. Ticket number 4471." : "Saal Digital will email the invoice by Friday."}</p>
            </div>
          </>
        )}
        {(detailed || kind === "declined") && (
          <>
            <p className="section-label">WHAT WAS SHARED</p>
            <div className="list-section report-group simple-rows">
              <p>
                <span>Name</span>
                <strong>Akber Ahmed</strong>
              </p>
              {detailed && (
                <>
                  <p>
                    <span>Address</span>
                    <strong>Beispielstraße 12</strong>
                  </p>
                  <p>
                    <span>Mobile</span>
                    <strong>As caller ID</strong>
                  </p>
                </>
              )}
            </div>
          </>
        )}
        {detailed && (
          <>
            <p className="section-label">YOUR ANSWERS DURING THE CALL</p>
            <div className="list-section report-group">
              <p>Which light is broken? → By the entrance</p>
            </div>
          </>
        )}
        {(detailed || kind === "hung-up") && (
          <>
            <p className="section-label">TRANSCRIPT</p>
            <button className="list-section disclosure-row" type="button">
              <span>Show full English transcript</span>
              <Icon name="chevron" />
            </button>
            <p className="section-label">RECORDING</p>
            <button className="list-section recording-row" type="button">
              <span className="play-circle">
                <Icon name="play" />
              </span>
              <span>
                <strong>Call recording</strong>
                <small>{kind === "hung-up" ? "0:38" : "1:24"}</small>
              </span>
              <span className="wave-mini">||||||||||||</span>
            </button>
          </>
        )}
        <p className="test-note">Sample call, shown because “Show sample calls” is on in Profile.</p>
      </main>
      <div className="report-action">
        {kind !== "declined" && kind !== "follow-up" && <PrimaryButton onClick={again}>{kind === "no-answer" ? "Try again" : "Call again"}</PrimaryButton>}
        <button className={kind === "declined" || kind === "follow-up" ? "primary-button" : "text-link"} type="button" onClick={done}>
          Done
        </button>
      </div>
    </Shell>
  );
}

const reportTitle: Record<FinishedCall["endReason"], string> = {
  completed: "Call finished",
  "no-answer": "No one picked up",
  busy: "The line was busy",
  cancelled: "Call cancelled",
  failed: "The call didn't go through",
  error: "The call didn't go through",
};

export function CallReport({ call, done, again }: { call: FinishedCall; done: () => void; again: () => void }) {
  const [showTranscript, setShowTranscript] = useState(false);
  const talked = call.endReason === "completed";
  const answers = call.timeline.filter((i) => i.kind === "question");
  const lines = call.timeline.filter((i) => i.kind === "line" && i.final);
  const meta = talked
    ? `With ${call.plan.contactName} · ${formatTime(call.durationSec)}`
    : call.endReason === "failed" || call.endReason === "error"
      ? call.error || "Nothing was shared."
      : "Nothing was shared.";
  return (
    <Shell>
      <main className="screen-scroll report-scroll">
        <div className="report-heading">
          <BackButton onClick={done} />
          <PageTitle>{reportTitle[call.endReason]}</PageTitle>
        </div>
        <div className="outcome-meta">
          <p>{meta}</p>
          <StatusPill>{callOutcome(call).pill}</StatusPill>
        </div>
        {talked && (
          <>
            <p className="section-label">WHAT WAS AGREED</p>
            <div className="list-section report-group muted">
              <p>The written summary isn&apos;t built yet. Everything that was said is in the transcript below.</p>
            </div>
            <p className="section-label">WHAT DOCH COULD SHARE</p>
            <div className="list-section report-group simple-rows">
              <p>
                <span>Details</span>
                <strong>{call.plan.facts || "Your name"}</strong>
              </p>
              <p>
                <span>Mobile</span>
                <strong>As caller ID</strong>
              </p>
            </div>
          </>
        )}
        {answers.length > 0 && (
          <>
            <p className="section-label">YOUR ANSWERS DURING THE CALL</p>
            <div className="list-section report-group">
              {answers.map((q) =>
                q.kind === "question" ? (
                  <p key={q.id}>
                    {q.questionEn} → {q.state === "answered" && q.answer ? q.answer : "No answer (Doch said you'd get back to them)"}
                  </p>
                ) : null,
              )}
            </div>
          </>
        )}
        {talked && (
          <>
            <p className="section-label">TRANSCRIPT</p>
            <button className={`list-section disclosure-row ${showTranscript ? "open" : ""}`} type="button" onClick={() => setShowTranscript((v) => !v)} aria-expanded={showTranscript}>
              <span>{showTranscript ? "Hide transcript" : `Show full transcript (${lines.length} lines)`}</span>
              <Icon name="chevron" />
            </button>
            {showTranscript && (
              <div className="list-section transcript-list">
                <Transcript state={call} businessLabel={call.plan.contactName} />
              </div>
            )}
          </>
        )}
      </main>
      <div className="report-action">
        <PrimaryButton onClick={again}>{talked ? "Call again" : "Try again"}</PrimaryButton>
        <button className="text-link" type="button" onClick={done}>
          Done
        </button>
      </div>
    </Shell>
  );
}

/* ---------- Contacts ---------- */

export type ContactInfo = {
  name: string;
  phone: string; // "+49…"
  group: string;
  connection: string; // e.g. "Tenant at Beispielstraße 12", empty for a first contact
  german: string; // name with article, what Doch says
  sample?: boolean; // made-up number, never copied into a plan
};

export const sampleContacts: ContactInfo[] = [
  { name: "Hausverwaltung Müller", phone: "+49301234567", group: "Home", connection: "Tenant at Beispielstraße 12", german: "der Hausverwaltung Müller", sample: true },
  { name: "Praxis Dr. Yilmaz", phone: "+49309876543", group: "Health", connection: "Patient", german: "der Praxis Dr. Yilmaz", sample: true },
  { name: "Zahnarzt Praxis Nord", phone: "+49305550199", group: "Health", connection: "Patient", german: "der Zahnarzt Praxis Nord", sample: true },
  { name: "Saal Digital", phone: "+498966056700", group: "Other", connection: "Customer", german: "Saal Digital", sample: true },
];

export function Contacts({ contacts, navigate, openAdd, openDetail }: { contacts: ContactInfo[]; navigate: (screen: MainScreen) => void; openAdd: () => void; openDetail: (contact: ContactInfo) => void }) {
  return (
    <Shell current="contacts" navigate={navigate}>
      <main className="screen-scroll">
        <PageTitle
          action={
            <button className="title-add" type="button" onClick={openAdd} aria-label="Add contact">
              <Icon name="plus" />
            </button>
          }
        >
          Contacts
        </PageTitle>
        {["Home", "Health", "Other"].map((group) => {
          const inGroup = contacts.filter((contact) => contact.group === group);
          if (inGroup.length === 0) return null;
          return (
            <section className="contact-group" key={group}>
              <p className="section-label">{group}</p>
              <div className="list-section">
                {inGroup.map((contact) => (
                  <button className="contact-row" type="button" onClick={() => openDetail(contact)} key={contact.name}>
                    <span>
                      <strong>{contact.name}</strong>
                      <small>{(contact.connection || "First contact").split(" at")[0]}</small>
                    </span>
                    <span className="contact-last">
                      <small>{contact.sample ? "12 Oct" : "New"}</small>
                      <Icon name="chevron" />
                    </span>
                  </button>
                ))}
              </div>
            </section>
          );
        })}
        <p className="footer-copy">Doch only calls numbers you save or type. It never looks numbers up.</p>
      </main>
    </Shell>
  );
}

export function ContactDetailSheet({ contact, close, call }: { contact: ContactInfo; close: () => void; call: () => void }) {
  return (
    <SheetFrame title={contact.name} close={close} className="contact-detail-sheet">
      <div className="list-section contact-details">
        <p>
          <span>Phone number</span>
          <strong>{formatPhone(contact.phone)}</strong>
        </p>
        <p>
          <span>Group</span>
          <strong>{contact.group}</strong>
        </p>
        <p>
          <span>Your connection</span>
          <strong>{contact.connection || "First contact"}</strong>
        </p>
        <p>
          <span>How Doch says it</span>
          <strong>{contact.german}</strong>
          <small>Used in German: “Bin ich hier richtig bei {contact.german}?”</small>
        </p>
      </div>
      {contact.sample && (
        <>
          <p className="section-label">LAST CALLS</p>
          <div className="list-section contact-history">
            <p>
              <span>Technician booked</span>
              <small>Today</small>
            </p>
            <p>
              <span>Repair reported</span>
              <small>4 Sep</small>
            </p>
          </div>
        </>
      )}
      <PrimaryButton onClick={call}>Call</PrimaryButton>
    </SheetFrame>
  );
}

export function AddContactSheet({ close, save }: { close: () => void; save: (contact: ContactInfo) => void }) {
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("+49");
  const [group, setGroup] = useState("Home");
  const [connection, setConnection] = useState("");
  const [germanName, setGermanName] = useState("");
  const [germanTouched, setGermanTouched] = useState(false);
  const container = useRef<HTMLDivElement>(null);
  const errors = {
    name: requiredError(name, "Add a name for this contact."),
    phone: phoneError(phone, "call"),
    german: requiredError(germanName, "Add how Doch should say the name in German."),
  };
  const v = useValidation(errors, { name: !name.trim(), phone: !parsePhone(phone).digits, german: !germanName.trim() });
  return (
    <SheetFrame title="Add contact" close={close}>
      <div ref={container}>
        <div className="form-section compact">
          <TextField
            label="Name"
            placeholder="Business or person"
            value={name}
            onChange={(value) => {
              setName(value);
              if (!germanTouched) setGermanName(value.trim() ? `der ${value.trim()}` : "");
            }}
            error={v.show("name") ? errors.name : null}
            onBlur={v.blur("name")}
            autoFocus
          />
          <PhoneField label="Phone" value={phone} onChange={setPhone} error={v.show("phone") ? errors.phone : null} onBlur={v.blur("phone")} />
          <SelectField label="Group" value={group} onChange={setGroup} options={["Home", "Health", "Other"]} />
          <TextField label="Your connection (optional)" value={connection} onChange={setConnection} placeholder="Tenant at …, Patient, Customer" hint="Leave empty if it's the first contact." />
          <TextField
            label="How Doch says it (German)"
            value={germanName}
            onChange={(value) => {
              setGermanTouched(true);
              setGermanName(value);
            }}
            placeholder="der Praxis Dr. Atmaca"
            hint="Check the article: der Praxis, der Hausverwaltung, dem Bürgeramt."
            error={v.show("german") ? errors.german : null}
            onBlur={v.blur("german")}
          />
        </div>
        <PrimaryButton
          onClick={() =>
            v.submit(container.current, () => save({ name: name.trim(), phone, group, connection: connection.trim(), german: germanName.trim() }))
          }
        >
          Save contact
        </PrimaryButton>
      </div>
    </SheetFrame>
  );
}

/* ---------- Profile ---------- */

function ProfileRow({ label, value, note }: { label: string; value: string; note: string }) {
  return (
    <button className="profile-row" type="button">
      <strong>{label}</strong>
      <span>
        <b>{value}</b>
        {note && <small>{note}</small>}
      </span>
      <Icon name="chevron" />
    </button>
  );
}

export function ProfileScreen({
  profile,
  navigate,
  showSamples,
  setShowSamples,
  restartSetup,
}: {
  profile: Profile;
  navigate: (screen: MainScreen) => void;
  showSamples: boolean;
  setShowSamples: (value: boolean) => void;
  restartSetup: () => void;
}) {
  return (
    <Shell current="profile" navigate={navigate}>
      <main className="screen-scroll">
        <PageTitle>About you</PageTitle>
        <div className="list-section profile-list">
          <ProfileRow label="Full name" value={profile.fullName} note="all calls" />
          <ProfileRow label="Address" value="Beispielstraße 12, Hinterhaus, 2. OG, 13347 Berlin" note="repairs" />
          <button className="profile-row mobile-row" type="button" onClick={restartSetup}>
            <strong>Mobile</strong>
            <span>
              <b>
                {formatPhone(profile.mobile) || "Not set"} <StatusPill>{profile.verified ? "Verified" : "Not verified"}</StatusPill>
              </b>
              <small>
                {profile.verified ? "Shown as caller ID" : "Calls use the test number for now"} · <u>{profile.verified ? "Re-verify" : "Verify"}</u>
              </small>
            </span>
            <Icon name="chevron" />
          </button>
          <ProfileRow label="Email" value={profile.email} note="required" />
          <ProfileRow label="Date of birth" value="not saved" note="doctors only, asked each time" />
          <ProfileRow label="Tenant number" value="not saved" note="" />
          <button className="profile-toggle-row" type="button" onClick={() => setShowSamples(!showSamples)} aria-pressed={showSamples}>
            <span>
              <strong>Show sample calls</strong>
              <small>Demo completed call states</small>
            </span>
            <span className={`toggle ${showSamples ? "" : "off"}`}>
              <span />
            </span>
          </button>
        </div>
        <p className="footer-copy">Doch fills these in when you say “save this for next time”. It only shares what the plan shows.</p>
        <button className="text-link" type="button" onClick={restartSetup}>
          Run setup again
        </button>
      </main>
    </Shell>
  );
}
