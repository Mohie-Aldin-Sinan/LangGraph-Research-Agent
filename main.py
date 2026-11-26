"""Command-line entry point: python main.py "your topic" [--name NAME]"""

import argparse
import os
import sys

from dotenv import load_dotenv

load_dotenv()


def require_keys() -> None:
    missing = [key for key in ("TAVILY_API_KEY", "GROQ_API_KEY") if not os.getenv(key)]
    if missing:
        sys.exit(f"Missing environment variables: {', '.join(missing)}. Add them to your .env file.")


def main() -> None:
    parser = argparse.ArgumentParser(description="Run the research agent on a topic.")
    parser.add_argument("topic", help="What to research, e.g. 'retrieval-augmented generation'")
    parser.add_argument("--name", default="Researcher", help="Name used in the report greeting")
    args = parser.parse_args()

    require_keys()

    from app.graph import research_graph
    from app.runner import InvalidRequest, make_initial_state

    try:
        state = make_initial_state(args.topic, args.name)
    except InvalidRequest as error:
        sys.exit(str(error))

    result = research_graph.invoke(state)

    if result["error"]:
        sys.exit(f"Research failed: {result['error']}")

    print(result["response"])


if __name__ == "__main__":
    main()
