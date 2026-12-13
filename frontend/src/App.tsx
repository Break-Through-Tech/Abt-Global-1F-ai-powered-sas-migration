import { createContext, useContext } from "react";
import { NavLink, Route, Routes } from "react-router-dom";
import { api, Status } from "./api";
import { Loaded, useApi } from "./hooks";
import { Icon } from "./components/ui";
import { Overview } from "./pages/Overview";
import { NewRun } from "./pages/NewRun";
import { JobPage } from "./pages/Job";
import { Runs } from "./pages/Runs";
import { RunPage } from "./pages/Run";
import { ProgramPage } from "./pages/Program";
import { Datasets } from "./pages/Datasets";
import { MacrosPage } from "./pages/Macros";

const StatusContext = createContext<Loaded<Status> | null>(null);

/** Server status (model, API key, active job), refreshed every few seconds. */
export function useStatus() {
  return useContext(StatusContext)!;
}

export function App() {
  const status = useApi(api.status, [], 4000);
  const s = status.data;
  return (
    <StatusContext.Provider value={status}>
      <div className="app">
        <aside className="sidebar">
          <div className="brand">
            <img src="/favicon.svg" alt="" />
            <div>
              <strong>SAS Migration Studio</strong>
              <span>Abt Global · Star Rating pipeline</span>
            </div>
          </div>
          <nav className="nav">
            <NavLink to="/" end><Icon name="overview" />Overview</NavLink>
            <NavLink to="/new"><Icon name="play" />New run
              {s?.active_job && <span className="dot running" title="A job is running" />}
            </NavLink>
            <NavLink to="/runs"><Icon name="runs" />Run history</NavLink>
            <div className="nav-label">Programs</div>
            <NavLink to="/programs/program0"><Icon name="file" />0 · Standardization</NavLink>
            <NavLink to="/programs/program1"><Icon name="file" />1 · Group scores</NavLink>
            <NavLink to="/programs/program2"><Icon name="file" />2 · Summary &amp; stars</NavLink>
            <NavLink to="/macros"><Icon name="macro" />Star_Macros.sas</NavLink>
            <div className="nav-label">Data</div>
            <NavLink to="/datasets"><Icon name="table" />SAS outputs</NavLink>
          </nav>
          <div className="sidebar-foot">
            {status.error ? (
              <div className="row"><span className="dot fail" />API offline</div>
            ) : s ? (
              <>
                <div className="row"><span className={`dot ${s.api_key_configured ? "pass" : "warn"}`} />
                  {s.api_key_configured ? "API key set" : "No API key"}</div>
                <div className="row mono" title="SAS_AGENT_MODEL">{s.model.replace("google_genai:", "")}</div>
                <a href="/api/docs" target="_blank" rel="noreferrer">API docs</a>
              </>
            ) : null}
          </div>
        </aside>
        <main className="main">
          <Routes>
            <Route path="/" element={<Overview />} />
            <Route path="/new" element={<NewRun />} />
            <Route path="/jobs/:jobId" element={<JobPage />} />
            <Route path="/runs" element={<Runs />} />
            <Route path="/runs/:runId" element={<RunPage />} />
            <Route path="/programs/:programId" element={<ProgramPage />} />
            <Route path="/macros" element={<MacrosPage />} />
            <Route path="/datasets" element={<Datasets />} />
            <Route path="/datasets/:name" element={<Datasets />} />
            <Route path="*" element={<div className="empty"><strong>Page not found</strong></div>} />
          </Routes>
        </main>
      </div>
    </StatusContext.Provider>
  );
}
