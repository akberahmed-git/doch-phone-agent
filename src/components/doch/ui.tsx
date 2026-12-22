// Small building blocks shared by every Doch screen.

import type { ReactNode } from "react";

export type MainScreen = "calls" | "brief" | "contacts" | "profile";
type IconName = "calls" | "plus" | "add" | "contacts" | "profile" | "chevron" | "play";

// Line icons, drawn at 22px on a 24px grid (Two Voices, 23 Oct).
const ICON_PATHS: Record<IconName, ReactNode> = {
  calls: <path d="M5 4h3l2 5-2.5 1.5a11 11 0 005 5L14 13l5 2v3a2 2 0 01-2 2A15 15 0 013 6a2 2 0 012-2" strokeLinecap="round" strokeLinejoin="round" />,
  plus: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 8.5v7M8.5 12h7" strokeLinecap="round" />
    </>
  ),
  add: <path d="M12 5v14M5 12h14" strokeLinecap="round" />,
  contacts: (
    <>
      <circle cx="12" cy="9" r="3.5" />
      <path d="M5.5 19c1.3-3 3.8-4.5 6.5-4.5s5.2 1.5 6.5 4.5" strokeLinecap="round" />
    </>
  ),
  profile: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <circle cx="12" cy="10" r="2.8" />
      <path d="M7 17.5c1.3-1.8 3-2.7 5-2.7s3.7.9 5 2.7" strokeLinecap="round" />
    </>
  ),
  chevron: <path d="M9 5l7 7-7 7" strokeLinecap="round" strokeLinejoin="round" />,
  play: <path d="M8 5.5v13l10-6.5z" fill="currentColor" stroke="none" />,
};

export function Icon({ name }: { name: IconName }) {
  return (
    <svg className={`icon icon-${name}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9} aria-hidden="true">
      {ICON_PATHS[name]}
    </svg>
  );
}

// The Doch logo: two overlapping voices (teal for them, coral for Doch) and the wordmark.
// The overlap is its own flat shape in teal-800: the conversation happens on their side (decision 24 Oct).
export function Logo({ className = "" }: { className?: string }) {
  return (
    <span className={`logo ${className}`} role="img" aria-label="Doch">
      <svg viewBox="0 0 84 64" aria-hidden="true">
        <defs>
          <clipPath id="doch-logo-their">
            <circle cx="30" cy="32" r="28" />
          </clipPath>
        </defs>
        <circle cx="30" cy="32" r="28" fill="#2790A5" />
        <circle cx="54" cy="32" r="28" fill="#EC6E55" />
        <circle cx="54" cy="32" r="28" fill="#0E4B58" clipPath="url(#doch-logo-their)" />
      </svg>
      <span className="wordmark">Doch</span>
    </span>
  );
}

// Badge colour comes from what it says, so every screen uses the same one for the same state.
// live: something is happening now. need: waiting for you. their: waiting on the business. plain: everything else.
const PILL_TONE: Record<string, "live" | "need" | "their" | "error"> = {
  Live: "live",
  Dialling: "live",
  Ringing: "live",
  Verified: "live",
  Answered: "live",
  "Needs you": "need",
  "Needs you · they're on hold": "need",
  "Follow up": "their",
  "In their queue": "their",
  Failed: "error",
  "Not verified": "error",
};

export function StatusPill({ children, pulse = false }: { children: ReactNode; pulse?: boolean }) {
  const tone = typeof children === "string" ? (PILL_TONE[children] ?? "plain") : "plain";
  return (
    <span className={`status-pill tone-${tone}`}>
      {(pulse || tone !== "plain") && <span className={`pulse-dot ${pulse ? "" : "still"}`} />}
      {children}
    </span>
  );
}

export function BackButton({ onClick }: { onClick: () => void }) {
  return (
    <button className="back-button" type="button" aria-label="Back" onClick={onClick}>
      <Icon name="chevron" />
    </button>
  );
}

export function PrimaryButton({ children, onClick, disabled = false }: { children: ReactNode; onClick?: () => void; disabled?: boolean }) {
  return (
    <button className="primary-button" type="button" onClick={onClick} disabled={disabled}>
      {children}
    </button>
  );
}

export function PageTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="page-title">
      <h1>{children}</h1>
      {action}
    </div>
  );
}

function BottomNav({ current, navigate }: { current: MainScreen; navigate: (screen: MainScreen) => void }) {
  const items: Array<[MainScreen, string, IconName]> = [
    ["calls", "Calls", "calls"],
    ["brief", "New call", "plus"],
    ["contacts", "Contacts", "contacts"],
    ["profile", "Profile", "profile"],
  ];
  return (
    <nav className="bottom-nav glass" aria-label="Main navigation">
      {items.map(([screen, label, icon]) => (
        <button className={current === screen ? "active" : ""} type="button" onClick={() => navigate(screen)} key={screen}>
          <Icon name={icon} />
          <span>{label}</span>
        </button>
      ))}
    </nav>
  );
}

export function Shell({
  children,
  current,
  navigate,
  className = "",
}: {
  children: ReactNode;
  current?: MainScreen;
  navigate?: (screen: MainScreen) => void;
  className?: string;
}) {
  return (
    <div className={`screen ${current ? "with-nav" : ""} ${className}`}>
      <StatusBar />
      <div className="brand-bar">
        <Logo />
      </div>
      {children}
      {current && navigate && <BottomNav current={current} navigate={navigate} />}
    </div>
  );
}

// The fake iPhone status bar inside the desktop phone frame (hidden on a real phone).
export function StatusBar() {
  return (
    <div className="status-bar" aria-hidden="true">
      <span>9:41</span>
      <span className="status-icons">
        <svg width="18" height="12" viewBox="0 0 18 12" fill="currentColor">
          <rect x="0" y="8" width="3" height="4" rx="1" />
          <rect x="5" y="5.5" width="3" height="6.5" rx="1" />
          <rect x="10" y="3" width="3" height="9" rx="1" />
          <rect x="15" y="0" width="3" height="12" rx="1" />
        </svg>
        <svg width="16" height="12" viewBox="0 0 16 12" fill="currentColor">
          <path d="M8 2.6c2.3 0 4.4.9 6 2.4l1.2-1.3C13.3 1.8 10.8.8 8 .8S2.7 1.8.8 3.7L2 5c1.6-1.5 3.7-2.4 6-2.4Z" />
          <path d="M8 6.1c1.3 0 2.5.5 3.5 1.3l1.2-1.3C11.4 5 9.8 4.3 8 4.3S4.6 5 3.3 6.1l1.2 1.3c1-.8 2.2-1.3 3.5-1.3Z" />
          <path d="M8 9.4c.5 0 1 .2 1.3.5L8 11.3 6.7 9.9c.3-.3.8-.5 1.3-.5Z" />
        </svg>
        <svg width="27" height="13" viewBox="0 0 27 13" fill="none">
          <rect x=".5" y=".5" width="23" height="12" rx="3.5" stroke="currentColor" opacity=".4" />
          <rect x="2" y="2" width="20" height="9" rx="2.2" fill="currentColor" />
          <path d="M25 4.5v4c.8-.3 1.3-1.1 1.3-2s-.5-1.7-1.3-2Z" fill="currentColor" opacity=".45" />
        </svg>
      </span>
    </div>
  );
}

export function SheetFrame({ title, close, children, className = "", action }: { title: string; close: () => void; children: ReactNode; className?: string; action?: ReactNode }) {
  return (
    <div className="overlay">
      <button className="sheet-backdrop" type="button" onClick={close} aria-label="Close" />
      <section className={`sheet add-sheet ${className}`} role="dialog" aria-modal="true" aria-label={title}>
        <div className="grabber" />
        <div className="sheet-title-row">
          <h2>{title}</h2>
          {action}
          <button className="close-button" type="button" onClick={close} aria-label="Close">
            <svg viewBox="0 0 12 12" aria-hidden="true">
              <path d="M1 1l10 10M11 1L1 11" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
            </svg>
          </button>
        </div>
        {children}
      </section>
    </div>
  );
}

export function formatTime(seconds: number) {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

export function isGermanNumber(value: string) {
  return /^\+49\d{6,14}$/.test(value.replace(/[\s()/-]/g, ""));
}
