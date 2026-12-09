export const programNumber = (id: string) => id.replace("program", "");

export function formatDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ${s % 60}s`;
  return `${Math.floor(m / 60)}h ${m % 60}m`;
}

export function formatError(value: number | null | undefined): string {
  if (value === null || value === undefined) return "—";
  if (Number.isInteger(value) && Math.abs(value) < 1e6) return String(value);
  return Math.abs(value) < 1e-3 || Math.abs(value) >= 1e4 ? value.toExponential(2) : value.toPrecision(3);
}

export function formatBytes(n: number | null | undefined): string {
  if (n === null || n === undefined) return "—";
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

export const STAGE_LABEL: Record<string, string> = {
  static_check: "Static check",
  execute: "Execution",
  compare: "Comparison",
};

export const CHECK_LABEL: Record<string, string> = {
  file_missing: "Output file missing",
  unreadable: "Unreadable output",
  columns: "Columns differ",
  row_count: "Row count",
  row_order: "Row order",
  missing_values: "Missing values",
  values: "Values",
};

export const FINDING_LABEL: Record<string, string> = {
  hardcoded: "Hard-coded",
  quiet_bug: "Quiet bug",
  cause: "Cause of failure",
};
