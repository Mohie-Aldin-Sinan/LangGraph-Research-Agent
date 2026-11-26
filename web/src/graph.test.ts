import { describe, expect, it } from "vitest";
import { initialRunState, reduceRunEvent, type RunEvent, type RunState } from "./graph";

function run(events: RunEvent[]): RunState {
  return events.reduce(reduceRunEvent, initialRunState());
}

describe("reduceRunEvent", () => {
  it("lights nodes in order for a run that is sufficient first time", () => {
    const state = run([
      { type: "node", node: "greet_user" },
      { type: "node", node: "plan_research", queries: 3 },
      { type: "node", node: "search_research", results: 12 },
      { type: "node", node: "extract_findings", findings: 9 },
      { type: "node", node: "evaluate_research", sufficient: true, missing: 0 },
      { type: "node", node: "prepare_response", report_ready: true },
      { type: "result", response: "# Report", error: "" },
    ]);

    expect(state.finished).toBe(true);
    expect(state.report).toBe("# Report");
    expect(state.status.prepare_response).toBe("done");
    expect(state.status.search_follow_up).toBe("skipped");
  });

  it("loops back through follow-up search when coverage has gaps", () => {
    const afterFirstEval = run([
      { type: "node", node: "extract_findings", findings: 4 },
      { type: "node", node: "evaluate_research", sufficient: false, missing: 2 },
    ]);
    expect(afterFirstEval.status.search_follow_up).toBe("active");
    expect(afterFirstEval.status.prepare_response).toBe("idle");

    const afterRetry = reduceRunEvent(
      reduceRunEvent(afterFirstEval, { type: "node", node: "search_follow_up", retry: 1 }),
      { type: "node", node: "extract_findings", findings: 8 },
    );
    expect(afterRetry.retries).toBe(1);
    expect(afterRetry.status.extract_findings).toBe("done");
    expect(afterRetry.status.evaluate_research).toBe("active");
  });

  it("keeps a follow-up search marked done after a later sufficient evaluation", () => {
    const state = run([
      { type: "node", node: "evaluate_research", sufficient: false, missing: 1 },
      { type: "node", node: "search_follow_up", retry: 1 },
      { type: "node", node: "extract_findings", findings: 6 },
      { type: "node", node: "evaluate_research", sufficient: true, missing: 0 },
    ]);

    expect(state.status.search_follow_up).toBe("done");
  });

  it("marks branches that never ran as skipped when the run finishes", () => {
    const state = run([
      { type: "node", node: "evaluate_research", sufficient: false, missing: 1 },
      { type: "result", response: "", error: "Maximum retries reached" },
    ]);

    expect(state.status.search_follow_up).toBe("skipped");
    expect(state.status.prepare_response).toBe("skipped");
    expect(state.error).toBe("Maximum retries reached");
  });

  it("records errors and stops the run", () => {
    const state = run([{ type: "error", message: "The research run failed." }]);
    expect(state.finished).toBe(true);
    expect(state.error).toBe("The research run failed.");
    expect(state.log.at(-1)).toContain("Error");
  });
});
