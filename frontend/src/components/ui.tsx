import { ReactNode } from "react";

const STATUS_STYLE: Record<string, { cls: string; label?: string }> = {
  PASSED: { cls: "pass", label: "Passed" },
  ESCALATED: { cls: "fail", label: "Escalated" },
  TRIAGED: { cls: "warn", label: "Failed checks" },
  BASELINE: { cls: "info", label: "Baseline" },
  INCOMPLETE: { cls: "", label: "Incomplete" },
  DOCUMENTED: { cls: "pass", label: "Documented" },
  MIGRATED: { cls: "pass", label: "Migrated" },
  NOT_MIGRATED: { cls: "", label: "Not migrated" },
  running: { cls: "accent running", label: "Running" },
  pending: { cls: "", label: "Waiting" },
  stopped: { cls: "warn", label: "Stopped" },
  skipped: { cls: "", label: "Not run" },
  succeeded: { cls: "pass", label: "Finished" },
  failed: { cls: "fail", label: "Failed" },
  cancelled: { cls: "warn", label: "Cancelled" },
};

export function StatusBadge({ status, label }: { status: string; label?: string }) {
  const style = STATUS_STYLE[status] ?? { cls: "" };
  return <span className={`badge ${style.cls}`}>{label ?? style.label ?? status}</span>;
}

export function PageHead({ title, sub, crumbs, actions }: {
  title: ReactNode; sub?: ReactNode; crumbs?: ReactNode; actions?: ReactNode;
}) {
  return (
    <div className="page-head">
      <div>
        {crumbs && <div className="crumbs">{crumbs}</div>}
        <h1>{title}</h1>
        {sub && <p>{sub}</p>}
      </div>
      {actions && <div className="row">{actions}</div>}
    </div>
  );
}

export function Tabs<T extends string>({ tabs, value, onChange }: {
  tabs: { id: T; label: ReactNode; count?: number; hidden?: boolean }[];
  value: T;
  onChange: (id: T) => void;
}) {
  return (
    <div className="tabs" role="tablist">
      {tabs.filter((t) => !t.hidden).map((t) => (
        <button key={t.id} role="tab" aria-selected={value === t.id}
          className={value === t.id ? "active" : ""} onClick={() => onChange(t.id)}>
          {t.label}
          {t.count !== undefined && <span className="count">{t.count}</span>}
        </button>
      ))}
    </div>
  );
}

export function Segmented<T extends string>({ options, value, onChange }: {
  options: { id: T; label: ReactNode }[]; value: T; onChange: (id: T) => void;
}) {
  return (
    <div className="seg">
      {options.map((o) => (
        <button key={o.id} className={value === o.id ? "active" : ""} onClick={() => onChange(o.id)}>{o.label}</button>
      ))}
    </div>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <strong>{title}</strong>
      {children}
    </div>
  );
}

export function Loading({ what = "Loading" }: { what?: string }) {
  return <div className="loading">{what}…</div>;
}

export function ErrorBox({ error }: { error: string }) {
  return <div className="alert fail">{error}</div>;
}

export function Arrow() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M5 12h14M13 6l6 6-6 6" />
    </svg>
  );
}

const ICONS: Record<string, string> = {
  overview: "M3 13h8V3H3v10zm0 8h8v-6H3v6zm10 0h8V11h-8v10zm0-18v6h8V3h-8z",
  play: "M8 5v14l11-7z",
  runs: "M4 6h16M4 12h16M4 18h10",
  file: "M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9l-6-6zM14 3v6h6",
  table: "M3 5h18v14H3zM3 10h18M9 10v9",
  macro: "M8 4L3 12l5 8M16 4l5 8-5 8",
};

export function Icon({ name }: { name: keyof typeof ICONS | string }) {
  const filled = name === "play" || name === "overview";
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden
      fill={filled ? "currentColor" : "none"} stroke={filled ? "none" : "currentColor"}
      strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d={ICONS[name] ?? ""} />
    </svg>
  );
}
