// Small building blocks shared by every Doch screen.

import type { ReactNode } from "react";

export type MainScreen = "calls" | "brief" | "contacts" | "profile";
type IconName = "calls" | "plus" | "contacts" | "profile" | "chevron" | "play";

export function Icon({ name }: { name: IconName }) {
  return <span className={`icon icon-${name}`} aria-hidden="true" />;
}

export function StatusPill({ children, pulse = false }: { children: ReactNode; pulse?: boolean }) {
  return (
    <span className="status-pill">
      {pulse && <span className="pulse-dot" />}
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
    <nav className="bottom-nav" aria-label="Main navigation">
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
        <span className="wordmark">Doch</span>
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

export function SheetFrame({ title, close, children, className = "" }: { title: string; close: () => void; children: ReactNode; className?: string }) {
  return (
    <div className="overlay">
      <button className="sheet-backdrop" type="button" onClick={close} aria-label="Close" />
      <section className={`sheet add-sheet ${className}`} role="dialog" aria-modal="true" aria-label={title}>
        <div className="grabber" />
        <div className="sheet-title-row">
          <h2>{title}</h2>
          <button className="close-button" type="button" onClick={close} aria-label="Close">
            ×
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
