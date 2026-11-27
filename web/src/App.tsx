import { useEffect, useReducer, useRef, useState, type FormEvent, type ReactElement } from "react";

type Theme = "light" | "dark";

function initialTheme(): Theme {
  const saved = window.localStorage.getItem("research-agent-theme");
  if (saved === "light" || saved === "dark") return saved;
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}
import { GraphView } from "./GraphView";
import {
  initialRunState,
  reduceRunEvent,
  type RunEvent,
  type RunState,
} from "./graph";

type Action = { type: "reset" } | { type: "event"; event: RunEvent } | { type: "connection-lost" };

function reducer(state: RunState, action: Action): RunState {
  switch (action.type) {
    case "reset":
      return { ...initialRunState(), status: { ...initialRunState().status, greet_user: "active" } };
    case "event":
      return reduceRunEvent(state, action.event);
    case "connection-lost":
      return state.finished
        ? state
        : reduceRunEvent(state, { type: "error", message: "Lost the connection to the research server." });
  }
}

// Renders the small subset of markdown the agent produces: headings, bullets and paragraphs.
// Text is passed to React as plain strings, so nothing is interpreted as HTML.
function MarkdownLite({ source }: { source: string }) {
  const blocks: ReactElement[] = [];
  let bullets: string[] = [];

  const flush = (key: number) => {
    if (bullets.length) {
      blocks.push(
        <ul key={`ul-${key}`}>
          {bullets.map((item, i) => (
            <li key={i}>{item}</li>
          ))}
        </ul>,
      );
      bullets = [];
    }
  };

  source.split("\n").forEach((raw, index) => {
    const line = raw.trim();
    if (line.startsWith("- ")) {
      bullets.push(line.slice(2));
      return;
    }
    flush(index);
    if (!line) return;
    if (line.startsWith("## ")) blocks.push(<h4 key={index}>{line.slice(3)}</h4>);
    else if (line.startsWith("# ")) blocks.push(<h3 key={index}>{line.slice(2)}</h3>);
    else blocks.push(<p key={index}>{line}</p>);
  });
  flush(source.length);

  return <>{blocks}</>;
}

const API_BASE = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, "") ?? "";

// Set at build time for static hosting (no API). The page then replays a
// recorded server-sent-events file through the same reducer as a live run.
const REPLAY_FILE = import.meta.env.VITE_REPLAY_FILE as string | undefined;

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function replayRecorded(
  url: string,
  onEvent: (event: RunEvent) => void,
  isCancelled: () => boolean,
): Promise<void> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Recorded run not found (${response.status})`);
  const text = await response.text();
  const events = text
    .split("\n\n")
    .map((block) => block.trim())
    .filter((block) => block.startsWith("data: "))
    .map((block) => JSON.parse(block.slice(6)) as RunEvent);

  for (const event of events) {
    if (isCancelled()) return;
    await sleep(event.type === "node" ? 650 : 200);
    if (isCancelled()) return;
    onEvent(event);
  }
}

export default function App() {
  const [topic, setTopic] = useState("retrieval-augmented generation");
  const [run, dispatch] = useReducer(reducer, initialRunState());
  const [started, setStarted] = useState(false);
  const source = useRef<EventSource | null>(null);
  const replayId = useRef(0);
  const [theme, setTheme] = useState<Theme>(initialTheme);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    window.localStorage.setItem("research-agent-theme", theme);
  }, [theme]);

  useEffect(() => () => source.current?.close(), []);

  function start(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const clean = topic.trim();
    if (!clean) return;

    source.current?.close();
    dispatch({ type: "reset" });
    setStarted(true);

    if (REPLAY_FILE) {
      const runId = ++replayId.current;
      const isCancelled = () => runId !== replayId.current;
      const fileUrl = `${import.meta.env.BASE_URL}${REPLAY_FILE}`;
      replayRecorded(fileUrl, (event) => dispatch({ type: "event", event }), isCancelled).catch(() =>
        dispatch({ type: "connection-lost" }),
      );
      return;
    }

    const url = `${API_BASE}/api/research?topic=${encodeURIComponent(clean)}`;
    const stream = new EventSource(url);
    source.current = stream;

    stream.onmessage = (message) => {
      const parsed = JSON.parse(message.data) as RunEvent;
      dispatch({ type: "event", event: parsed });
      if (parsed.type === "result" || parsed.type === "error") stream.close();
    };

    stream.onerror = () => {
      stream.close();
      dispatch({ type: "connection-lost" });
    };
  }

  return (
    <div className="shell">
      <header className="topbar">
        <div className="brand">
          <span className="brand-glyph" aria-hidden="true" />
          <span>Research Agent</span>
        </div>
        <div className="topbar-right">
          <span className="tag">LangGraph · Tavily · Groq</span>
          <button
            type="button"
            className="theme-toggle"
            onClick={() => setTheme((t) => (t === "dark" ? "light" : "dark"))}
            aria-label="Switch colour theme"
          >
            {theme === "dark" ? "Light" : "Dark"}
          </button>
        </div>
      </header>

      <main>
        <section className="hero">
          <p className="kicker">{REPLAY_FILE ? "Recorded run" : "Live run"}</p>
          <h1>Watch the agent think.</h1>
          <p className="lede">
            Each step lights up as it finishes: plan, search, extract, judge coverage, and loop back for gaps
            before writing a report.
          </p>
          {REPLAY_FILE && (
            <p className="lede">
              This hosted copy replays one run I recorded locally, so it works without a server or API keys. Run
              the Python server to research any topic live.
            </p>
          )}

          <form className="ask" onSubmit={start}>
            <label className="sr-only" htmlFor="topic">
              Research topic
            </label>
            <input
              id="topic"
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              maxLength={200}
              placeholder="A topic to research"
            />
            <button type="submit" disabled={!topic.trim() || (started && !run.finished)}>
              {started && !run.finished ? "Researching…" : "Start research"}
            </button>
          </form>
        </section>

        <section className="panel graph-panel" aria-live="polite">
          <GraphView status={run.status} />
          <p className="legend">
            <span className="swatch live" /> running <span className="swatch done" /> done{" "}
            <span className="swatch skipped" /> not needed
          </p>
        </section>

        <div className="columns">
          <section className="panel">
            <h2>Activity</h2>
            {run.log.length === 0 ? (
              <p className="muted">Nothing running yet. Start a topic to see the steps.</p>
            ) : (
              <ol className="log">
                {run.log.map((line, index) => (
                  <li key={index}>{line}</li>
                ))}
              </ol>
            )}
            {run.retries > 0 && <p className="muted small">Retries used: {run.retries}</p>}
            {run.error && (
              <p className="error" role="alert">
                {run.error}
              </p>
            )}
          </section>

          <section className="panel report">
            <h2>Report</h2>
            {run.report ? (
              <div className="report-body">
                <MarkdownLite source={run.report} />
              </div>
            ) : (
              <p className="muted">The report appears here when the run finishes.</p>
            )}
          </section>
        </div>
      </main>

      <footer className="foot">Results depend on live web sources and model output. Check important claims at the source.</footer>
    </div>
  );
}
