"""End-to-end graph behaviour with web search and the LLM replaced by fakes.

These tests run offline and without API keys.
"""

from types import SimpleNamespace

import pytest

import app.nodes as nodes
from app.graph import research_graph
from app.nodes import get_result_key, prepare_response, route_research


def base_state(**overrides):
    state = {
        "name": "Ada",
        "greeting": "Hello, Ada!",
        "topic": "AI agents",
        "research_plan": ["Find reliable information about AI agents"],
        "search_results": [],
        "findings": [],
        "pending_search_results": [],
        "research_sufficient": False,
        "coverage_assessment": "",
        "missing_aspects": [],
        "follow_up_queries": [],
        "retry_count": 0,
        "max_retries": 2,
        "response": "",
        "error": "",
    }
    state.update(overrides)
    return state


def test_result_keys_ignore_case_and_trailing_slashes():
    a = get_result_key({"url": "https://Example.com/post/"})
    b = get_result_key({"url": "https://example.com/post"})
    assert a == b


def test_result_key_falls_back_to_title_and_content():
    key = get_result_key({"title": "  Hello  World ", "content": "Some   text"})
    assert key == "hello world|some text"


def test_route_continues_when_research_is_sufficient():
    assert route_research(base_state(research_sufficient=True)) == "continue"


def test_route_stops_after_max_retries():
    state = base_state(
        research_sufficient=False,
        follow_up_queries=["more"],
        retry_count=2,
        max_retries=2,
    )
    assert route_research(state) == "continue"


def test_route_retries_when_gaps_remain():
    state = base_state(
        research_sufficient=False,
        follow_up_queries=["more"],
        retry_count=0,
        max_retries=2,
    )
    assert route_research(state) == "retry"


def test_no_findings_produces_an_error_not_a_report():
    result = prepare_response(base_state(findings=[]))
    assert result["response"] == ""
    assert "No useful findings" in result["error"]


def test_search_deduplicates_results_across_queries(monkeypatch):
    calls = []

    def fake_search(query):
        calls.append(query)
        return {
            "results": [
                {"title": "Same", "url": "https://example.com/a", "content": "x"},
                {"title": "Other", "url": "https://example.com/b", "content": "y"},
            ]
        }

    monkeypatch.setattr(nodes, "search_web", fake_search)
    state = base_state(research_plan=["one", "two", "three"])

    result = nodes.search_research(state)

    assert len(calls) == 3
    assert len(result["search_results"]) == 2


class FakeEvaluation:
    def __init__(self, sufficient):
        self.research_sufficient = sufficient
        self.coverage_assessment = "Covers the basics."
        self.missing_aspects = []
        self.follow_up_queries = []


class FakeStructuredModel:
    def __init__(self, sufficient):
        self.sufficient = sufficient

    def invoke(self, _prompt):
        return FakeEvaluation(self.sufficient)


class FakeChatModel:
    def __init__(self, sufficient):
        self.sufficient = sufficient

    def with_structured_output(self, *_args, **_kwargs):
        return FakeStructuredModel(self.sufficient)


def test_full_graph_produces_a_report(monkeypatch):
    def fake_search(query):
        return {
            "results": [
                {
                    "title": f"Source for {query}",
                    "url": f"https://example.com/{abs(hash(query))}",
                    "content": "AI agents plan, act and use tools.",
                }
            ]
        }

    monkeypatch.setattr(nodes, "search_web", fake_search)
    monkeypatch.setattr(nodes, "get_chat_model", lambda: FakeChatModel(sufficient=True))

    result = research_graph.invoke(base_state())

    assert result["error"] == ""
    assert "# Research Report: AI agents" in result["response"]
    assert "https://example.com/" in result["response"]


def test_graph_reports_failure_when_search_finds_nothing(monkeypatch):
    monkeypatch.setattr(nodes, "search_web", lambda _q: {"results": []})
    monkeypatch.setattr(nodes, "get_chat_model", lambda: FakeChatModel(sufficient=False))

    result = research_graph.invoke(base_state())

    assert result["response"] == ""
    assert result["error"]


def test_graph_wires_the_expected_nodes():
    names = set(research_graph.get_graph().nodes)
    assert {"plan_research", "search_research", "extract_findings", "evaluate_research",
            "search_follow_up", "prepare_response"} <= names
