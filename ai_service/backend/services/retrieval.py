"""Course-scoped pgvector similarity search for RAG retrieval."""

from __future__ import annotations

import math
from collections.abc import Callable, Sequence
from contextlib import AbstractContextManager
from typing import Any

import psycopg
from psycopg import errors as pg_errors

from backend.config import (
    RAG_EMBEDDING_DIMENSIONS,
    RAG_EMBEDDING_MODEL,
    RAG_EXACT_SEARCH_THRESHOLD,
    RAG_HNSW_EF_SEARCH,
    RAG_HNSW_ITERATIVE_SCAN,
    RAG_MAX_TOP_K,
    RAG_SEARCH_STATEMENT_TIMEOUT_MS,
    RAG_SIMILARITY_THRESHOLD,
    RAG_TOP_K,
)
from backend.db import get_db_connection
from backend.services.embedding_guards import assert_embedding_vector_length
from backend.services.rag_context import RetrievedChunk
from backend.utils.logging_utils import log_event

VALID_ITERATIVE_SCAN_MODES = frozenset({"off", "strict_order", "relaxed_order"})


class RetrievalError(RuntimeError):
    """Base class for safe retrieval errors without SQL or content leakage."""


class RetrievalTimeoutError(RetrievalError):
    """Raised when vector similarity search exceeds the configured statement timeout."""


class RetrievalDatabaseError(RetrievalError):
    """Raised when vector similarity search fails due to a database error."""


def _parse_pgvector_version(version_str: str | None) -> tuple[int, ...]:
    if not version_str:
        return ()
    parts: list[int] = []
    for token in version_str.strip().split("."):
        digits = "".join(ch for ch in token if ch.isdigit())
        if not digits:
            break
        parts.append(int(digits))
    return tuple(parts)


def _supports_iterative_scan(cursor: Any) -> bool:
    cursor.execute("SELECT extversion FROM pg_extension WHERE extname = 'vector' LIMIT 1")
    row = cursor.fetchone()
    if not row or not row[0]:
        return False
    return _parse_pgvector_version(str(row[0])) >= (0, 8, 0)


def _build_citation(
    *,
    course_id: int,
    lesson_id: Any,
    lesson_title: Any,
    module_title: Any,
    material_id: Any,
    material_title: Any,
    raw_metadata: Any,
) -> dict[str, Any]:
    metadata = raw_metadata if isinstance(raw_metadata, dict) else {}
    heading_path = metadata.get("heading_path")
    page_range = metadata.get("page_range")

    if not lesson_title and isinstance(heading_path, dict):
        lesson_title = heading_path.get("lesson")
    if not module_title and isinstance(heading_path, dict):
        module_title = heading_path.get("module")

    page_number = None
    if isinstance(page_range, (list, tuple)) and page_range:
        page_number = page_range[0]
    elif isinstance(page_range, int):
        page_number = page_range

    return {
        "course_id": course_id,
        "lesson_id": int(lesson_id) if lesson_id is not None else None,
        "lesson_title": lesson_title,
        "module_title": module_title,
        "material_id": str(material_id) if material_id is not None else None,
        "material_title": material_title,
        "page_range": page_range,
        "page_number": page_number,
        "heading_path": heading_path,
    }


def search_course_chunks(
    course_id: int,
    query_embedding: Sequence[float],
    k: int = RAG_TOP_K,
    min_similarity: float = RAG_SIMILARITY_THRESHOLD,
    *,
    connection_provider: Callable[[], AbstractContextManager[Any]] = get_db_connection,
    embedding_model: str = RAG_EMBEDDING_MODEL,
    expected_dimensions: int = RAG_EMBEDDING_DIMENSIONS,
    max_k: int = RAG_MAX_TOP_K,
    statement_timeout_ms: int = RAG_SEARCH_STATEMENT_TIMEOUT_MS,
    ef_search: int = RAG_HNSW_EF_SEARCH,
    iterative_scan: str = RAG_HNSW_ITERATIVE_SCAN,
    exact_search_threshold: int = RAG_EXACT_SEARCH_THRESHOLD,
) -> list[RetrievedChunk]:
    """Search published course chunks by cosine similarity within a single course."""
    if isinstance(course_id, bool) or not isinstance(course_id, int) or course_id <= 0:
        raise ValueError("course_id must be a positive integer.")

    if isinstance(k, bool) or not isinstance(k, int) or k <= 0:
        raise ValueError("k must be a positive integer.")

    if isinstance(max_k, bool) or not isinstance(max_k, int) or max_k <= 0:
        raise ValueError("max_k must be a positive integer.")

    if (
        isinstance(min_similarity, bool)
        or not isinstance(min_similarity, (int, float))
        or not math.isfinite(float(min_similarity))
        or not (0.0 <= float(min_similarity) <= 1.0)
    ):
        raise ValueError("min_similarity must be between 0.0 and 1.0.")

    if not isinstance(embedding_model, str) or not embedding_model.strip():
        raise ValueError("embedding_model must be a non-empty string.")

    if statement_timeout_ms <= 0:
        raise ValueError("statement_timeout_ms must be positive.")

    if ef_search <= 0:
        raise ValueError("ef_search must be positive.")

    normalized_iter_scan = iterative_scan.strip().lower()
    if normalized_iter_scan not in VALID_ITERATIVE_SCAN_MODES:
        raise ValueError("iterative_scan must be one of: off, strict_order, relaxed_order.")

    if exact_search_threshold < 0:
        raise ValueError("exact_search_threshold must be non-negative.")

    validated_embedding = assert_embedding_vector_length(
        query_embedding,
        expected_dimensions=expected_dimensions,
    )
    effective_k = min(k, max_k)
    threshold = float(min_similarity)

    bounded_count_sql = """
        SELECT COUNT(*)
        FROM (
            SELECT 1
            FROM "CourseChunks" cc
            INNER JOIN "Courses" c ON c."id" = cc."courseId"
            WHERE cc."courseId" = %s
              AND c."status" = 'published'
              AND cc."embeddingModel" = %s
            LIMIT %s
        ) AS bounded_course_chunks
    """

    exact_sql = """
        SELECT
            cc."id",
            cc."courseId",
            COALESCE(cc."lessonId", cm."lessonId") AS lesson_id,
            l."title" AS lesson_title,
            m."title" AS module_title,
            cc."materialId",
            cm."title" AS material_title,
            cc."sourceType",
            cc."sourceKey",
            cc."chunkIndex",
            cc."content",
            cc."metadata",
            (cc."embedding" <=> %s::vector) AS cosine_distance
        FROM "CourseChunks" cc
        INNER JOIN "Courses" c ON c."id" = cc."courseId"
        LEFT JOIN "CourseMaterials" cm ON cm."id" = cc."materialId"
        LEFT JOIN "Lessons" l ON l."id" = COALESCE(cc."lessonId", cm."lessonId")
        LEFT JOIN "Modules" m ON m."id" = l."moduleId"
        WHERE cc."courseId" = %s
          AND c."status" = 'published'
          AND cc."embeddingModel" = %s
          AND (1.0 - (cc."embedding" <=> %s::vector)) >= %s
        ORDER BY (cc."embedding" <=> %s::vector) + 0.0 ASC, cc."id" ASC
        LIMIT %s
    """

    ann_sql = """
        WITH ann_candidates AS (
            SELECT
                cc."id",
                cc."courseId",
                COALESCE(cc."lessonId", cm."lessonId") AS lesson_id,
                l."title" AS lesson_title,
                m."title" AS module_title,
                cc."materialId",
                cm."title" AS material_title,
                cc."sourceType",
                cc."sourceKey",
                cc."chunkIndex",
                cc."content",
                cc."metadata",
                (cc."embedding" <=> %s::vector) AS cosine_distance
            FROM "CourseChunks" cc
            INNER JOIN "Courses" c ON c."id" = cc."courseId"
            LEFT JOIN "CourseMaterials" cm ON cm."id" = cc."materialId"
            LEFT JOIN "Lessons" l ON l."id" = COALESCE(cc."lessonId", cm."lessonId")
            LEFT JOIN "Modules" m ON m."id" = l."moduleId"
            WHERE cc."courseId" = %s
              AND c."status" = 'published'
              AND cc."embeddingModel" = %s
            ORDER BY cc."embedding" <=> %s::vector ASC
            LIMIT %s
        )
        SELECT
            "id",
            "courseId",
            lesson_id,
            lesson_title,
            module_title,
            "materialId",
            material_title,
            "sourceType",
            "sourceKey",
            "chunkIndex",
            "content",
            "metadata",
            cosine_distance
        FROM ann_candidates
        WHERE (1.0 - cosine_distance) >= %s
        ORDER BY cosine_distance ASC, "id" ASC
    """

    try:
        with connection_provider() as connection:
            with connection.transaction():
                with connection.cursor() as cursor:
                    cursor.execute("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY")
                    cursor.execute(
                        "SELECT set_config('statement_timeout', %s, true)",
                        (str(statement_timeout_ms),),
                    )

                    use_exact = False
                    if exact_search_threshold > 0:
                        cursor.execute(
                            bounded_count_sql,
                            (course_id, embedding_model, exact_search_threshold + 1),
                        )
                        count_row = cursor.fetchone()
                        bounded_count = int(count_row[0]) if count_row and count_row[0] else 0
                        if bounded_count == 0:
                            return []
                        use_exact = bounded_count <= exact_search_threshold

                    if use_exact:
                        cursor.execute(
                            exact_sql,
                            (
                                validated_embedding,
                                course_id,
                                embedding_model,
                                validated_embedding,
                                threshold,
                                validated_embedding,
                                effective_k,
                            ),
                        )
                    else:
                        # Ensure the pgvector library is loaded in this session before setting GUCs.
                        cursor.execute("SELECT NULL::vector")
                        cursor.execute(
                            "SELECT set_config('hnsw.ef_search', %s, true)",
                            (str(ef_search),),
                        )
                        if _supports_iterative_scan(cursor):
                            cursor.execute(
                                "SELECT set_config('hnsw.iterative_scan', %s, true)",
                                (normalized_iter_scan,),
                            )
                        cursor.execute(
                            ann_sql,
                            (
                                validated_embedding,
                                course_id,
                                embedding_model,
                                validated_embedding,
                                effective_k,
                                threshold,
                            ),
                        )

                    rows = cursor.fetchall()
    except pg_errors.QueryCanceled as exc:
        log_event(
            "WARN",
            "Course chunk similarity search timed out",
            course_id=course_id,
            k=effective_k,
        )
        raise RetrievalTimeoutError("Vector similarity search timed out.") from exc
    except psycopg.Error as exc:
        log_event(
            "ERROR",
            "Course chunk similarity search failed",
            course_id=course_id,
            error_type=type(exc).__name__,
        )
        raise RetrievalDatabaseError("Vector similarity search failed.") from exc

    results: list[RetrievedChunk] = []
    for row in rows:
        (
            _chunk_id,
            row_course_id,
            lesson_id,
            lesson_title,
            module_title,
            material_id,
            material_title,
            source_type,
            source_key,
            chunk_index,
            content,
            metadata,
            cosine_distance,
        ) = row
        similarity = 1.0 - float(cosine_distance)
        results.append(
            RetrievedChunk(
                source_type=str(source_type),
                source_key=str(source_key),
                index=int(chunk_index),
                text=str(content),
                score=similarity,
                citation=_build_citation(
                    course_id=int(row_course_id),
                    lesson_id=lesson_id,
                    lesson_title=lesson_title,
                    module_title=module_title,
                    material_id=material_id,
                    material_title=material_title,
                    raw_metadata=metadata,
                ),
            )
        )

    return results
