"""Helpers for starting a research run and turning graph output into events."""

from typing import Any, Iterator

from app.state import ResearchState

MAX_TOPIC_LENGTH = 200
MAX_NAME_LENGTH = 50

# Order in which the graph visits its nodes, used to draw the diagram.
NODE_ORDER = [
    "greet_user",
    "plan_research",
    "search_research",
    "extract_findings",
    "evaluate_research",
    "search_follow_up",
    "prepare_response",
]


class InvalidRequest(ValueError):
    """Raised when the caller supplies an unusable topic or name."""


def make_initial_state(topic: str, name: str = "Researcher", max_retries: int = 2) -> ResearchState:
    topic = topic.strip()
    name = name.strip() or "Researcher"

    if not topic:
        raise InvalidRequest("Topic cannot be empty.")
    if len(topic) > MAX_TOPIC_LENGTH:
        raise InvalidRequest(f"Topic must be {MAX_TOPIC_LENGTH} characters or fewer.")
    if len(name) > MAX_NAME_LENGTH:
        raise InvalidRequest(f"Name must be {MAX_NAME_LENGTH} characters or fewer.")

    return {
        "name": name,
        "greeting": "",
        "topic": topic,
        "research_plan": [],
        "search_results": [],
        "findings": [],
        "pending_search_results": [],
        "research_sufficient": False,
        "coverage_assessment": "",
        "missing_aspects": [],
        "follow_up_queries": [],
        "retry_count": 0,
        "max_retries": max_retries,
        "response": "",
        "error": "",
    }


def summarise_update(node: str, update: dict[str, Any]) -> dict[str, Any]:
    """Describe one node's output without sending full search content to the client."""

    summary: dict[str, Any] = {"node": node}

    if "research_plan" in update:
        summary["queries"] = len(update["research_plan"])
    if "search_results" in update:
        summary["results"] = len(update["search_results"])
    if "findings" in update:
        summary["findings"] = len(update["findings"])
    if "research_sufficient" in update:
        summary["sufficient"] = bool(update["research_sufficient"])
        summary["missing"] = len(update.get("missing_aspects", []))
    if "retry_count" in update:
        summary["retry"] = update["retry_count"]
    if "response" in update and update["response"]:
        summary["report_ready"] = True

    return summary


def stream_research(graph, state: ResearchState) -> Iterator[dict[str, Any]]:
    """Run the graph and yield one event per node, then a final result event."""

    final_response = ""
    final_error = ""

    for chunk in graph.stream(state, stream_mode="updates"):
        for node, update in chunk.items():
            if not isinstance(update, dict):
                continue
            yield {"type": "node", **summarise_update(node, update)}
            if update.get("response"):
                final_response = update["response"]
            if update.get("error"):
                final_error = update["error"]

    yield {"type": "result", "response": final_response, "error": final_error}
