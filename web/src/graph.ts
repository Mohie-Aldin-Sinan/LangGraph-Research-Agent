// Pure state logic for the run view. Kept free of React so it can be tested directly.

export const NODE_IDS = [
  "greet_user",
  "plan_research",
  "search_research",
  "extract_findings",
  "evaluate_research",
  "search_follow_up",
  "prepare_response",
] as const;

export type NodeId = (typeof NODE_IDS)[number];
export type NodeStatus = "idle" | "active" | "done" | "skipped";

export type NodeEvent = {
  type: "node";
  node: NodeId;
  queries?: number;
  results?: number;
  findings?: number;
  sufficient?: boolean;
  missing?: number;
  retry?: number;
  report_ready?: boolean;
};

export type ResultEvent = { type: "result"; response: string; error: string };
export type ErrorEvent = { type: "error"; message: string };
export type RunEvent = NodeEvent | ResultEvent | ErrorEvent;

export type RunState = {
  status: Record<NodeId, NodeStatus>;
  log: string[];
  retries: number;
  report: string;
  error: string;
  finished: boolean;
};

export function initialRunState(): RunState {
  const status = Object.fromEntries(NODE_IDS.map((id) => [id, "idle"])) as Record<NodeId, NodeStatus>;
  return { status, log: [], retries: 0, report: "", error: "", finished: false };
}

// After a node finishes, these are the nodes that can run next.
const NEXT: Partial<Record<NodeId, NodeId[]>> = {
  greet_user: ["plan_research"],
  plan_research: ["search_research"],
  search_research: ["extract_findings"],
  extract_findings: ["evaluate_research"],
  evaluate_research: ["prepare_response", "search_follow_up"],
  search_follow_up: ["extract_findings"],
};

export function describeEvent(event: NodeEvent): string {
  switch (event.node) {
    case "greet_user":
      return "Greeting the requester";
    case "plan_research":
      return `Planned ${event.queries ?? 0} search queries`;
    case "search_research":
      return `Collected ${event.results ?? 0} unique results`;
    case "extract_findings":
      return `Extracted ${event.findings ?? 0} usable findings`;
    case "evaluate_research":
      return event.sufficient
        ? "Coverage judged sufficient"
        : `Coverage gaps found: ${event.missing ?? 0}`;
    case "search_follow_up":
      return `Follow-up search, retry ${event.retry ?? 0}`;
    case "prepare_response":
      return event.report_ready ? "Report written" : "No report produced";
  }
}

export function reduceRunEvent(state: RunState, event: RunEvent): RunState {
  if (event.type === "error") {
    return { ...state, error: event.message, finished: true, log: [...state.log, `Error: ${event.message}`] };
  }

  if (event.type === "result") {
    return {
      ...state,
      report: event.response,
      error: event.error,
      finished: true,
      status: markFinished(state.status),
      log: [...state.log, event.error ? `Stopped: ${event.error}` : "Run complete"],
    };
  }

  const status = { ...state.status, [event.node]: "done" as NodeStatus };

  // Mark the nodes that can run next as active. Retries re-activate nodes that already
  // ran once, which is how the loop back into extraction is shown.
  if (event.node === "evaluate_research") {
    // Evaluation decides the branch: a sufficient result goes straight to the report,
    // otherwise the follow-up search runs and the report waits for the next evaluation.
    // Never downgrade a node that already ran earlier in the loop.
    if (status.search_follow_up !== "done") {
      status.search_follow_up = event.sufficient ? "idle" : "active";
    }
    if (status.prepare_response !== "done") {
      status.prepare_response = event.sufficient ? "active" : "idle";
    }
  } else {
    for (const next of NEXT[event.node] ?? []) {
      status[next] = "active";
    }
  }

  return {
    ...state,
    status,
    retries: event.retry ?? state.retries,
    log: [...state.log, `${event.node.replace(/_/g, " ")}: ${describeEvent(event)}`],
  };
}

// Anything that never ran, including a branch the router did not take, is skipped.
function markFinished(status: Record<NodeId, NodeStatus>): Record<NodeId, NodeStatus> {
  const next = { ...status };
  for (const id of NODE_IDS) {
    if (next[id] !== "done") next[id] = "skipped";
  }
  return next;
}
