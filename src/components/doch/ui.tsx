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
      <div className="status-bar">
        <span>9:41</span>
        <span className="status-icons">● ᯤ ▰</span>
      </div>
      <div className="brand-bar">
        <span className="wordmark">Doch</span>
      </div>
      {children}
      {current && navigate && <BottomNav current={current} navigate={navigate} />}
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
