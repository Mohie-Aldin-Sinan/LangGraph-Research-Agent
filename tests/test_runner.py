import pytest

from app.runner import InvalidRequest, make_initial_state, summarise_update


def test_initial_state_is_trimmed_and_defaults_the_name():
    state = make_initial_state("  vector databases  ", "   ")
    assert state["topic"] == "vector databases"
    assert state["name"] == "Researcher"


@pytest.mark.parametrize("topic", ["", "   "])
def test_empty_topic_is_rejected(topic):
    with pytest.raises(InvalidRequest):
        make_initial_state(topic)


def test_overlong_topic_is_rejected():
    with pytest.raises(InvalidRequest):
        make_initial_state("x" * 201)


def test_summary_reports_counts_without_content():
    summary = summarise_update(
        "search_research",
        {"search_results": [{"content": "secret body text"}] * 3},
    )
    assert summary == {"node": "search_research", "results": 3}
    assert "secret" not in str(summary)
