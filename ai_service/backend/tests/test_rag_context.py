import json

import pytest

from backend.services.rag_context import RetrievedChunk, assemble_context


def chunk(index, text, score=0.9, source="10"):
    return RetrievedChunk(
        source_type="lesson_content",
        source_key=source,
        index=index,
        text=text,
        score=score,
        citation={"lesson_id": int(source), "lesson_title": f"Lesson {source}"},
    )


def test_merges_adjacent_overlapping_chunks_and_preserves_citations():
    result = assemble_context(
        [
            chunk(1, "shared words continue here", 0.99),
            chunk(0, "Introduction with shared words", 0.9),
            chunk(5, "A separate topic", 0.8, "20"),
        ],
        question="Explain",
        max_chars=1000,
    )
    sources = json.loads(result.user_json)["sources"]
    assert sources == [
        {"id": "S1", "text": "Introduction with shared words continue here"},
        {"id": "S2", "text": "A separate topic"},
    ]
    assert result.citations["S1"]["chunk_indices"] == [0, 1]
    assert result.citations["S2"]["lesson_id"] == 20


def test_deduplicates_and_filters_by_threshold_in_rank_order():
    result = assemble_context(
        [
            chunk(0, "one two three four five six seven eight nine ten", 0.8),
            chunk(0, "ONE TWO THREE FOUR FIVE SIX SEVEN EIGHT NINE TEN", 0.99, "20"),
            chunk(1, "unrelated low score", 0.2),
            chunk(0, "another topic entirely", 0.9, "30"),
        ],
        question="What?",
    )
    sources = json.loads(result.user_json)["sources"]
    assert [source["id"] for source in sources] == ["S1", "S2"]
    assert result.citations["S1"]["lesson_id"] == 20
    assert result.dropped == ((0, "duplicate"), (2, "below_threshold_or_empty"))


def test_nonadjacent_chunks_share_a_source_id_without_merging_text():
    result = assemble_context(
        [chunk(4, "Later passage", 0.99), chunk(0, "Earlier passage", 0.9)],
        question="Explain",
    )
    assert json.loads(result.user_json)["sources"] == [
        {"id": "S1", "text": "Earlier passage\n\nLater passage"}
    ]
    assert result.citations["S1"]["chunk_indices"] == [0, 4]


def test_budget_counts_json_escaping_history_and_question():
    result = assemble_context(
        [chunk(0, 'High "rank" 😀 ' * 60, 0.99), chunk(0, "Lower rank", 0.8, "20")],
        question="Explain this",
        history=[{"role": "user", "text": "Earlier question"}],
        max_chars=180,
    )
    assert len(result.user_json) <= 180
    assert result.usable
    assert result.truncated == (0,)
    assert result.dropped == ((1, "budget"),)
    assert json.loads(result.user_json)["sources"][0]["text"].startswith('High "rank"')


def test_history_is_trimmed_from_the_oldest_end():
    result = assemble_context(
        [chunk(0, "A source")],
        question="Explain",
        history=[{"role": "user", "text": "x" * 300}, {"role": "model", "text": "Recent"}],
        max_chars=160,
    )
    assert result.dropped_history == 1
    assert json.loads(result.user_json)["history"] == [{"role": "model", "text": "Recent"}]
    assert result.usable


def test_empty_result_and_source_text_stays_out_of_instruction():
    result = assemble_context([chunk(0, "Unique source text", 0.4)], question="Question")
    assert not result.usable
    assert result.citations == {}
    assert json.loads(result.user_json)["sources"] == []
    result = assemble_context([chunk(0, "Unique source text")], question="Question")
    assert "Unique source text" not in result.system_instruction
    assert "Unique source text" in result.user_json
    assert "150 words" in result.system_instruction


def test_deterministic_and_question_too_large():
    chunks = [chunk(0, "First", 0.8), chunk(0, "Second", 0.8, "20")]
    assert assemble_context(chunks, question="Q") == assemble_context(chunks, question="Q")
    with pytest.raises(ValueError, match="Question exceeds"):
        assemble_context(chunks, question="x" * 200, max_chars=100)
