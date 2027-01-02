"""Unit tests for course-scoped vector retrieval and configuration."""

from __future__ import annotations

from contextlib import nullcontext
from unittest.mock import MagicMock
from uuid import uuid4

import psycopg
import pytest
from psycopg import errors as pg_errors

from backend.config import RAG_EMBEDDING_DIMENSIONS
from backend.services.providers.embedding_provider import EmbeddingInvalidResponseError
from backend.services.retrieval import (
    RetrievalDatabaseError,
    RetrievalTimeoutError,
    search_course_chunks,
)


def _valid_embedding(dim: int = RAG_EMBEDDING_DIMENSIONS) -> list[float]:
    vec = [0.0] * dim
    vec[0] = 1.0
    return vec


def _make_mock_connection(fetchall_rows=None, fetchone_values=None):
    cursor = MagicMock()
    cursor.fetchall.return_value = fetchall_rows if fetchall_rows is not None else []
    if fetchone_values is not None:
        cursor.fetchone.side_effect = list(fetchone_values)
    else:
        cursor.fetchone.return_value = (10,)

    connection = MagicMock()
    connection.cursor.return_value = nullcontext(cursor)
    connection.transaction.return_value = nullcontext()
    provider = MagicMock(return_value=nullcontext(connection))
    return provider, connection, cursor


def test_rejects_invalid_inputs_before_db_access() -> None:
    provider, _, cursor = _make_mock_connection()
    emb = _valid_embedding()

    with pytest.raises(ValueError, match="course_id"):
        search_course_chunks(0, emb, connection_provider=provider)
    with pytest.raises(ValueError, match="course_id"):
        search_course_chunks(True, emb, connection_provider=provider)  # type: ignore[arg-type]
    with pytest.raises(ValueError, match="k must be"):
        search_course_chunks(1, emb, k=0, connection_provider=provider)
    with pytest.raises(ValueError, match="min_similarity"):
        search_course_chunks(1, emb, min_similarity=1.5, connection_provider=provider)
    with pytest.raises(ValueError, match="min_similarity"):
        search_course_chunks(1, emb, min_similarity=float("nan"), connection_provider=provider)
    with pytest.raises(ValueError, match="iterative_scan"):
        search_course_chunks(1, emb, iterative_scan="invalid", connection_provider=provider)

    cursor.execute.assert_not_called()


def test_dimension_mismatch_raises_typed_error_without_db_access() -> None:
    provider, _, cursor = _make_mock_connection()
    wrong_dim = [0.1] * (RAG_EMBEDDING_DIMENSIONS - 1)

    with pytest.raises(EmbeddingInvalidResponseError):
        search_course_chunks(1, wrong_dim, connection_provider=provider)

    cursor.execute.assert_not_called()


def test_clamps_k_to_max_k_and_maps_citations() -> None:
    material_id = uuid4()
    row = (
        uuid4(),
        42,
        7,
        "Intro Lesson",
        "Module 1",
        material_id,
        "Slides.pdf",
        "material",
        str(material_id),
        3,
        "Chunk body text",
        {
            "heading_path": {
                "course": "Python",
                "module": "Module 1",
                "lesson": "Intro Lesson",
                "headings": ["Basics"],
            },
            "page_range": [4, 5],
        },
        0.15,
    )
    provider, _, cursor = _make_mock_connection(
        fetchall_rows=[row],
        fetchone_values=[(10,)],
    )

    results = search_course_chunks(
        42,
        _valid_embedding(),
        k=99,
        min_similarity=0.5,
        max_k=5,
        exact_search_threshold=50,
        connection_provider=provider,
    )

    assert len(results) == 1
    item = results[0]
    assert item.text == "Chunk body text"
    assert item.score == pytest.approx(0.85)
    assert item.source_type == "material"
    assert item.source_key == str(material_id)
    assert item.index == 3
    assert item.citation["course_id"] == 42
    assert item.citation["lesson_id"] == 7
    assert item.citation["lesson_title"] == "Intro Lesson"
    assert item.citation["module_title"] == "Module 1"
    assert item.citation["material_id"] == str(material_id)
    assert item.citation["material_title"] == "Slides.pdf"
    assert item.citation["page_range"] == [4, 5]
    assert item.citation["page_number"] == 4
    assert item.citation["heading_path"]["headings"] == ["Basics"]

    # Last executed query is the exact search query with LIMIT clamped to 5.
    search_call_params = cursor.execute.call_args_list[-1].args[1]
    assert search_call_params[-1] == 5


def test_ann_path_applies_local_hnsw_settings() -> None:
    provider, _, cursor = _make_mock_connection(
        fetchall_rows=[],
        fetchone_values=[(501,), ("0.8.7",)],
    )

    results = search_course_chunks(
        1,
        _valid_embedding(),
        k=4,
        min_similarity=0.7,
        ef_search=120,
        iterative_scan="strict_order",
        exact_search_threshold=500,
        connection_provider=provider,
    )

    assert results == []
    executed_sql = [call.args[0] for call in cursor.execute.call_args_list]
    assert any("REPEATABLE READ, READ ONLY" in sql for sql in executed_sql)
    assert any("set_config('statement_timeout'" in sql for sql in executed_sql)
    assert any("set_config('hnsw.ef_search'" in sql for sql in executed_sql)
    assert any("set_config('hnsw.iterative_scan'" in sql for sql in executed_sql)


def test_statement_timeout_raises_safe_retrieval_timeout_error() -> None:
    provider, _, cursor = _make_mock_connection()
    cursor.execute.side_effect = pg_errors.QueryCanceled(
        "canceling statement due to statement timeout"
    )

    with pytest.raises(RetrievalTimeoutError, match="timed out") as exc_info:
        search_course_chunks(1, _valid_embedding(), connection_provider=provider)

    assert "SELECT" not in str(exc_info.value)


def test_database_error_raises_safe_retrieval_database_error() -> None:
    provider, _, cursor = _make_mock_connection()
    cursor.execute.side_effect = psycopg.OperationalError("connection to server at 10.0.0.1 failed")

    with pytest.raises(RetrievalDatabaseError, match="failed") as exc_info:
        search_course_chunks(1, _valid_embedding(), connection_provider=provider)

    assert "10.0.0.1" not in str(exc_info.value)


def test_retrieval_config_validation_rejects_invalid_settings(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    import importlib
    import backend.config as config_mod

    monkeypatch.setenv("GEMINI_API_KEY", "test-key")
    monkeypatch.setenv("AI_SERVICE_KEY", "valid-service-key")
    monkeypatch.setenv("RAG_ENABLED", "true")
    monkeypatch.setenv("RAG_HNSW_ITERATIVE_SCAN", "bogus")
    importlib.reload(config_mod)
    try:
        with pytest.raises(ValueError, match="RAG_HNSW_ITERATIVE_SCAN"):
            config_mod.validate_config()
    finally:
        monkeypatch.delenv("RAG_HNSW_ITERATIVE_SCAN", raising=False)
        monkeypatch.delenv("RAG_ENABLED", raising=False)
        importlib.reload(config_mod)
