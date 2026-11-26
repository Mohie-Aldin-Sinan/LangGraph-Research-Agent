"""Web API that streams a research run to the browser as server-sent events.

Run with:  uvicorn server:app --port 8001
"""

import json
import logging
import os
from collections.abc import Iterator
from typing import Any

from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, Query
from fastapi.responses import StreamingResponse

load_dotenv()

from app.graph import research_graph  # noqa: E402
from app.runner import NODE_ORDER, InvalidRequest, make_initial_state, stream_research  # noqa: E402

app = FastAPI(title="Research Agent API", version="0.1.0")
logger = logging.getLogger("research-agent")


@app.get("/health")
def health() -> dict[str, Any]:
    return {
        "status": "ok",
        "keys_configured": bool(os.getenv("TAVILY_API_KEY") and os.getenv("GROQ_API_KEY")),
        "nodes": NODE_ORDER,
    }


def _sse(event: dict[str, Any]) -> str:
    return f"data: {json.dumps(event)}\n\n"


def _event_stream(topic: str) -> Iterator[str]:
    try:
        state = make_initial_state(topic)
    except InvalidRequest as error:
        yield _sse({"type": "error", "message": str(error)})
        return

    try:
        for event in stream_research(research_graph, state):
            yield _sse(event)
    except Exception:
        # Keep provider and internal details out of the browser; they belong in server logs.
        logger.exception("Research run failed")
        yield _sse({"type": "error", "message": "The research run failed. Please try again."})


@app.get("/api/research")
def research(topic: str = Query(..., min_length=1, max_length=200)) -> StreamingResponse:
    if not os.getenv("TAVILY_API_KEY") or not os.getenv("GROQ_API_KEY"):
        raise HTTPException(status_code=503, detail="Server is missing API keys.")

    return StreamingResponse(
        _event_stream(topic),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )
