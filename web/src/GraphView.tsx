import type { NodeId, NodeStatus } from "./graph";

// Fixed layout for the diagram. Coordinates are in the SVG's own units.
const BOX = { w: 150, h: 58 };

const LAYOUT: Record<NodeId, { x: number; y: number; label: string; hint: string }> = {
  greet_user: { x: 10, y: 40, label: "Greet", hint: "Personalise" },
  plan_research: { x: 190, y: 40, label: "Plan", hint: "Write queries" },
  search_research: { x: 370, y: 40, label: "Search", hint: "Web, deduplicated" },
  extract_findings: { x: 550, y: 40, label: "Extract", hint: "Clean sources" },
  evaluate_research: { x: 730, y: 40, label: "Evaluate", hint: "LLM judges coverage" },
  search_follow_up: { x: 550, y: 200, label: "Follow up", hint: "Fill the gaps" },
  prepare_response: { x: 730, y: 200, label: "Report", hint: "Cited write-up" },
};

type Edge = { from: NodeId; to: NodeId; path: string; loop?: boolean };

const EDGES: Edge[] = [
  { from: "greet_user", to: "plan_research", path: "M160 69 L190 69" },
  { from: "plan_research", to: "search_research", path: "M340 69 L370 69" },
  { from: "search_research", to: "extract_findings", path: "M520 69 L550 69" },
  { from: "extract_findings", to: "evaluate_research", path: "M700 69 L730 69" },
  { from: "evaluate_research", to: "prepare_response", path: "M805 98 L805 200" },
  { from: "evaluate_research", to: "search_follow_up", path: "M745 98 L700 212", loop: true },
  { from: "search_follow_up", to: "extract_findings", path: "M625 200 L625 98", loop: true },
];

function edgeClass(edge: Edge, status: Record<NodeId, NodeStatus>): string {
  const source = status[edge.from];
  const target = status[edge.to];
  if (target === "active") return "edge live";
  if (source === "done" && target === "done") return "edge traversed";
  if (target === "skipped" || source === "skipped") return "edge skipped";
  return "edge";
}

export function GraphView({ status }: { status: Record<NodeId, NodeStatus> }) {
  return (
    <svg className="graph" viewBox="0 0 900 290" role="img" aria-label="Research agent graph">
      <defs>
        <marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
          <path d="M0 0 L10 5 L0 10 z" className="arrowhead" />
        </marker>
      </defs>

      {EDGES.map((edge) => (
        <path
          key={`${edge.from}-${edge.to}`}
          d={edge.path}
          className={`${edgeClass(edge, status)}${edge.loop ? " loop" : ""}`}
          markerEnd="url(#arrow)"
        />
      ))}

      {(Object.keys(LAYOUT) as NodeId[]).map((id) => {
        const { x, y, label, hint } = LAYOUT[id];
        return (
          <g key={id} transform={`translate(${x} ${y})`} className={`node ${status[id]}`}>
            <rect width={BOX.w} height={BOX.h} rx={10} />
            <text x={BOX.w / 2} y={24} textAnchor="middle" className="node-label">
              {label}
            </text>
            <text x={BOX.w / 2} y={43} textAnchor="middle" className="node-hint">
              {hint}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
