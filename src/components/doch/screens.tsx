"use client";

// The static Doch screens, ported from the Figma Make prototype.
// Setup, Calls, Brief, Contacts and Profile still use sample content.
// The plan sheet and the call report use real data.

import { useEffect, useRef, useState } from "react";
import { ChoiceField, PhoneField, RadioField, TextField, useValidation } from "./fields";
import { dative, introName, joinName, salutationOptions, splitFullName, surnameHint, type Salutation } from "@/lib/intro";
import { Transcript } from "./LiveCall";
import { ASSISTANT, EASY_QUESTION, firstLine } from "@/lib/opening";
import { stripArticle } from "@/lib/germanName";
import { VerifyStep, useVerification } from "./VerifyStep";
import { emailError, formatAddress, formatPhone, hasErrors, parsePhone, phoneError, planErrors, postcodeError, proxyLabelFor, proxyOptions, requiredError } from "./validation";
import type { FinishedCall, Plan, Profile, QuestionItem, SampleReportKind } from "./types";
import type { CallStage } from "@/lib/summary";
import { BackButton, Icon, Logo, PageTitle, PrimaryButton, SheetFrame, Shell, StatusBar, StatusPill, formatTime, type MainScreen } from "./ui";

/* ---------- Setup ---------- */

export function Setup({ profile, onDone, onSample, onOwnNumber, startAt = 0 }: { profile: Profile; onDone: (profile: Profile) => void; onSample?: () => void; onOwnNumber?: () => void; startAt?: 0 | 1 }) {
  // 0 is the welcome screen (fix 8), then 3 numbered steps.
  const [step, setStep] = useState<number>(startAt);
  const [mobile, setMobile] = useState(profile.mobile || "+49");
  const verify = useVerification(mobile);
  // First name and surname are separate fields (23 Oct), so Doch never has to guess where the surname starts.
  const earlier = splitFullName(profile.fullName);
  const [firstName, setFirstName] = useState(profile.firstName ?? earlier.firstName);
  const [surname, setSurname] = useState(profile.surname ?? earlier.surname);
  // Nothing pre-selected: we can't tell from a name, and a wrong guess is worse than asking.
  const [salutation, setSalutation] = useState<Salutation>(profile.salutation ?? "");
  const [email, setEmail] = useState(profile.email);
  const [street, setStreet] = useState(profile.address.street);
  const [part, setPart] = useState(profile.address.part);
  const [floor, setFloor] = useState(profile.address.floor);
  const [postcode, setPostcode] = useState(profile.address.postcode);
  const [city, setCity] = useState(profile.address.city);
  // Nothing pre-selected: the user picks what Doch may say (22 Oct). People set up earlier keep theirs.
  const [proxyChoice, setProxyChoice] = useState<Plan["proxyChoice"]>(profile.proxyChoice ?? "");
  const [proxyOther, setProxyOther] = useState(profile.proxyOther ?? "");
  const container = useRef<HTMLElement>(null);

  const step1 = useValidation({ mobile: phoneError(mobile, "own") }, { mobile: !parsePhone(mobile).digits });
  const step3Errors = {
    firstName: requiredError(firstName, "Add your first name."),
    surname: requiredError(surname, "Add your surname. Doch uses it when it calls."),
    salutation: !salutation ? "Pick one. It's how Doch introduces you." : null,
    email: emailError(email),
    postcode: postcodeError(postcode),
    proxy: !proxyChoice ? "Pick one. You can change it for any call." : proxyChoice === "other" && !proxyOther.trim() ? "Write the reason, or pick one above." : null,
  };
  const step3 = useValidation(step3Errors, { firstName: !firstName.trim(), surname: !surname.trim(), salutation: !salutation, email: !email.trim(), postcode: !postcode, proxy: !proxyChoice });

  return (
    <div className={`screen setup-screen ${step === 0 ? "welcome-screen" : ""}`}>
      <StatusBar />
      <main className="setup-content" ref={container}>
        <Logo className="setup-wordmark" />
        {step > 0 && (
          <div className="step-dots" aria-label={`Step ${step} of 3`}>
            {[1, 2, 3].map((dot) => (
              <span className={step === dot ? "active" : ""} key={dot} />
            ))}
          </div>
        )}
        {step === 0 && (
          // Fix 8: User 1 and User 2 (16 Oct) didn't know why Doch needed their number.
          <div className="setup-step welcome-step">
            {/* Welcome illustration (option N, 23 Oct): Doch's call goes out in rings from your side,
                and the business answers in teal. The errand, not a translation. */}
            <div className="welcome-art" aria-hidden="true">
              <svg viewBox="0 0 390 320" fill="none" strokeLinecap="round">
                <g className="welcome-rings" strokeWidth="6">
                  <circle cx="118" cy="164" r="40" stroke="#DA4B2F" />
                  <circle cx="118" cy="164" r="68" stroke="#EC6E55" opacity="0.85" />
                  <circle cx="118" cy="164" r="96" stroke="#F7AFA1" opacity="0.85" />
                  <circle cx="118" cy="164" r="124" stroke="#EC6E55" opacity="0.35" />
                </g>
                <g className="welcome-reply" strokeWidth="12">
                  <g>
                    <path d="M184 112 H 264" stroke="#2790A5" />
                    <path d="M282 112 H 308" stroke="#9FD4DF" />
                    <path d="M326 112 H 350" stroke="#59BBCF" />
                  </g>
                  <g>
                    <path d="M210 138 H 240" stroke="#9FD4DF" />
                    <path d="M258 138 H 350" stroke="#59BBCF" />
                  </g>
                  <g>
                    <path d="M230 164 H 300" stroke="#2790A5" />
                    <path d="M318 164 H 350" stroke="#9FD4DF" />
                  </g>
                  <g>
                    <path d="M252 190 H 278" stroke="#59BBCF" />
                    <path d="M296 190 H 350" stroke="#2790A5" />
                  </g>
                  <g>
                    <path d="M306 216 H 350" stroke="#9FD4DF" />
                  </g>
                </g>
              </svg>
            </div>
            <h1>Doch calls businesses in German for you</h1>
            <ul className="welcome-points">
              <li>Tell Doch what you need, in English.</li>
              <li>Doch calls from your own number. It says it&apos;s an AI assistant and who it&apos;s calling, then asks if it can ask a quick question.</li>
              <li>You get a report of what was agreed. They may call you back on your number.</li>
            </ul>
            {/* Data line (how long transcripts are kept) goes here once the retention rule is decided. */}
            {onSample ? (
              <>
                <PrimaryButton onClick={onSample}>Try a sample call</PrimaryButton>
                <button className="text-link" type="button" onClick={onOwnNumber}>
                  Use your own number
                </button>
              </>
            ) : (
              <PrimaryButton onClick={() => setStep(1)}>Get started</PrimaryButton>
            )}
          </div>
        )}
        {step === 1 && (
          <div className="setup-step">
            <div>
              <p className="eyebrow">STEP 1 OF 3</p>
              <h1>Your number</h1>
            </div>
            <div className="form-section">
              <PhoneField label="Mobile number" value={mobile} onChange={setMobile} error={step1.show("mobile") ? phoneError(mobile, "own") : null} onBlur={step1.blur("mobile")} autoFocus />
            </div>
            <p className="supporting">Doch calls from your own number, so businesses see a normal call. We&apos;ll check it&apos;s yours on the next screen. Nothing happens until you tap.</p>
            <PrimaryButton
              onClick={() =>
                step1.submit(container.current, () => {
                  // A different number than last time starts fresh.
                  verify.reset();
                  setStep(2);
                })
              }
            >
              Continue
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
              <p className="intro about-why">Doch calls from the number you just verified, so businesses can call you back. Your email is for confirmations. Doch only shares what you allow in each call.</p>
            </div>
            <div className="form-section compact">
              <TextField label="First name" value={firstName} onChange={setFirstName} autoComplete="given-name" error={step3.show("firstName") ? step3Errors.firstName : null} onBlur={step3.blur("firstName")} />
              <TextField label="Surname" value={surname} onChange={setSurname} autoComplete="family-name" hint={surnameHint} error={step3.show("surname") ? step3Errors.surname : null} onBlur={step3.blur("surname")} />
              <IntroChoice firstName={firstName} surname={surname} value={salutation} onChange={setSalutation} name="setup-intro" error={step3.show("salutation") ? step3Errors.salutation : null} />
              <TextField label="Email" value={email} onChange={setEmail} type="email" inputMode="email" autoComplete="email" error={step3.show("email") ? emailError(email) : null} onBlur={step3.blur("email")} />
              <TextField label="Street and number (optional)" value={street} onChange={setStreet} autoComplete="street-address" hint="Add it if you'll call your landlord, building manager or a repair service. Doch only says it when a call needs it." />
              <TextField label="Building part (optional)" value={part} onChange={setPart} placeholder="e.g. Hinterhaus" />
              <div className="field-pair">
                <TextField label="Floor (optional)" value={floor} onChange={setFloor} placeholder="e.g. 2. OG" />
                <TextField label="Postcode (optional)" value={postcode} onChange={setPostcode} digitsOnly maxLength={5} autoComplete="postal-code" error={step3.show("postcode") ? postcodeError(postcode) : null} onBlur={step3.blur("postcode")} />
              </div>
              <TextField label="City (optional)" value={city} onChange={setCity} />
              <ChoiceField
                label="If a business asks why you're not calling yourself, Doch can say"
                name="setup-proxy"
                options={proxyOptions(introName({ firstName, surname, salutation }))}
                value={proxyChoice}
                onChange={setProxyChoice}
                other={proxyOther}
                onOtherChange={setProxyOther}
                otherValue="other"
                otherPlaceholder="Something else, in your words"
                error={step3.show("proxy") ? step3Errors.proxy : null}
              />
            </div>
            <p className="supporting proxy-hint">Doch only says this if they ask. You can change it on the plan before any call.</p>
            <div className="setup-actions">
              <PrimaryButton onClick={() => step3.submit(container.current, () => onDone({
                      fullName: joinName(firstName, surname),
                      firstName: firstName.trim(),
                      surname: surname.trim(),
                      salutation,
                      email: email.trim(),
                      mobile,
                      verified: true,
                      callerPass: verify.pass || profile.callerPass,
                      address: { street: street.trim(), part: part.trim(), floor: floor.trim(), postcode, city: city.trim() },
                      proxyChoice,
                      proxyOther: proxyChoice === "other" ? proxyOther.trim() : "",
                    }))}>Done</PrimaryButton>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

/* ---------- How Doch introduces you (23 Oct) ---------- */

// Builds "Frau Malone / Herr Malone / Jo Malone" live from the name, with a preview of Doch's first words.
export function IntroChoice({
  firstName,
  surname,
  value,
  onChange,
  name,
  error,
}: {
  firstName: string;
  surname: string;
  value: Salutation;
  onChange: (value: Salutation) => void;
  name: string;
  error?: string | null;
}) {
  const options = salutationOptions(firstName, surname);
  if (!options.length) {
    return (
      <div className="field">
        <span className="field-label">How Doch introduces you</span>
        <small className="field-hint">Add your first name and surname to choose.</small>
      </div>
    );
  }
  const who = introName({ firstName, surname, salutation: value });
  return (
    <>
      <RadioField
        label={<>On calls, German businesses say &ldquo;Frau&rdquo; or &ldquo;Herr&rdquo; before your surname. Which should Doch use?</>}
        name={name}
        options={options}
        value={value}
        onChange={onChange}
        error={error}
      />
      <div className="intro-preview" aria-live="polite">
        <small>Doch will say</small>
        {value ? (
          <>
            <em lang="de">&bdquo;Ich bin {ASSISTANT} von {dative(who)}.&ldquo;</em>
            <span>I&apos;m {who}&apos;s AI-powered voice assistant.</span>
          </>
        ) : (
          <span>Pick one to see how Doch introduces you.</span>
        )}
      </div>
      <small className="field-hint">When you book something, Doch gives your full name and spells it if asked. Friends and family hear your first name.</small>
    </>
  );
}

/* ---------- Calls ---------- */

const sampleRows: Array<[string, string, string, SampleReportKind]> = [
  ["Hausverwaltung Müller", "Technician booked · Thu 15 Oct, 10:00", "Done", "done"],
  ["Praxis Dr. Yilmaz", "Prescription is on your health card", "Done", "prescription"],
  ["Saal Digital", "They'll email the invoice by Friday", "Follow up", "follow-up"],
  ["Bürgeramt Mitte", "No one picked up", "No answer", "no-answer"],
  ["Zahnarzt Praxis Nord", "Reception declined the call", "Didn't want an AI", "declined"],
  ["Stadtwerke", "Call ended early", "Hung up", "hung-up"],
];

// Doch hung up at pickup before saying anything (fix 2). Nothing was shared in any of these.
const pickupReport = {
  closed: { title: "They're closed right now", line: "They're closed right now. Nothing was shared." },
  "phone-menu": {
    title: "This number has a keypad menu",
    line: "This number has a keypad menu, which Doch can't use yet. Nothing was shared. Try a direct number if they have one.",
  },
  "queue-timeout": {
    title: "Still in their queue",
    line: "You were still in their queue after 2 minutes. Nothing was shared. Try again later.",
  },
} as const;

export function callOutcome(call: FinishedCall): { line: string; pill: string } {
  switch (call.endReason) {
    case "completed":
      if (call.summary) {
        const stuck = stuckStage(call);
        if (stuck) return { line: stageReport[stuck].title, pill: stageReport[stuck].pill };
        const pill = call.summary.outcome === "done" ? "Done" : call.summary.outcome === "follow-up" ? "Follow up" : "Not done";
        return { line: [call.summary.headline, call.summary.detail].filter(Boolean).join(" · "), pill };
      }
      return { line: call.summaryState === "pending" ? "Writing the summary…" : `Call finished · ${formatTime(call.durationSec)}`, pill: "Finished" };
    case "no-answer":
      return { line: "No one picked up", pill: "No answer" };
    case "busy":
      return { line: "The line was busy", pill: "Busy" };
    case "cancelled":
      return { line: "Call cancelled", pill: "Cancelled" };
    case "closed":
      return { line: pickupReport.closed.line, pill: "Closed" };
    case "phone-menu":
      return { line: pickupReport["phone-menu"].line, pill: "Keypad menu" };
    case "queue-timeout":
      return { line: pickupReport["queue-timeout"].line, pill: "In their queue" };
    default:
      return { line: "The call didn't go through", pill: "Failed" };
  }
}

// When a call happened, the way phone apps say it: 09:58 today, then Yesterday, a weekday this week, then the date.
function dayLabel(ms: number) {
  const d = new Date(ms);
  const now = new Date();
  const days = Math.round((new Date(now.toDateString()).getTime() - new Date(d.toDateString()).getTime()) / 86_400_000);
  if (days <= 0) return d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  if (days === 1) return "Yesterday";
  if (days < 7) return d.toLocaleDateString("en-GB", { weekday: "short" });
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

// What sits at the end of a call row (23 Oct): nothing to flag when it's done, just when it happened.
// Calls worth trying again get a Try again button; anything else keeps its badge.
const RETRY_PILLS = new Set(["No answer", "Busy", "Hung up", "In their queue", "Closed", "Failed"]);

function CallRow({ name, line, pill, day, open, retry }: { name: string; line: string; pill: string; day: string; open: () => void; retry?: () => void }) {
  const canRetry = Boolean(retry) && RETRY_PILLS.has(pill);
  return (
    <div className="call-row">
      <button className="row-main" type="button" onClick={open}>
        <span className="row-copy">
          <strong>{name}</strong>
          <small>{line}</small>
        </span>
        {!canRetry && <span className="row-trailing">{pill === "Done" || pill === "Finished" ? <small>{day}</small> : <StatusPill>{pill}</StatusPill>}</span>}
      </button>
      {canRetry && (
        <button className="text-link row-action" type="button" onClick={retry}>
          Try again
        </button>
      )}
    </div>
  );
}

export function Calls({
  navigate,
  live,
  showSamples,
  calls,
  openLive,
  openCall,
  openSample,
  retry,
  waiting = [],
  from = null,
  openWaiting,
  removeWaiting,
}: {
  navigate: (screen: MainScreen) => void;
  live: { name: string; seconds: number; needsYou: boolean } | null;
  showSamples: boolean;
  calls: FinishedCall[];
  openLive: () => void;
  openCall: (id: string) => void;
  openSample: (kind: SampleReportKind) => void;
  retry?: (call: FinishedCall | null) => void;
  // Plans made while Doch couldn't call. from: when it can, or null if that's now.
  waiting?: Plan[];
  from?: string | null;
  openWaiting?: (plan: Plan) => void;
  removeWaiting?: (plan: Plan) => void;
}) {
  const populated = showSamples || calls.length > 0;
  // Appointments Doch booked that haven't happened yet, soonest first.
  const [now] = useState(() => Date.now());
  const upcoming = calls
    // Only confirmed bookings: a time that was only proposed isn't an appointment yet.
    .filter((c) => c.summary?.appointment && c.summary.outcome === "done")
    .map((c) => ({ call: c, a: c.summary!.appointment!, at: new Date(`${c.summary!.appointment!.date}T${c.summary!.appointment!.time || "23:59"}:00`).getTime() }))
    .filter((u) => !Number.isNaN(u.at) && u.at > now)
    .sort((x, y) => x.at - y.at);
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
        {waiting.length > 0 && (
          <>
            <p className="section-label">PLANS WAITING</p>
            <section className="list-section">
              {waiting.map((p) => (
                <div className="call-row" key={`${p.contactName}-${p.goal}`}>
                  <button className="row-main" type="button" onClick={() => openWaiting?.(p)}>
                    <span className="row-copy">
                      <strong>{p.contactName}</strong>
                      <small>{from === "later" ? "Doch can't call right now" : from ? `You can call from ${from}` : "Ready. Open the plan to call"}</small>
                    </span>
                  </button>
                  <button className="text-link row-action" type="button" onClick={() => removeWaiting?.(p)} aria-label={`Remove the plan for ${p.contactName}`}>
                    Remove
                  </button>
                </div>
              ))}
            </section>
            <p className="footer-copy waiting-note">Doch won&apos;t call on its own. Open the plan and tap Make the call.</p>
          </>
        )}
        {waiting.length > 0 && upcoming.length === 0 && populated && <p className="section-label">RECENT CALLS</p>}
        {upcoming.length > 0 && (
          <>
            <p className="section-label">UPCOMING</p>
            <section className="list-section call-list upcoming-list">
              {upcoming.map(({ call, a }) => (
                <button type="button" onClick={() => openCall(call.id)} key={call.id}>
                  <span className="row-copy">
                    <strong>{appointmentLabel(a)}</strong>
                    <small>
                      {a.what || "Appointment"} · {call.plan.contactName}
                    </small>
                  </span>
                  <Icon name="chevron" />
                </button>
              ))}
            </section>
            <p className="section-label">RECENT CALLS</p>
          </>
        )}
        {!populated && !live && waiting.length === 0 ? (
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
                  <CallRow
                    name={call.plan.contactName}
                    line={outcome.line}
                    pill={outcome.pill}
                    day={dayLabel(call.finishedAt)}
                    open={() => openCall(call.id)}
                    retry={retry && (() => retry(call))}
                    key={call.id}
                  />
                );
              })}
              {showSamples &&
                sampleRows.map(([name, outcome, status, kind]) => (
                  <CallRow
                    name={name}
                    line={outcome}
                    pill={status}
                    day={kind === "done" ? "09:58" : "12 Oct"}
                    open={() => openSample(kind)}
                    retry={retry && (() => retry(null))}
                    key={name}
                  />
                ))}
            </section>
          )
        )}
      </main>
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
  from,
  noCallsLeft = false,
  onKeep,
  sample,
}: {
  plan: Plan;
  userName: string;
  onClose: () => void;
  onCall: () => void;
  onEdit?: (showErrors: boolean) => void;
  callBusy: boolean;
  // Set when Doch can't call right now, e.g. "Mon 4 Jan at 8:00". The plan is kept on Calls instead.
  from?: string | null;
  noCallsLeft?: boolean;
  onKeep?: () => void;
  // The sample call: nobody is dialled. The visitor can tap the fallback, or change the rest by talking.
  sample?: { setFallback: (value: Plan["ifNotPossible"]) => void; change?: () => void };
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
      onEdit?.(true);
      return;
    }
    if (from && onKeep) onKeep();
    else onCall();
  }
  return (
    <div className="overlay">
      <button className="sheet-backdrop" type="button" aria-label="Close plan" onClick={onClose} />
      <section className="sheet plan-sheet" role="dialog" aria-modal="true" aria-label="Here's the plan">
        <div className="grabber" />
        <h2>Here&apos;s the plan</h2>
        <div className="sheet-scroll">
          {(noCallsLeft || from) && (
            <div className="call-notice" role="status">
              <strong>{noCallsLeft ? "You've used your test calls" : from === "later" ? "Doch can't call right now" : `Doch can call from ${from}`}</strong>
              <p>{noCallsLeft ? "Thanks for trying Doch!" : "Keep this plan and it waits on Calls until then."}</p>
            </div>
          )}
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
              <strong>{plan.connection || (plan.personal ? "Someone you know" : "First contact")}</strong>
            </p>
            <p>
              <span>Reason</span>
              <strong className={plan.goal ? "" : "missing"}>{plan.goal || "Not set"}</strong>
            </p>
            {plan.callType === "information" && !plan.times ? (
              <p>
                <span>Times</span>
                <strong>None. You only want information, so Doch won&apos;t book anything on its own. If they offer an appointment, it asks you first.</strong>
              </p>
            ) : (
              <>
                <p>
                  <span>Can agree to</span>
                  <strong className={plan.times ? "" : "missing"}>{plan.times || "Nothing, Doch will check with you"}</strong>
                  {errors.times && <small className="why-note date-problem" role="alert">{errors.times}</small>}
                  {!sample && plan.times && !errors.times && plan.ifNotPossible !== "earliest" && <small className="why-note">Only the times you gave. Anything else, Doch asks you first.</small>}
                </p>
                {sample ? (
                  <div className="fallback-row" role="radiogroup" aria-label="If those times are full">
                    <span>If those times are full</span>
                    <div>
                      {(
                        [
                          ["check", "Check with me"],
                          ["earliest", "Book another day"],
                        ] as const
                      ).map(([value, text]) => (
                        <button type="button" role="radio" aria-checked={plan.ifNotPossible === value} onClick={() => sample.setFallback(value)} key={value}>
                          {text}
                        </button>
                      ))}
                    </div>
                    <small>{plan.ifNotPossible === "earliest" ? "Doch can book a different day, at the same time of day." : "Doch asks you before booking anything else."}</small>
                  </div>
                ) : (
                  <p>
                    <span>If those times are full</span>
                    <strong>{plan.ifNotPossible !== "earliest" ? "Doch checks with you first" : plan.personal ? "Doch can agree to something else" : "Doch can book another day, at a similar time of day"}</strong>
                  </p>
                )}
              </>
            )}
            <p>
              <span>If they ask why you&apos;re not calling</span>
              <strong>{proxyLabelFor(plan)}</strong>
            </p>
            {plan.secrets && (
              <p>
                <span>Won&apos;t mention</span>
                <strong>{plan.secrets}</strong>
              </p>
            )}
            {!plan.personal && <p className="full-note">Doch calls Mon to Fri, 8:00 to 18:00. Times marked &quot;ask if possible&quot; are only asked about.</p>}
          </div>
          <p className="section-label">WHAT DOCH WILL SAY FIRST</p>
          <div className="list-section opening-copy">
            <em>“{firstLine(userName, stripArticle(plan.germanName || plan.contactName) || "…")}”</em>
            <p>Hello. Am I speaking to {plan.contactName || "you"}? Yes. I&apos;m {userName}&apos;s digital voice assistant, calling {plan.contactName || "you"}. May I ask a quick question?</p>
            <small>
              It first checks who picked up (“Spreche ich mit …?”), then says it is a digital voice assistant and ends on one easy
              question (“{EASY_QUESTION}”), waits for their yes, then asks yours. If the greeting already named the business, it skips the check. If they name a different business, it apologises and hangs up. If they don&apos;t want to talk to an AI, it says
              goodbye. If it hears a queue recording, it waits for a person. Speaks German. Switches to English only if they ask.
            </small>
          </div>
          <p className="section-label">WHAT DOCH WILL SHARE</p>
          <div className="list-section setting-list">
            <ToggleRow label="Details" note={plan.facts || "Nothing beyond your name"} locked />
            <ToggleRow label="Mobile number" note="Shown as caller ID" locked />
            <p className="full-note">Never shared: date of birth, insurance number or bank details.</p>
          </div>
          <p className="sheet-note">If they ask for anything else, Doch pauses and asks you, and tells you why. After the call, the report explains each choice it made.</p>
        </div>
        <div className="sheet-actions">
          {busyNote && (
            <p className="action-error" role="alert">
              A call is already running. Wait for it to end first.
            </p>
          )}
          <PrimaryButton onClick={makeTheCall} disabled={noCallsLeft}>{sample ? "Start the sample call" : from ? "Keep for later" : "Make the call"}</PrimaryButton>
          {sample ? (
            <>
              {sample.change && (
                <button className="text-link" type="button" onClick={sample.change}>
                  Change something with Doch
                </button>
              )}
              <p className="supporting sample-note">It&apos;s a simulation. Nobody gets called.</p>
            </>
          ) : (
            <button className="text-link" type="button" onClick={() => onEdit?.(false)}>
              Change something
            </button>
          )}
        </div>
      </section>
    </div>
  );
}

// who: how Doch introduces the user, e.g. "Frau Malone", for the German line under each reason.
export function EditPlanSheet({ plan, who, close, save, showErrors }: { plan: Plan; who: string; close: () => void; save: (plan: Plan) => void; showErrors: boolean }) {
  const [draft, setDraft] = useState(plan);
  const container = useRef<HTMLDivElement>(null);
  const errors = planErrors(draft);
  const v = useValidation(errors, {
    contactName: !draft.contactName.trim(),
    phone: !parsePhone(draft.phone).digits,
    germanName: !draft.germanName.trim(),
    goal: !draft.goal.trim(),
    times: false,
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
            placeholder="Hausverwaltung Müller"
            hint="Doch says this word for word, with no der, die or das: “Bin ich richtig bei …?”"
            error={v.show("germanName") ? errors.germanName : null}
            onBlur={v.blur("germanName")}
          />
          <div className="field choice-field" role="radiogroup" aria-label="Who you're calling">
            <span className="field-label">Who you&apos;re calling</span>
            {(
              [
                [false, "A business"],
                [true, "Someone I know"],
              ] as const
            ).map(([value, text]) => (
              <label className="radio-row" key={text}>
                <input type="radio" name="contact-kind" checked={draft.personal === value} onChange={() => setDraft((d) => ({ ...d, personal: value }))} />
                <span>{text}</span>
              </label>
            ))}
          </div>
          <TextField label="Your connection (optional)" value={draft.connection} onChange={set("connection")} placeholder={draft.personal ? "Husband, Friend, Sister" : "Tenant at …, Patient, Customer"} hint="Leave empty if it's the first contact." />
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
          <TextField label="Times you can do (optional)" value={draft.times} onChange={set("times")} placeholder="Weekday mornings 8 to 12" hint="Empty means Doch checks any time with you." error={v.show("times") ? errors.times : null} onBlur={v.blur("times")} />
          <TextField label="Doch won't mention (optional)" value={draft.secrets} onChange={set("secrets")} placeholder="The surprise" hint="Doch never says or hints at this on the call." />
          <div className="field choice-field" role="radiogroup" aria-label="If those times are full">
            <span className="field-label">If those times are full</span>
            {(
              [
                ["check", "Check with me first"],
                ["earliest", draft.personal ? "Agree to something else" : "Book another day, at a similar time of day"],
              ] as const
            ).map(([value, text]) => (
              <label className="radio-row" key={value}>
                <input type="radio" name="if-not-possible" checked={draft.ifNotPossible === value} onChange={() => setDraft((d) => ({ ...d, ifNotPossible: value }))} />
                <span>{text}</span>
              </label>
            ))}
          </div>
          <ChoiceField
            label="If they ask why you're not calling yourself"
            name="proxy"
            options={proxyOptions(who)}
            value={draft.proxyChoice}
            onChange={(value) => setDraft((d) => ({ ...d, proxyChoice: value }))}
            other={draft.proxyOther}
            onOtherChange={set("proxyOther")}
            otherValue="other"
            otherPlaceholder="Other reason (optional)"
            error={v.show("proxyOther") ? errors.proxyOther : null}
          />
        </div>
        <PrimaryButton onClick={() => v.submit(container.current, () => save({ ...draft, contactName: draft.contactName.trim(), germanName: stripArticle(draft.germanName) }))}>Save</PrimaryButton>
      </div>
    </SheetFrame>
  );
}

/* ---------- Reports ---------- */

const sampleReportContent: Record<SampleReportKind, { title: string; line: string; chip?: string }> = {
  done: { title: "Technician booked", line: "Thu 15 Oct, 10:00", chip: "Done" },
  prescription: { title: "Prescription is ready", line: "It's on your health card. Any pharmacy can read it.", chip: "Done" },
  "no-answer": { title: "No one picked up", line: "Doch let it ring for 45 seconds. Nothing was shared.", chip: "No answer" },
  declined: { title: "They didn't want to talk to an AI", line: "Doch said goodbye politely. Here's their number if you want to call yourself.", chip: "Didn't want an AI" },
  "hung-up": { title: "The call ended early", line: "They hung up after 0:38. Doch got as far as explaining the request.", chip: "Hung up" },
  "follow-up": { title: "Invoice on its way", line: "They'll email the invoice by Friday.", chip: "Follow up" },
};

// userName and email: the person using the app, so the samples never show someone else's details.
export function SampleReport({ kind, userName, email, done, again }: { kind: SampleReportKind; userName: string; email: string; done: () => void; again: () => void }) {
  const content = sampleReportContent[kind];
  const line = kind === "follow-up" && email ? `They'll email the invoice to ${email} by Friday.` : content.line;
  const detailed = kind === "done";
  return (
    <Shell>
      <main className="screen-scroll report-scroll">
        <ReportTopBar done={done} />
        <PageTitle>{content.title}</PageTitle>
        <div className="outcome-meta">
          <p>{line}</p>
          {content.chip && content.chip !== "Done" && <StatusPill>{content.chip}</StatusPill>}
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
        {kind === "prescription" && (
          <>
            <p className="section-label">WHAT THEY TOLD YOU</p>
            <div className="list-section report-group">
              <p>Your prescription is on your health card. Any pharmacy can read it, so you don&apos;t need a paper copy.</p>
            </div>
          </>
        )}
        {(detailed || kind === "declined" || kind === "prescription") && (
          <>
            <p className="section-label">WHAT WAS SHARED</p>
            <div className="list-section report-group simple-rows">
              <p>
                <span>Name</span>
                <strong>{userName || "Your name"}</strong>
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
      {kind !== "declined" && kind !== "follow-up" && kind !== "prescription" && (
        <div className="report-action">
          <button className="secondary-button" type="button" onClick={again}>
            {kind === "no-answer" ? "Try again" : "Call again"}
          </button>
        </div>
      )}
    </Shell>
  );
}

// Back on the left, Done on the right, as in iOS (23 Oct). Both go back to Calls.
function ReportTopBar({ done }: { done: () => void }) {
  return (
    <div className="report-topbar">
      <BackButton onClick={done} />
      <button className="text-link done-link" type="button" onClick={done}>
        Done
      </button>
    </div>
  );
}

const reportTitle: Record<FinishedCall["endReason"], string> = {
  completed: "Call finished",
  "no-answer": "No one picked up",
  busy: "The line was busy",
  cancelled: "Call cancelled",
  failed: "The call didn't go through",
  error: "The call didn't go through",
  closed: pickupReport.closed.title,
  "phone-menu": pickupReport["phone-menu"].title,
  "queue-timeout": pickupReport["queue-timeout"].title,
};

function ReportList({ items }: { items: string[] }) {
  return (
    <div className="list-section report-group">
      {items.map((item, i) => (
        <p key={i}>{item}</p>
      ))}
    </div>
  );
}

function appointmentLabel(a: { date: string; time: string }) {
  const d = new Date(`${a.date}T${a.time || "00:00"}:00`);
  if (Number.isNaN(d.getTime())) return `${a.date} ${a.time}`.trim();
  const day = d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
  return a.time ? `${day}, ${a.time}` : day;
}

// A calendar file the user can open to add the appointment (works with Apple, Google and Outlook calendars).
function calendarLink(a: { date: string; time: string; what: string }, place: string) {
  const start = new Date(`${a.date}T${a.time || "09:00"}:00`);
  if (Number.isNaN(start.getTime())) return null;
  const end = new Date(start.getTime() + 60 * 60_000);
  const stamp = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const ics = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Doch//EN",
    "BEGIN:VEVENT",
    `UID:${stamp(start)}-${Math.random().toString(36).slice(2)}@doch`,
    `DTSTAMP:${stamp(new Date())}`,
    `DTSTART:${stamp(start)}`,
    `DTEND:${stamp(end)}`,
    `SUMMARY:${(a.what || "Appointment").replace(/[,;\n]/g, " ")}`,
    `LOCATION:${place.replace(/[,;\n]/g, " ")}`,
    "DESCRIPTION:Booked by Doch",
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");
  return `data:text/calendar;charset=utf-8,${encodeURIComponent(ics)}`;
}

// Headlines for calls that didn't get anywhere. Fixed copy from call data, never the model's words (fix 5).
const stageReport: Record<Exclude<CallStage, "reached">, { title: string; line: string; pill: string }> = {
  intro: { title: "They hung up during the introduction", line: "They ended the call before answering. They didn't say why.", pill: "Hung up" },
  "declined-ai": { title: "They didn't want to talk to an AI", line: "Doch said goodbye politely.", pill: "Declined" },
  "declined-recording": { title: "They didn't want the call recorded", line: "Doch said goodbye politely.", pill: "Declined" },
  "no-outcome": { title: "They hung up before anything was agreed", line: "They ended the call. They didn't say why.", pill: "Hung up" },
};

function stuckStage(call: FinishedCall): Exclude<CallStage, "reached"> | null {
  const stage = call.endReason === "completed" ? call.summary?.stage : undefined;
  return stage && stage !== "reached" ? stage : null;
}

// Fix 6: show "If they call back" when a person may have seen the call and the job isn't done.
// Not after a closed message, keypad menu or queue (only a machine answered), and not when it's done.
function mayCallBack(call: FinishedCall): boolean {
  if (call.endReason === "no-answer") return true;
  if (call.endReason !== "completed" || !call.summary) return false;
  return stuckStage(call) !== null || call.summary.outcome === "follow-up";
}

function CallbackCard({ goal, userName }: { goal: string; userName: string }) {
  const [german, setGerman] = useState<string | null>(null);
  useEffect(() => {
    if (!goal) return;
    let live = true;
    fetch("/api/callback-line", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ goal }) })
      .then((r) => r.json())
      .then((d: { german?: string }) => live && d.german && setGerman(d.german))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [goal]);
  return (
    <>
      <p className="section-label">IF THEY CALL BACK</p>
      <div className="list-section report-group callback-card">
        <p>They can see your number and may call you back. It will likely be in German. You can say:</p>
        <p className="callback-line" lang="de">
          &ldquo;Hallo, hier ist {userName || "…"}. Sie haben mich angerufen? Entschuldigung, ich spreche kaum Deutsch. Sprechen Sie Englisch?&rdquo;
        </p>
        {goal && (
          <>
            <p className="callback-label">What Doch wanted to ask:</p>
            {german ? (
              <p className="callback-line" lang="de">&ldquo;{german}&rdquo;</p>
            ) : (
              <p className="callback-line muted">{goal}</p>
            )}
          </>
        )}
      </div>
    </>
  );
}

export function CallReport({
  call,
  userName,
  done,
  again,
  retrySummary,
  sample,
}: {
  call: FinishedCall;
  userName: string;
  done: () => void;
  again: () => void;
  retrySummary: () => void;
  sample?: { realCallLabel: string; makeRealCall: () => void }; // the scripted sample call
}) {
  const [showTranscript, setShowTranscript] = useState(false);
  const talked = call.endReason === "completed";
  const summary = talked ? call.summary : undefined;
  const writing = talked && call.summaryState === "pending";
  const stuck = stuckStage(call);
  const information = call.plan.callType === "information";
  const answers = call.timeline.filter((i): i is QuestionItem => i.kind === "question");
  const lines = call.timeline.filter((i) => i.kind === "line" && i.final);
  // Prefer ElevenLabs' record: it follows the call into English and doesn't drop lines.
  const record = call.record ?? [];
  const title = stuck ? stageReport[stuck].title : summary ? summary.headline : reportTitle[call.endReason];
  const meta = stuck
    ? stageReport[stuck].line
    : summary
      ? summary.detail || `With ${call.plan.contactName}`
      : talked
        ? `With ${call.plan.contactName} · ${formatTime(call.durationSec)}`
        : call.endReason === "failed" || call.endReason === "error"
          ? call.error || "Nothing was shared."
          : call.endReason === "closed" || call.endReason === "phone-menu" || call.endReason === "queue-timeout"
            ? pickupReport[call.endReason].line
            : "Nothing was shared.";

  const agreed = summary?.agreed ?? [];
  const learned = summary?.learned ?? [];
  const agreedSection = agreed.length > 0 && (
    <>
      <p className="section-label">WHAT WAS AGREED</p>
      <ReportList items={agreed} />
    </>
  );
  const learnedSection = learned.length > 0 && (
    <>
      <p className="section-label">WHAT THEY TOLD YOU</p>
      <ReportList items={learned} />
    </>
  );
  // Doch always says the user's name in its opening, so it's always shared once the call connected.
  const shared = summary ? (summary.shared.some((s) => /name/i.test(s)) ? summary.shared : ["Your name", ...summary.shared]) : [];
  const declined = stuck === "declined-ai" || stuck === "declined-recording";
  // Calling straight back after a hang-up or a missed call can look like spam.
  const spamNote = stuck !== null || call.endReason === "no-answer" || call.endReason === "busy";

  return (
    <Shell>
      <main className="screen-scroll report-scroll">
        <ReportTopBar done={done} />
        <PageTitle>{title}</PageTitle>
        <div className="outcome-meta">
          <p>{meta}</p>
          {!["Done", "Finished"].includes(callOutcome(call).pill) && <StatusPill>{callOutcome(call).pill}</StatusPill>}
        </div>
        {!sample && mayCallBack(call) && <CallbackCard goal={call.plan.goal} userName={userName} />}
        {summary?.appointment && !stuck && (
          <div className="list-section appointment-card">
            <span>
              <small>APPOINTMENT</small>
              <strong>{appointmentLabel(summary.appointment)}</strong>
              <em>{summary.appointment.what}</em>
            </span>
            {!sample && calendarLink(summary.appointment, call.plan.contactName) && (
              <a className="text-link" href={calendarLink(summary.appointment, call.plan.contactName)!} download="doch-appointment.ics">
                Add to calendar
              </a>
            )}
          </div>
        )}
        {talked && (
          <>
            {writing ? (
              <>
                <p className="section-label">SUMMARY</p>
                <div className="list-section report-group muted writing-row">
                  <span className="pulse-dot" />
                  <p>Writing the summary from the call…</p>
                </div>
              </>
            ) : summary ? (
              !stuck &&
              (agreed.length === 0 && learned.length === 0 ? (
                <>
                  <p className="section-label">WHAT WAS AGREED</p>
                  <div className="list-section report-group muted">
                    <p>Nothing was agreed on this call.</p>
                  </div>
                </>
              ) : information ? (
                <>
                  {learnedSection}
                  {agreedSection}
                </>
              ) : (
                <>
                  {agreedSection}
                  {learnedSection}
                </>
              ))
            ) : (
              <>
                <p className="section-label">SUMMARY</p>
                <div className="list-section report-group muted">
                  <p>Couldn&apos;t write the summary. Everything that was said is in the transcript below.</p>
                  <button className="text-link inline-link" type="button" onClick={retrySummary}>
                    Try again
                  </button>
                </div>
              </>
            )}
            {summary && !stuck && summary.nextSteps.length > 0 && (
              <>
                <p className="section-label">WHAT HAPPENS NEXT</p>
                <ReportList items={summary.nextSteps} />
              </>
            )}
            <p className="section-label">WHAT DOCH SHARED</p>
            <div className="list-section report-group simple-rows">
              {summary ? (
                shared.map((item, i) => (
                  <p key={i}>
                    <span className="shared-item">{item}</span>
                  </p>
                ))
              ) : (
                <p>
                  <span>Allowed</span>
                  <strong>{call.plan.facts || "Your name"}</strong>
                </p>
              )}
              <p>
                <span>Your mobile number</span>
                <strong>As caller ID</strong>
              </p>
            </div>
          </>
        )}
        {(summary?.decisions?.length ?? 0) > 0 && (
          <>
            <p className="section-label">WHY DOCH DID WHAT IT DID</p>
            <div className="list-section report-group">
              {summary!.decisions.map((d, i) => (
                <p className="decision-row" key={i}>
                  <strong>{d.what}</strong>
                  <small>{d.why}</small>
                </p>
              ))}
            </div>
          </>
        )}
        {answers.length > 0 && (
          <>
            <p className="section-label">YOUR ANSWERS DURING THE CALL</p>
            <ReportList items={answers.map((q) => `${q.questionEn} → ${q.state === "answered" && q.answer ? q.answer : "No answer (Doch said you'd get back to them)"}${q.why ? `. Asked because: ${q.why}` : ""}`)} />
          </>
        )}
        {talked && call.noRecording && (
          <>
            <p className="section-label">TRANSCRIPT</p>
            <p className="footer-copy">
              {call.plan.contactName} asked not to be recorded, so Doch kept no transcript or audio of this call. This report is
              Doch&apos;s written summary only.
            </p>
          </>
        )}
        {talked && !call.noRecording && (
          <>
            <p className="section-label">TRANSCRIPT</p>
            <button className={`list-section disclosure-row ${showTranscript ? "open" : ""}`} type="button" onClick={() => setShowTranscript((v) => !v)} aria-expanded={showTranscript}>
              <span>{showTranscript ? "Hide transcript" : `Show full transcript (${record.length || lines.length} lines)`}</span>
              <Icon name="chevron" />
            </button>
            {showTranscript && (
              <div className="list-section transcript-list">
                {record.length > 0 ? (
                  record.map((l, i) => (
                    <div className={`caption-line ${l.speaker === "doch" ? "doch" : ""}`} key={i}>
                      <small>{l.speaker === "doch" ? "Doch" : call.plan.contactName}</small>
                      <p>{l.english ?? l.text}</p>
                      {l.english && <p className="german">{l.text}</p>}
                    </div>
                  ))
                ) : (
                  <Transcript state={call} businessLabel={call.plan.contactName} />
                )}
              </div>
            )}
            {sample ? null : record.length > 0 ? (
              summary && <p className="footer-copy">Summary written by AI from the call. The transcript is what Doch heard, and some lines may be misheard.</p>
            ) : (
              <p className="footer-copy">This transcript is from the live captions, which can mishear short answers like &ldquo;Ja&rdquo; or &ldquo;Genau&rdquo;.{summary ? " The summary was written from it." : ""}</p>
            )}
          </>
        )}
        {sample && <p className="test-note">This was a simulated call. The practice and the appointment are made up, and nobody was called.</p>}
        {spamNote && !declined && <div className="report-note-space" aria-hidden="true" />}
      </main>
      {sample ? (
        <div className="report-action sample-actions">
          <PrimaryButton onClick={sample.makeRealCall}>{sample.realCallLabel}</PrimaryButton>
          <button className="text-link" type="button" onClick={again}>
            Try it again
          </button>
        </div>
      ) : !declined && (
        <div className="report-action">
          <button className="secondary-button" type="button" onClick={again}>
            {talked ? "Call again" : "Try again"}
          </button>
          {spamNote && <p className="supporting report-spam-note">Calling straight back can look like spam. Try again later today.</p>}
        </div>
      )}
    </Shell>
  );
}

/* ---------- Contacts ---------- */

export type ContactInfo = {
  name: string;
  phone: string; // "+49…"
  group: string;
  connection: string; // e.g. "Tenant at Beispielstraße 12", empty for a first contact
  german: string; // what Doch says, word for word, never with an article
  sample?: boolean; // made-up number, never copied into a plan
};

export const sampleContacts: ContactInfo[] = [
  { name: "Hausverwaltung Müller", phone: "+49301234567", group: "Home", connection: "Tenant at Beispielstraße 12", german: "Hausverwaltung Müller", sample: true },
  { name: "Praxis Dr. Yilmaz", phone: "+49309876543", group: "Health", connection: "Patient", german: "Praxis Dr. Yilmaz", sample: true },
  { name: "Zahnarzt Praxis Nord", phone: "+49305550199", group: "Health", connection: "Patient", german: "Zahnarzt Praxis Nord", sample: true },
  { name: "Saal Digital", phone: "+498966056700", group: "Other", connection: "Customer", german: "Saal Digital", sample: true },
];

export function Contacts({ contacts, lastCalls, navigate, openAdd, openDetail }: { contacts: ContactInfo[]; lastCalls: Record<string, number>; navigate: (screen: MainScreen) => void; openAdd: () => void; openDetail: (contact: ContactInfo) => void }) {
  return (
    <Shell current="contacts" navigate={navigate}>
      <main className="screen-scroll">
        <PageTitle
          action={
            <button className="title-add" type="button" onClick={openAdd} aria-label="Add contact">
              <Icon name="add" />
            </button>
          }
        >
          Contacts
        </PageTitle>
        {contacts.length === 0 && (
          <div className="calls-empty">
            <h2>No contacts yet</h2>
            <p>People you add or call show up here.</p>
            <PrimaryButton onClick={openAdd}>+ New contact</PrimaryButton>
          </div>
        )}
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
                      <small>{contact.sample ? "12 Oct" : lastCalls[contact.name] ? dayLabel(lastCalls[contact.name]) : "New"}</small>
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

export function ContactDetailSheet({ contact, close, call, edit }: { contact: ContactInfo; close: () => void; call: () => void; edit?: () => void }) {
  return (
    <SheetFrame
      title={contact.name}
      close={close}
      className="contact-detail-sheet"
      action={
        edit && !contact.sample ? (
          <button className="text-link sheet-edit" type="button" onClick={edit}>
            Edit
          </button>
        ) : undefined
      }
    >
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
          <small>Used in German: “Bin ich richtig bei {contact.german}?”</small>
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

// Your connection to a contact. Optional: empty means it's the first contact.
const CONNECTIONS = ["Tenant", "Patient", "Customer", "Someone I know", "Other"] as const;
type ConnectionChoice = (typeof CONNECTIONS)[number];

// Tenant goes in Home, Patient in Health, everything else in Other.
export function groupFor(connection: string) {
  if (/^tenant/i.test(connection)) return "Home";
  if (/^patient/i.test(connection)) return "Health";
  return "Other";
}

function ConnectionField({ value, onChange, other, onOther }: { value: ConnectionChoice | ""; onChange: (v: ConnectionChoice | "") => void; other: string; onOther: (v: string) => void }) {
  const hint = value === "Other" ? "A word or two, like Member, Student or Parent." : value ? "Doch uses this on the call." : "Skip it if it's the first contact.";
  return (
    <div className="field connection-field" role="radiogroup" aria-label="Your connection">
      <span className="field-label">Your connection (optional)</span>
      <div className="connection-chips">
        {CONNECTIONS.map((c) => (
          <button key={c} type="button" role="radio" aria-checked={value === c} className={value === c ? "selected" : ""} onClick={() => onChange(value === c ? "" : c)}>
            {c}
          </button>
        ))}
      </div>
      {value === "Other" && (
        <input className="other-input active" value={other} onChange={(e) => onOther(e.target.value)} maxLength={40} placeholder="Member" aria-label="Your connection" autoFocus />
      )}
      <small className="field-hint">{hint}</small>
    </div>
  );
}

// Add contact, or Edit contact when an existing contact is passed in.
export function AddContactSheet({ close, save, initial, remove }: { close: () => void; save: (contact: ContactInfo) => void; initial?: ContactInfo; remove?: () => void }) {
  const known = initial ? (CONNECTIONS as readonly string[]).includes(initial.connection) : false;
  const [name, setName] = useState(initial?.name ?? "");
  const [phone, setPhone] = useState(initial?.phone || "+49");
  const [germanName, setGermanName] = useState(initial?.german ?? "");
  const [germanTouched, setGermanTouched] = useState(!!initial && initial.german !== initial.name);
  const [confirmDelete, setConfirmDelete] = useState(false);
  // The German name follows the Name field. It only opens up for editing if the spoken form differs.
  const [editGerman, setEditGerman] = useState(false);
  const [connection, setConnection] = useState<ConnectionChoice | "">(!initial?.connection ? "" : known ? (initial.connection as ConnectionChoice) : "Other");
  const [otherText, setOtherText] = useState(initial?.connection && !known ? initial.connection : "");
  const container = useRef<HTMLDivElement>(null);
  const errors = {
    name: requiredError(name, "Add a name for this contact."),
    phone: phoneError(phone, "call"),
    german: requiredError(germanName, "Add how Doch should say the name in German."),
  };
  const v = useValidation(errors, { name: !name.trim(), phone: !parsePhone(phone).digits, german: !germanName.trim() });
  return (
    <SheetFrame title={initial ? "Edit contact" : "Add contact"} close={close}>
      <div ref={container}>
        <div className="form-section compact">
          <TextField
            label="Name"
            placeholder="Business or person"
            value={name}
            onChange={(value) => {
              setName(value);
              if (!germanTouched) setGermanName(value.trim());
            }}
            error={v.show("name") ? errors.name : null}
            onBlur={v.blur("name")}
            autoFocus
          />
          <PhoneField
            label="Phone"
            value={phone}
            onChange={setPhone}
            error={v.show("phone") ? errors.phone : null}
            onBlur={v.blur("phone")}
            placeholder="30 12345678"
            hint="German numbers only."
          />
          {editGerman || (name.trim() && v.show("german") && errors.german) ? (
            <TextField
              label="How Doch says it (German)"
              value={germanName}
              onChange={(value) => {
                setGermanTouched(true);
                setGermanName(value);
              }}
              placeholder="Praxis Dr. Atmaca"
              hint="Just the name, with no der, die or das. Doch says it word for word."
              error={v.show("german") ? errors.german : null}
              onBlur={v.blur("german")}
            />
          ) : (
            germanName.trim() && (
              <p className="spoken-name">
                Doch will say: <strong>{stripArticle(germanName)}</strong>{" "}
                <button className="text-link" type="button" onClick={() => setEditGerman(true)}>
                  Change
                </button>
              </p>
            )
          )}
          <ConnectionField value={connection} onChange={setConnection} other={otherText} onOther={setOtherText} />
        </div>
        <PrimaryButton
          onClick={() =>
            v.submit(container.current, () => {
              const said = connection === "Other" ? otherText.trim() : connection;
              save({ name: name.trim(), phone, group: groupFor(said), connection: said, german: stripArticle(germanName) });
            })
          }
        >
          {initial ? "Save changes" : "Save contact"}
        </PrimaryButton>
        {remove &&
          (confirmDelete ? (
            <div className="delete-confirm" role="alert">
              <p>Delete {initial?.name}? Your past calls and reports stay.</p>
              <div>
                <button className="text-link" type="button" onClick={() => setConfirmDelete(false)}>
                  Keep
                </button>
                <button className="text-link danger-link" type="button" onClick={remove}>
                  Delete
                </button>
              </div>
            </div>
          ) : (
            <button className="text-link danger-link delete-contact" type="button" onClick={() => setConfirmDelete(true)}>
              Delete contact
            </button>
          ))}
      </div>
    </SheetFrame>
  );
}

/* ---------- Profile ---------- */

// Change one thing about yourself without running the whole setup again.
function EditDetailsSheet({ what, profile, close, save }: { what: "name" | "address" | "email"; profile: Profile; close: () => void; save: (change: Partial<Profile>) => void }) {
  const split = splitFullName(profile.fullName);
  const [firstName, setFirstName] = useState(profile.firstName ?? split.firstName);
  const [surname, setSurname] = useState(profile.surname ?? split.surname);
  const [email, setEmail] = useState(profile.email);
  const [address, setAddress] = useState(profile.address);
  const container = useRef<HTMLDivElement>(null);
  const errors = {
    firstName: what === "name" ? requiredError(firstName, "Add your first name.") : null,
    surname: what === "name" ? requiredError(surname, "Add your surname. Doch uses it when it calls.") : null,
    email: what === "email" ? emailError(email) : null,
    postcode: what === "address" ? postcodeError(address.postcode) : null,
  };
  const v = useValidation(errors, { firstName: !firstName.trim(), surname: !surname.trim(), email: !email.trim(), postcode: !address.postcode });
  const setPart = (key: keyof Profile["address"]) => (value: string) => setAddress((a) => ({ ...a, [key]: value }));
  const change = (): Partial<Profile> =>
    what === "name"
      ? { firstName: firstName.trim(), surname: surname.trim(), fullName: joinName(firstName, surname) }
      : what === "email"
        ? { email: email.trim() }
        : { address: { street: address.street.trim(), part: address.part.trim(), floor: address.floor.trim(), postcode: address.postcode, city: address.city.trim() } };
  return (
    <SheetFrame title={what === "name" ? "Your name" : what === "email" ? "Your email" : "Your address"} close={close}>
      <div ref={container}>
        <div className="form-section compact">
          {what === "name" && (
            <>
              <TextField label="First name" value={firstName} onChange={setFirstName} autoComplete="given-name" error={v.show("firstName") ? errors.firstName : null} onBlur={v.blur("firstName")} />
              <TextField label="Surname" value={surname} onChange={setSurname} autoComplete="family-name" hint={surnameHint} error={v.show("surname") ? errors.surname : null} onBlur={v.blur("surname")} />
            </>
          )}
          {what === "email" && <TextField label="Email" value={email} onChange={setEmail} type="email" inputMode="email" autoComplete="email" error={v.show("email") ? errors.email : null} onBlur={v.blur("email")} />}
          {what === "address" && (
            <>
              <TextField label="Street and number" value={address.street} onChange={setPart("street")} autoComplete="street-address" hint="Doch only says it when a call needs it." />
              <TextField label="Building part (optional)" value={address.part} onChange={setPart("part")} placeholder="e.g. Hinterhaus" />
              <div className="field-pair">
                <TextField label="Floor (optional)" value={address.floor} onChange={setPart("floor")} placeholder="e.g. 2. OG" />
                <TextField label="Postcode" value={address.postcode} onChange={setPart("postcode")} digitsOnly maxLength={5} autoComplete="postal-code" error={v.show("postcode") ? errors.postcode : null} onBlur={v.blur("postcode")} />
              </div>
              <TextField label="City" value={address.city} onChange={setPart("city")} />
            </>
          )}
        </div>
        <PrimaryButton onClick={() => v.submit(container.current, () => save(change()))}>Save</PrimaryButton>
      </div>
    </SheetFrame>
  );
}

function ProfileRow({ label, value, note, edit }: { label: string; value: string; note: string; edit: () => void }) {
  return (
    <button className="profile-row" type="button" onClick={edit}>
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
  updateProfile,
  navigate,
  showSamples,
  setShowSamples,
  restartSetup,
}: {
  profile: Profile;
  updateProfile: (change: Partial<Profile>) => void;
  navigate: (screen: MainScreen) => void;
  showSamples: boolean;
  setShowSamples: (value: boolean) => void;
  restartSetup: () => void;
}) {
  const [editing, setEditing] = useState<"name" | "address" | "email" | null>(null);
  return (
    <Shell current="profile" navigate={navigate}>
      <main className="screen-scroll">
        <PageTitle>About you</PageTitle>
        <div className="list-section profile-list">
          <ProfileRow label="Name" value={profile.fullName || "Not set"} note="all calls" edit={() => setEditing("name")} />
          <ProfileRow label="Address" value={profile.address.street || profile.address.postcode ? formatAddress(profile.address) : "not saved"} note="shared only when you allow it" edit={() => setEditing("address")} />
          <button className="profile-row mobile-row" type="button" onClick={restartSetup}>
            <strong>Mobile</strong>
            <span>
              <b>
                {formatPhone(profile.mobile) || "Not set"} <StatusPill>{profile.verified ? "Verified" : "Not verified"}</StatusPill>
              </b>
              <small>
                {profile.verified ? "Shown as caller ID" : "Needed before Doch can call"} · <u>{profile.verified ? "Re-verify" : "Verify"}</u>
              </small>
            </span>
            <Icon name="chevron" />
          </button>
          <ProfileRow label="Email" value={profile.email} note="for confirmations" edit={() => setEditing("email")} />
          <div className="profile-row">
            <strong>Date of birth</strong>
            <span>
              <b>never shared</b>
              <small>Doch won&apos;t say it on a call</small>
            </span>
          </div>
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
        <p className="section-label">HOW DOCH INTRODUCES YOU</p>
        <div className="form-section compact">
          <IntroChoice
            firstName={profile.firstName ?? splitFullName(profile.fullName).firstName}
            surname={profile.surname ?? splitFullName(profile.fullName).surname}
            value={profile.salutation ?? ""}
            onChange={(value) => updateProfile({ salutation: value })}
            name="profile-intro"
          />
        </div>
        {!profile.salutation && <p className="footer-copy proxy-note">Not set yet, so Doch says your full name.</p>}
        <p className="section-label">IF THEY ASK WHY YOU&apos;RE NOT CALLING</p>
        <div className="form-section compact">
          <ChoiceField
            label="Doch can say"
            name="profile-proxy"
            options={proxyOptions(introName(profile))}
            value={profile.proxyChoice ?? ""}
            onChange={(value) => updateProfile({ proxyChoice: value })}
            other={profile.proxyOther ?? ""}
            onOtherChange={(text) => updateProfile({ proxyOther: text })}
            otherValue="other"
            otherPlaceholder="Something else, in your words"
          />
        </div>
        <p className="footer-copy proxy-note">{profile.proxyChoice ? "Your default for new calls. Doch only says it if they ask, and you can change it on any plan." : "Not set yet, so Doch won't give a reason. Pick one for your next calls."}</p>
        <p className="footer-copy">Doch only shares what the plan shows.</p>
        <button className="text-link" type="button" onClick={restartSetup}>
          Run setup again
        </button>
      </main>
      {editing && (
        <EditDetailsSheet
          what={editing}
          profile={profile}
          close={() => setEditing(null)}
          save={(change) => {
            updateProfile(change);
            setEditing(null);
          }}
        />
      )}
    </Shell>
  );
}
