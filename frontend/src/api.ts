// Types and calls for the FastAPI server in webapp/. Field names match the JSON it returns.

export type ProgramStatus = "PASSED" | "ESCALATED" | "TRIAGED" | "BASELINE" | "INCOMPLETE";

export interface Status {
  model: string;
  api_key_configured: boolean;
  python: string;
  python_ok: boolean;
  agents: Record<string, boolean>;
  tracing_enabled: boolean;
  limits: { max_corrections: number; max_no_improvement: number };
  active_job: string | null;
}

export interface Provenance {
  run_id?: string;
  program_id?: string;
  attempt?: number;
  model?: string;
  promoted_at?: string;
  validation?: { next_state: string; rank: number[] };
  script_sha256?: string;
  prompt_files_sha256?: Record<string, string>;
}

export interface Program {
  id: string;
  title: string;
  sas_file: string;
  outputs: { name: string; description: string }[];
  migrated: { provenance: Provenance; has_documentation: boolean; hash_matches: boolean } | null;
}

export interface ProgramDetail extends Program {
  sas_code: string;
  python_code: string | null;
  analysis: string | null;
  documentation: string | null;
}

export interface ValidationSummary {
  next_state: "PASSED" | "TRIAGED";
  stage_reached: string;
  rank: number[];
  failing_checks: number | null;
  total_mismatches: number | null;
  max_error: number | null;
  violations: number;
  exception_type: string | null;
  review_findings: number;
  major_findings: number;
}

export interface AttemptSummary {
  attempt: number;
  has_script: boolean;
  has_repair_prompt: boolean;
  rejected_corrections: number;
  based_on: { attempt: number; rank: number[] } | null;
  validation: ValidationSummary | null;
}

export interface Check {
  dataset: string;
  column: string;
  check: string;
  mismatch_count: number;
  max_error: number | null;
  detail: string;
}

export interface Finding {
  kind: "hardcoded" | "quiet_bug" | "cause";
  severity: "major" | "minor";
  python_lines: string;
  sas_lines: string;
  problem: string;
  what_to_check: string;
}

export interface ValidationResult {
  program_id: string;
  next_state: "PASSED" | "TRIAGED";
  events: string[];
  stage_reached: string;
  rank: number[];
  violations: string[];
  exception: { type: string; line: number | null; source: string | null } | null;
  comparison: {
    passed: boolean;
    failing_checks: number;
    total_mismatches: number;
    max_error: number | null;
    checks: Check[];
  } | null;
  review: Finding[];
  fix_request: string | null;
}

export interface AttemptDetail extends AttemptSummary {
  script: string | null;
  base_script: string | null;
  validation_full: ValidationResult | null;
  repair_prompt: string | null;
  rejected: (string | null)[];
  execution: {
    stdout: string | null;
    stderr: string | null;
    exception: (Record<string, unknown> & { message?: string; type?: string }) | null;
  };
  outputs: string[];
}

export interface Escalation {
  reason: string;
  best_attempt: number | null;
  corrections: number;
  attempts: { attempt: number; rank: number[]; improved: boolean }[];
}

export interface RunProgram {
  id: string;
  status: ProgramStatus;
  has_analysis: boolean;
  attempts: AttemptSummary[];
  escalation: Escalation | null;
}

export interface RunSummary {
  id: string;
  started_at: string | null;
  programs: { id: string; status: ProgramStatus; attempts: number }[];
  has_specs: boolean;
}

export interface RunDetail {
  id: string;
  started_at: string | null;
  programs: RunProgram[];
  has_specs: boolean;
}

export interface Dataset {
  name: string;
  program: string;
  description: string;
  size_bytes: number | null;
}

export interface DatasetPage {
  name: string;
  columns: string[];
  rows: string[][];
  offset: number;
  total: number;
  source: "sas" | "attempt";
}

export type JobState = "running" | "succeeded" | "failed" | "cancelled";

export interface JobProgress {
  status: string; // pending, running, PASSED, ESCALATED, BASELINE, DOCUMENTED, stopped, skipped
  nodes: string[];
  attempt?: number;
}

export interface Job {
  id: string;
  kind: "translate" | "document";
  programs: string[];
  fix_loop: boolean;
  command: string;
  started_at: number;
  finished_at: number | null;
  state: JobState;
  returncode: number | null;
  run_id: string | null;
  model: string | null;
  progress: Record<string, JobProgress>;
  line_count: number;
}

export interface JobWithLog extends Job {
  log: { since: number; next: number; lines: string[] };
}

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      ...init,
      headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
    });
  } catch {
    throw new ApiError(0, "Can't reach the API server. Is `python -m webapp` running?");
  }
  if (!response.ok) {
    let detail = response.statusText;
    try {
      const body = await response.json();
      if (typeof body.detail === "string") detail = body.detail;
    } catch {
      /* not JSON */
    }
    throw new ApiError(response.status, detail);
  }
  return response.json() as Promise<T>;
}

const q = (params: Record<string, string | number | undefined | null>) => {
  const entries = Object.entries(params).filter(([, v]) => v !== undefined && v !== null) as [string, string | number][];
  return entries.length ? "?" + new URLSearchParams(entries.map(([k, v]) => [k, String(v)])).toString() : "";
};

export const api = {
  status: () => request<Status>("/status"),
  programs: () => request<Program[]>("/programs"),
  program: (id: string) => request<ProgramDetail>(`/programs/${id}`),
  macros: () => request<{ file: string; code: string }>("/macros"),
  runs: () => request<RunSummary[]>("/runs"),
  run: (id: string) => request<RunDetail>(`/runs/${id}`),
  analysis: (run: string, program: string) => request<{ analysis: string }>(`/runs/${run}/${program}/analysis`),
  attempt: (run: string, program: string, n: number) =>
    request<AttemptDetail>(`/runs/${run}/${program}/attempts/${n}`),
  datasets: () => request<Dataset[]>("/datasets"),
  dataset: (
    name: string,
    opts: { offset?: number; limit?: number; run?: string; program?: string; attempt?: number } = {},
  ) => request<DatasetPage>(`/datasets/${name}${q(opts)}`),
  jobs: () => request<Job[]>("/jobs"),
  job: (id: string, since = 0) => request<JobWithLog>(`/jobs/${id}${q({ since })}`),
  startJob: (body: { kind: "translate" | "document"; programs: string[]; fix_loop?: boolean }) =>
    request<Job>("/jobs", { method: "POST", body: JSON.stringify(body) }),
  cancelJob: (id: string) => request<Job>(`/jobs/${id}/cancel`, { method: "POST" }),
};
