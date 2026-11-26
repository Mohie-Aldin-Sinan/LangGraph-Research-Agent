import json

from fastapi.testclient import TestClient

import server


def parse_events(body: str):
    return [json.loads(line[len("data: "):]) for line in body.splitlines() if line.startswith("data: ")]


def test_research_is_refused_without_api_keys(monkeypatch):
    monkeypatch.delenv("TAVILY_API_KEY", raising=False)
    monkeypatch.delenv("GROQ_API_KEY", raising=False)
    client = TestClient(server.app)
    response = client.get("/api/research", params={"topic": "agents"})
    assert response.status_code == 503


def test_research_streams_node_events_then_a_result(monkeypatch):
    monkeypatch.setenv("TAVILY_API_KEY", "test")
    monkeypatch.setenv("GROQ_API_KEY", "test")

    class FakeGraph:
        def stream(self, _state, stream_mode):
            yield {"plan_research": {"research_plan": ["a", "b"]}}
            yield {"prepare_response": {"response": "# Report", "error": ""}}

    monkeypatch.setattr(server, "research_graph", FakeGraph())
    client = TestClient(server.app)

    response = client.get("/api/research", params={"topic": "agents"})
    events = parse_events(response.text)

    assert response.headers["content-type"].startswith("text/event-stream")
    assert events[0] == {"type": "node", "node": "plan_research", "queries": 2}
    assert events[-1] == {"type": "result", "response": "# Report", "error": ""}


def test_internal_errors_are_not_leaked_to_the_browser(monkeypatch):
    monkeypatch.setenv("TAVILY_API_KEY", "test")
    monkeypatch.setenv("GROQ_API_KEY", "test")

    class BrokenGraph:
        def stream(self, _state, stream_mode):
            raise RuntimeError("secret provider detail")
            yield  # pragma: no cover

    monkeypatch.setattr(server, "research_graph", BrokenGraph())
    client = TestClient(server.app)

    events = parse_events(client.get("/api/research", params={"topic": "agents"}).text)

    assert events[-1]["type"] == "error"
    assert "secret" not in events[-1]["message"]
