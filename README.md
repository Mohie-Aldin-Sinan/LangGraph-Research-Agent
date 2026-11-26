# Research Agent

A LangGraph agent that researches a topic on the web and writes a cited report. It plans its own search queries, reads the results, asks an LLM whether the coverage is good enough, and loops back for follow-up searches when it isn't. A small web page shows each step as it runs.

## How it works

```
greet → plan → search → extract → evaluate ─┬─→ report
                          ▲                 │
                          └── follow-up ◄───┘  (only when coverage has gaps)
```

| Step | What it does |
|---|---|
| **Plan** | Writes three search queries for the topic. |
| **Search** | Runs each query with Tavily and removes duplicate results, matching URLs regardless of case or trailing slash. |
| **Extract** | Keeps results that have usable text and tidies their titles and sources. |
| **Evaluate** | An LLM with a structured schema judges whether the findings cover the topic, lists missing aspects, and proposes up to three follow-up queries. It samples up to eight findings spread across the set. |
| **Follow up** | Runs the proposed queries and sends the new results back through extraction and evaluation. |
| **Report** | Writes the answer as markdown with each source linked. |

The loop stops after two retries. If coverage is still incomplete then, the report is written with its gaps listed.

Retrieved web content is treated as untrusted data. The evaluation prompt tells the model to ignore any instructions found in sources. This reduces the risk of prompt injection but does not remove it, so check important claims against the sources.

## Requirements

- Python 3.13 (the version the project was tested with)
- A [Tavily](https://tavily.com) API key for web search
- A [Groq](https://console.groq.com) API key for the language model

## Setup

```bash
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env          # then add your keys
```

## Run from the command line

```bash
python main.py "retrieval-augmented generation" --name Ada
```

## Run the web app

Start the API:

```bash
uvicorn server:app --port 8001
```

In another terminal, start the front end:

```bash
cd web
npm install
npm run dev
```

Open http://localhost:5173. Requests to `/api` are forwarded to the API on port 8001.

The API also has `GET /api/research?topic=…`, which streams one server-sent event per graph step and a final `result` event. `GET /health` reports whether the keys are configured.

## Tests

```bash
pytest                 # 20 tests, offline; search and the LLM are replaced with fakes
cd web && npm test     # reducer tests for the run view
```

## Project layout

```
app/
  graph.py       the LangGraph definition
  nodes.py       each step of the graph
  state.py       the shared state schema
  runner.py      run setup, input checks and streaming helpers
  tools.py       Tavily search
  llm.py         Groq chat model
server.py        FastAPI streaming endpoint
main.py          command-line entry point
web/             React front end showing the live graph
tests/           backend tests
```

## Configuration

| Variable | Required | Default |
|---|---|---|
| `TAVILY_API_KEY` | yes | none |
| `GROQ_API_KEY` | yes | none |
| `GROQ_MODEL` | no | `openai/gpt-oss-120b` |

## Limitations

- Search results depend on what Tavily returns, and the model's judgement can vary between runs.
- Only the first eight findings are sent to the evaluator, so very broad topics may be judged on a sample.
- There is no caching, so every run makes fresh search and model calls.
