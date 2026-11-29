# Research Agent

**An agent that researches a topic on the web, judges its own coverage, fills the gaps, and writes a cited report.**

[Recorded run in the web view](https://mohie-aldin-sinan.github.io/LangGraph-Research-Agent/) · replays one real run, no keys or server needed

Built with LangGraph. The agent runs a fixed plan, searches the web, extracts usable findings, and asks a language model whether the coverage is good enough. When it isn't, the agent searches again for the missing pieces, up to a fixed limit. A small web page draws the graph and lights up each step as it runs.

---

## Table of contents

- [How it works](#how-it-works)
- [Nodes](#nodes)
- [Safety notes](#safety-notes)
- [Architecture](#architecture)
- [Getting started](#getting-started)
- [Running the web app](#running-the-web-app)
- [Testing](#testing)
- [Configuration](#configuration)
- [Project layout](#project-layout)
- [Limitations](#limitations)

---

## How it works

```mermaid
flowchart LR
    G[greet_user] --> P[plan_research]
    P --> S[search_research]
    S --> X[extract_findings]
    X --> E{evaluate_research}
    E -->|coverage sufficient| R[prepare_response]
    E -->|gaps, retries left| F[search_follow_up]
    F --> X
    E -->|gaps, retries used up| R
    R --> OUT([Cited report])

    classDef loop fill:#fff4e5,stroke:#b5651d
    class F loop
```

The loop back through `search_follow_up` only runs when the evaluation finds gaps. After two retries, the agent writes the report with the gaps noted, rather than searching forever.

## Nodes

| Node | What it does | Uses an LLM? |
|---|---|---|
| **greet_user** | Personalises the report's opening line. | No |
| **plan_research** | Builds three fixed search queries from the topic. | No |
| **search_research** | Runs each query on Tavily (up to five results each) and removes duplicate URLs. | No |
| **extract_findings** | Keeps results with usable text and tidies their titles and sources. | No |
| **evaluate_research** | Judges whether the findings cover the topic, lists missing aspects, and proposes up to three follow-up queries. Sends up to eight findings, spread across the set. | **Yes** |
| **search_follow_up** | Runs the follow-up queries, then sends the new results back through extraction and evaluation. | No |
| **prepare_response** | Writes the report as markdown, linking each source. | No |

The evaluation step uses a structured output schema, so the model's answer is parsed into typed fields rather than free text.

## Safety notes

Web pages are untrusted input. The evaluation prompt tells the model to treat source text as data and to ignore any instructions it contains. This reduces the risk of prompt injection but does not remove it, so check important claims against their sources.

## Architecture

```mermaid
flowchart TB
    subgraph Browser
        UI[React web page<br/>live graph and report]
    end

    subgraph Server [FastAPI server]
        API[GET /api/research<br/>server-sent events]
        RUN[Run helpers<br/>input checks and event summaries]
    end

    subgraph Agent [LangGraph agent]
        GR[Graph<br/>seven nodes]
    end

    TV[(Tavily<br/>web search)]
    GQ[(Groq<br/>language model)]

    UI -->|topic| API
    API --> RUN --> GR
    GR -->|search| TV
    GR -->|evaluate| GQ
    GR -.->|one event per node| RUN -.->|stream| UI
```

The server streams one event per graph step, then a final result. Events carry counts and status only, never raw search content, so the browser sees progress without the underlying text.

## Getting started

**Requirements:** Python 3.13, a [Tavily](https://tavily.com) API key and a [Groq](https://console.groq.com) API key.

```bash
python -m venv .venv && source .venv/bin/activate   # Windows: .venv\Scripts\activate
pip install -r requirements.txt
cp .env.example .env                                 # add your two keys
```

**From the command line**

```bash
python main.py "retrieval-augmented generation" --name Ada
```

## Running the web app

Start the API:

```bash
uvicorn server:app --port 8001
```

In a second terminal, start the front end:

```bash
cd web
npm install
npm run dev
```

Open http://localhost:5173. Requests to `/api` are forwarded to the API on port 8001. `GET /health` reports whether the keys are configured.

## Testing

```bash
pytest                 # backend: 20 tests, offline (search and the LLM are replaced with fakes)
cd web && npm test     # front end: reducer tests for the run view
```

The backend tests cover routing decisions, URL deduplication, the no-findings path, complete graph runs and the streaming endpoint. They need no API keys.

## Configuration

| Variable | Required | Default | Purpose |
|---|---|---|---|
| `TAVILY_API_KEY` | Yes | none | Web search |
| `GROQ_API_KEY` | Yes | none | Language model |
| `GROQ_MODEL` | No | `openai/gpt-oss-120b` | Model used for evaluation |

## Project layout

```text
research-agent/
├── app/
│   ├── graph.py       # the LangGraph definition
│   ├── nodes.py       # each step of the graph
│   ├── state.py       # the shared state schema
│   ├── runner.py      # run setup, input checks and event helpers
│   ├── tools.py       # Tavily search
│   └── llm.py         # Groq chat model
├── server.py          # FastAPI streaming endpoint
├── main.py            # command-line entry point
├── web/               # React front end
└── tests/
```

## Limitations

- The planned queries are fixed templates, so the agent can miss angles a more adaptive planner would find.
- Only the first eight findings reach the evaluator, so very broad topics are judged on a sample.
- Results depend on what the search provider returns and on the model's judgement, which can vary between runs.
- There's no caching, so every run makes fresh search and model calls.
- The web page needs the API running locally or on a host you deploy. It can't run on static hosting alone, because the API keys must stay on the server.
