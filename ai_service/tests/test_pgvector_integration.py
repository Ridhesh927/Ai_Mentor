"""Integration tests verifying pgvector support and course-scoped retrieval."""

from __future__ import annotations

import math
import os
import uuid
from contextlib import contextmanager
from urllib.parse import unquote, urlsplit

import pytest

from backend import db
from backend.config import RAG_EMBEDDING_DIMENSIONS, RAG_EMBEDDING_MODEL
from backend.services.providers.embedding_provider import EmbeddingInvalidResponseError
from backend.services.retrieval import RetrievalTimeoutError, search_course_chunks


def _configure_pool_env_from_url(monkeypatch: pytest.MonkeyPatch, database_url: str) -> None:
    """Map TEST_DATABASE_URL to the local DB_* variables read by backend.db."""
    parsed = urlsplit(database_url)
    database_name = parsed.path.lstrip("/")

    if (
        parsed.scheme not in ("postgres", "postgresql")
        or not parsed.hostname
        or not database_name
        or not parsed.username
    ):
        raise ValueError(
            "TEST_DATABASE_URL must be a valid postgres/postgresql URL "
            "with host, username, and database name."
        )

    # Clear NEON_DATABASE_URL and force non-production mode so backend.db
    # connects exclusively to the configured test database without TLS overrides.
    monkeypatch.delenv("NEON_DATABASE_URL", raising=False)
    monkeypatch.setenv("NODE_ENV", "test")
    monkeypatch.setenv("DB_HOST", parsed.hostname)
    monkeypatch.setenv("DB_PORT", str(parsed.port or 5432))
    monkeypatch.setenv("DB_NAME", unquote(database_name))
    monkeypatch.setenv("DB_USER", unquote(parsed.username))
    monkeypatch.setenv("DB_PASSWORD", unquote(parsed.password or ""))


def _unit_basis(
    dim: int, primary_idx: int, secondary_idx: int = 0, weight: float = 0.0
) -> list[float]:
    vec = [0.0] * dim
    vec[primary_idx] = 1.0
    if weight != 0.0:
        vec[secondary_idx] += weight
    norm = math.sqrt(sum(v * v for v in vec))
    return [v / norm for v in vec]


def _insert_chunk(
    cursor,
    *,
    course_id: int,
    lesson_id: int | None,
    material_id: uuid.UUID | None,
    source_type: str,
    source_key: str,
    chunk_index: int,
    content: str,
    embedding: list[float],
    embedding_model: str = RAG_EMBEDDING_MODEL,
    metadata: str = "{}",
) -> None:
    cursor.execute(
        """
        INSERT INTO "CourseChunks" (
            "courseId", "lessonId", "materialId", "sourceType", "sourceKey",
            "chunkIndex", "content", "contentHash", "tokenEstimate", "metadata",
            "embedding", "embeddingModel", "embeddingDimensions"
        )
        VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s::jsonb, %s, %s, %s)
        """,
        (
            course_id,
            lesson_id,
            material_id,
            source_type,
            source_key,
            chunk_index,
            content,
            f"{course_id:04d}{chunk_index:04d}".ljust(64, "0"),
            10,
            metadata,
            embedding,
            embedding_model,
            len(embedding),
        ),
    )


@pytest.fixture
def rag_pgvector_db(monkeypatch: pytest.MonkeyPatch):
    """Provision an isolated schema with production-matching RAG tables and HNSW index."""
    database_url = os.getenv("TEST_DATABASE_URL", "").strip()
    if not database_url:
        pytest.skip("TEST_DATABASE_URL is not configured; skipping pgvector integration test.")

    _configure_pool_env_from_url(monkeypatch, database_url)
    db.close_database_pool()
    db.open_database_pool()

    schema_name = f"rag_int_{uuid.uuid4().hex[:12]}"

    @contextmanager
    def schema_connection():
        with db.get_db_connection() as conn:
            with conn.cursor() as cur:
                cur.execute(f'SET search_path TO "{schema_name}", public')
            conn.commit()
            yield conn

    try:
        with db.get_db_connection() as conn:
            with conn.cursor() as cur:
                cur.execute("CREATE EXTENSION IF NOT EXISTS vector")
                cur.execute(f'CREATE SCHEMA "{schema_name}"')
                cur.execute(f'SET search_path TO "{schema_name}", public')
                cur.execute(
                    """
                    CREATE TABLE "Courses" (
                        "id" INTEGER PRIMARY KEY,
                        "title" VARCHAR(255) NOT NULL,
                        "status" VARCHAR(32) NOT NULL DEFAULT 'published'
                    )
                    """
                )
                cur.execute(
                    """
                    CREATE TABLE "Modules" (
                        "id" INTEGER PRIMARY KEY,
                        "courseId" INTEGER NOT NULL REFERENCES "Courses"("id") ON DELETE CASCADE,
                        "title" VARCHAR(255) NOT NULL
                    )
                    """
                )
                cur.execute(
                    """
                    CREATE TABLE "Lessons" (
                        "id" INTEGER PRIMARY KEY,
                        "moduleId" INTEGER NOT NULL REFERENCES "Modules"("id") ON DELETE CASCADE,
                        "title" VARCHAR(255) NOT NULL
                    )
                    """
                )
                cur.execute(
                    """
                    CREATE TABLE "CourseMaterials" (
                        "id" UUID PRIMARY KEY,
                        "courseId" INTEGER NOT NULL REFERENCES "Courses"("id") ON DELETE CASCADE,
                        "lessonId" INTEGER REFERENCES "Lessons"("id") ON DELETE SET NULL,
                        "title" VARCHAR(255) NOT NULL
                    )
                    """
                )
                cur.execute(
                    f"""
                    CREATE TABLE "CourseChunks" (
                        "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                        "courseId" INTEGER NOT NULL REFERENCES "Courses"("id") ON DELETE CASCADE,
                        "lessonId" INTEGER REFERENCES "Lessons"("id") ON DELETE CASCADE,
                        "materialId" UUID REFERENCES "CourseMaterials"("id") ON DELETE CASCADE,
                        "sourceType" VARCHAR(20) NOT NULL,
                        "sourceKey" VARCHAR(255) NOT NULL,
                        "chunkIndex" INTEGER NOT NULL,
                        "content" TEXT NOT NULL,
                        "contentHash" CHAR(64) NOT NULL,
                        "tokenEstimate" INTEGER NOT NULL DEFAULT 0,
                        "metadata" JSONB NOT NULL DEFAULT '{{}}'::jsonb,
                        "embedding" vector({RAG_EMBEDDING_DIMENSIONS}) NOT NULL,
                        "embeddingModel" VARCHAR(100) NOT NULL,
                        "embeddingDimensions" INTEGER NOT NULL,
                        CONSTRAINT "CourseChunks_source_unique"
                            UNIQUE ("sourceType", "sourceKey", "chunkIndex")
                    )
                    """
                )
                cur.execute(
                    'CREATE INDEX "CourseChunks_courseId_idx" ON "CourseChunks" ("courseId")'
                )
                cur.execute(
                    'CREATE INDEX "CourseChunks_embedding_hnsw_idx" '
                    'ON "CourseChunks" USING hnsw ("embedding" vector_cosine_ops)'
                )
            conn.commit()

        yield schema_connection
    finally:
        try:
            with db.get_db_connection() as conn:
                with conn.cursor() as cur:
                    cur.execute(f'DROP SCHEMA IF EXISTS "{schema_name}" CASCADE')
                conn.commit()
        finally:
            db.close_database_pool()


@pytest.mark.integration
def test_pgvector_nearest_neighbor_smoke(monkeypatch: pytest.MonkeyPatch) -> None:
    """Verify pgvector extension, vector insert, and nearest-neighbor search."""
    database_url = os.getenv("TEST_DATABASE_URL", "").strip()
    if not database_url:
        pytest.skip("TEST_DATABASE_URL is not configured; skipping pgvector integration test.")

    _configure_pool_env_from_url(monkeypatch, database_url)
    db.close_database_pool()

    try:
        db.open_database_pool()

        with db.get_db_connection() as connection:
            with connection.cursor() as cursor:
                cursor.execute("CREATE EXTENSION IF NOT EXISTS vector")
                cursor.execute(
                    """
                    CREATE TEMP TABLE pgvector_smoke_test (
                        id integer PRIMARY KEY,
                        embedding vector(3) NOT NULL
                    ) ON COMMIT DROP
                    """
                )
                cursor.execute(
                    """
                    INSERT INTO pgvector_smoke_test (id, embedding)
                    VALUES
                        (1, '[1,0,0]'),
                        (2, '[0,1,0]'),
                        (3, '[0.9,0.1,0]')
                    """
                )
                cursor.execute(
                    """
                    SELECT id
                    FROM pgvector_smoke_test
                    ORDER BY embedding <-> %s::vector
                    LIMIT 1
                    """,
                    ("[1,0,0]",),
                )
                row = cursor.fetchone()

        assert row == (1,)
    finally:
        db.close_database_pool()


@pytest.mark.integration
def test_cross_course_isolation(rag_pgvector_db) -> None:
    """Test A: Two courses with near-identical text and embeddings stay strictly isolated."""
    vec_a = _unit_basis(RAG_EMBEDDING_DIMENSIONS, 0)
    vec_b = _unit_basis(RAG_EMBEDDING_DIMENSIONS, 0, secondary_idx=1, weight=0.001)
    mat_a = uuid.uuid4()
    mat_b = uuid.uuid4()

    with rag_pgvector_db() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "INSERT INTO \"Courses\" (\"id\", \"title\", \"status\") VALUES (1, 'Course A', 'published'), (2, 'Course B', 'published')"
            )
            cur.execute(
                'INSERT INTO "Modules" ("id", "courseId", "title") VALUES (10, 1, \'Mod A\'), (20, 2, \'Mod B\')'
            )
            cur.execute(
                'INSERT INTO "Lessons" ("id", "moduleId", "title") VALUES (100, 10, \'Lesson A\'), (200, 20, \'Lesson B\')'
            )
            cur.execute(
                'INSERT INTO "CourseMaterials" ("id", "courseId", "lessonId", "title") VALUES (%s, 1, 100, \'Mat A\'), (%s, 2, 200, \'Mat B\')',
                (mat_a, mat_b),
            )
            _insert_chunk(
                cur,
                course_id=1,
                lesson_id=100,
                material_id=mat_a,
                source_type="material",
                source_key=str(mat_a),
                chunk_index=0,
                content="Course A secret gradient descent notes",
                embedding=vec_a,
                metadata='{"page_range": [2, 3], "heading_path": {"headings": ["Optimization"]}}',
            )
            _insert_chunk(
                cur,
                course_id=2,
                lesson_id=200,
                material_id=mat_b,
                source_type="material",
                source_key=str(mat_b),
                chunk_index=0,
                content="Course B secret gradient descent notes",
                embedding=vec_b,
            )
        conn.commit()

    res_a = search_course_chunks(
        1, vec_b, k=5, min_similarity=0.5, connection_provider=rag_pgvector_db
    )
    assert len(res_a) == 1
    assert res_a[0].citation["course_id"] == 1
    assert res_a[0].text == "Course A secret gradient descent notes"
    assert res_a[0].citation["lesson_title"] == "Lesson A"
    assert res_a[0].citation["module_title"] == "Mod A"
    assert res_a[0].citation["material_title"] == "Mat A"
    assert res_a[0].citation["page_range"] == [2, 3]

    res_b = search_course_chunks(
        2, vec_a, k=5, min_similarity=0.5, connection_provider=rag_pgvector_db
    )
    assert len(res_b) == 1
    assert res_b[0].citation["course_id"] == 2
    assert res_b[0].text == "Course B secret gradient descent notes"


@pytest.mark.integration
def test_course_status_filtering_reflects_db_changes(rag_pgvector_db) -> None:
    """Test B: Published returns chunks; disabled, soft-deleted, and hard-deleted return none."""
    vec = _unit_basis(RAG_EMBEDDING_DIMENSIONS, 0)
    with rag_pgvector_db() as conn:
        with conn.cursor() as cur:
            cur.execute(
                'INSERT INTO "Courses" ("id", "title", "status") VALUES (1, \'Course 1\', \'published\')'
            )
            _insert_chunk(
                cur,
                course_id=1,
                lesson_id=None,
                material_id=None,
                source_type="lesson_content",
                source_key="1",
                chunk_index=0,
                content="Published content",
                embedding=vec,
            )
        conn.commit()

    assert (
        len(
            search_course_chunks(
                1, vec, k=5, min_similarity=0.5, connection_provider=rag_pgvector_db
            )
        )
        == 1
    )

    # Disabled in authoritative DB
    with rag_pgvector_db() as conn:
        with conn.cursor() as cur:
            cur.execute('UPDATE "Courses" SET "status" = \'disabled\' WHERE "id" = 1')
        conn.commit()
    assert (
        search_course_chunks(1, vec, k=5, min_similarity=0.5, connection_provider=rag_pgvector_db)
        == []
    )

    # Soft-deleted in authoritative DB
    with rag_pgvector_db() as conn:
        with conn.cursor() as cur:
            cur.execute('UPDATE "Courses" SET "status" = \'deleted\' WHERE "id" = 1')
        conn.commit()
    assert (
        search_course_chunks(1, vec, k=5, min_similarity=0.5, connection_provider=rag_pgvector_db)
        == []
    )

    # Hard-deleted / missing
    with rag_pgvector_db() as conn:
        with conn.cursor() as cur:
            cur.execute('DELETE FROM "Courses" WHERE "id" = 1')
        conn.commit()
    assert (
        search_course_chunks(1, vec, k=5, min_similarity=0.5, connection_provider=rag_pgvector_db)
        == []
    )
    assert (
        search_course_chunks(
            99999, vec, k=5, min_similarity=0.5, connection_provider=rag_pgvector_db
        )
        == []
    )


@pytest.mark.integration
def test_filtered_ann_small_course_returns_k_rows(rag_pgvector_db) -> None:
    """Test C: Filtered ANN with iterative_scan returns k rows for a tiny course in a large table."""
    target_vec = _unit_basis(RAG_EMBEDDING_DIMENSIONS, 0)
    other_vec = _unit_basis(RAG_EMBEDDING_DIMENSIONS, 1)

    with rag_pgvector_db() as conn:
        with conn.cursor() as cur:
            cur.execute(
                'INSERT INTO "Courses" ("id", "title", "status") VALUES (1, \'Small Course\', \'published\')'
            )
            for cid in range(2, 42):
                cur.execute(
                    'INSERT INTO "Courses" ("id", "title", "status") VALUES (%s, %s, \'published\')',
                    (cid, f"Other {cid}"),
                )

            # Insert 2,000 distractors near target_vec in other courses so naive HNSW fills ef_search with other courses.
            with cur.copy(
                'COPY "CourseChunks" ("courseId", "sourceType", "sourceKey", "chunkIndex", "content", "contentHash", "tokenEstimate", "embedding", "embeddingModel", "embeddingDimensions") FROM STDIN'
            ) as copy:
                vec_str_other = (
                    "["
                    + ",".join(
                        f"{x:.6f}" for x in _unit_basis(RAG_EMBEDDING_DIMENSIONS, 0, 2, 0.01)
                    )
                    + "]"
                )
                for i in range(2000):
                    cid = 2 + (i % 40)
                    copy.write_row(
                        (
                            cid,
                            "lesson_content",
                            str(i),
                            0,
                            f"distractor {i}",
                            f"{i:064d}",
                            5,
                            vec_str_other,
                            RAG_EMBEDDING_MODEL,
                            RAG_EMBEDDING_DIMENSIONS,
                        )
                    )

            # Insert 12 eligible chunks for the small course (course 1), slightly further than distractors.
            for j in range(12):
                cvec = _unit_basis(RAG_EMBEDDING_DIMENSIONS, 0, 3 + j, 0.1 + 0.01 * j)
                _insert_chunk(
                    cur,
                    course_id=1,
                    lesson_id=None,
                    material_id=None,
                    source_type="lesson_content",
                    source_key=f"small-{j}",
                    chunk_index=j,
                    content=f"small course chunk {j}",
                    embedding=cvec,
                )
        conn.commit()

    # Force ANN path (exact_search_threshold=0) to verify filtered HNSW iterative scan returns all k=10 rows.
    results = search_course_chunks(
        1,
        target_vec,
        k=10,
        min_similarity=0.5,
        exact_search_threshold=0,
        ef_search=100,
        iterative_scan="strict_order",
        connection_provider=rag_pgvector_db,
    )
    assert len(results) == 10
    assert all(r.citation["course_id"] == 1 for r in results)
    # Also verify unrelated vector returns 0 when min_similarity=0.7
    assert (
        search_course_chunks(
            1,
            other_vec,
            k=10,
            min_similarity=0.7,
            exact_search_threshold=0,
            connection_provider=rag_pgvector_db,
        )
        == []
    )


@pytest.mark.integration
def test_embedding_model_isolation(rag_pgvector_db) -> None:
    """Test D: Chunks from other embedding models are excluded."""
    vec = _unit_basis(RAG_EMBEDDING_DIMENSIONS, 0)
    with rag_pgvector_db() as conn:
        with conn.cursor() as cur:
            cur.execute(
                'INSERT INTO "Courses" ("id", "title", "status") VALUES (1, \'Course 1\', \'published\')'
            )
            _insert_chunk(
                cur,
                course_id=1,
                lesson_id=None,
                material_id=None,
                source_type="lesson_content",
                source_key="active",
                chunk_index=0,
                content="Active model chunk",
                embedding=vec,
                embedding_model=RAG_EMBEDDING_MODEL,
            )
            _insert_chunk(
                cur,
                course_id=1,
                lesson_id=None,
                material_id=None,
                source_type="lesson_content",
                source_key="legacy",
                chunk_index=0,
                content="Legacy model chunk",
                embedding=vec,
                embedding_model="legacy-embedding-001",
            )
        conn.commit()

    results = search_course_chunks(
        1, vec, k=5, min_similarity=0.5, connection_provider=rag_pgvector_db
    )
    assert [r.text for r in results] == ["Active model chunk"]


@pytest.mark.integration
def test_similarity_ordering_threshold_and_k_clamping(rag_pgvector_db) -> None:
    """Test E: Cosine ordering, 1 - distance similarity, min_similarity, and k clamping."""
    query = _unit_basis(RAG_EMBEDDING_DIMENSIONS, 0)
    exact_match = _unit_basis(RAG_EMBEDDING_DIMENSIONS, 0)
    close_match = _unit_basis(RAG_EMBEDDING_DIMENSIONS, 0, 1, 0.5)  # cos ~ 0.894
    far_match = _unit_basis(RAG_EMBEDDING_DIMENSIONS, 0, 2, 2.0)  # cos ~ 0.447

    with rag_pgvector_db() as conn:
        with conn.cursor() as cur:
            cur.execute(
                'INSERT INTO "Courses" ("id", "title", "status") VALUES (1, \'Course 1\', \'published\')'
            )
            for idx, (label, vec) in enumerate(
                [("far", far_match), ("exact", exact_match), ("close", close_match)]
            ):
                _insert_chunk(
                    cur,
                    course_id=1,
                    lesson_id=None,
                    material_id=None,
                    source_type="lesson_content",
                    source_key=label,
                    chunk_index=idx,
                    content=label,
                    embedding=vec,
                )
        conn.commit()

    results = search_course_chunks(
        1,
        query,
        k=10,
        max_k=2,
        min_similarity=0.7,
        connection_provider=rag_pgvector_db,
    )
    assert [r.text for r in results] == ["exact", "close"]
    assert results[0].score == pytest.approx(1.0, abs=1e-5)
    assert results[1].score == pytest.approx(1.0 / math.sqrt(1.25), abs=1e-4)


@pytest.mark.integration
def test_small_course_exact_search_matches_ground_truth(rag_pgvector_db) -> None:
    """Test F: Small course uses exact search and matches exact ground truth."""
    query = _unit_basis(RAG_EMBEDDING_DIMENSIONS, 0)
    with rag_pgvector_db() as conn:
        with conn.cursor() as cur:
            cur.execute(
                'INSERT INTO "Courses" ("id", "title", "status") VALUES (1, \'Small\', \'published\')'
            )
            for idx in range(5):
                _insert_chunk(
                    cur,
                    course_id=1,
                    lesson_id=None,
                    material_id=None,
                    source_type="lesson_content",
                    source_key=f"s-{idx}",
                    chunk_index=idx,
                    content=f"chunk-{idx}",
                    embedding=_unit_basis(RAG_EMBEDDING_DIMENSIONS, 0, idx + 1, 0.05 * idx),
                )
        conn.commit()

    exact_res = search_course_chunks(
        1,
        query,
        k=3,
        min_similarity=0.5,
        exact_search_threshold=500,
        connection_provider=rag_pgvector_db,
    )
    ann_res = search_course_chunks(
        1,
        query,
        k=3,
        min_similarity=0.5,
        exact_search_threshold=0,
        connection_provider=rag_pgvector_db,
    )
    assert [r.text for r in exact_res] == ["chunk-0", "chunk-1", "chunk-2"]
    assert [r.text for r in exact_res] == [r.text for r in ann_res]


@pytest.mark.integration
def test_dimension_mismatch_empty_course_and_invalid_inputs(rag_pgvector_db) -> None:
    """Test G & H: Dimension mismatch, empty course, missing course, invalid k/threshold."""
    with rag_pgvector_db() as conn:
        with conn.cursor() as cur:
            cur.execute(
                'INSERT INTO "Courses" ("id", "title", "status") VALUES (1, \'Empty\', \'published\')'
            )
        conn.commit()

    with pytest.raises(EmbeddingInvalidResponseError):
        search_course_chunks(1, [0.1] * 10, connection_provider=rag_pgvector_db)

    assert (
        search_course_chunks(
            1, _unit_basis(RAG_EMBEDDING_DIMENSIONS, 0), connection_provider=rag_pgvector_db
        )
        == []
    )
    assert (
        search_course_chunks(
            404, _unit_basis(RAG_EMBEDDING_DIMENSIONS, 0), connection_provider=rag_pgvector_db
        )
        == []
    )

    with pytest.raises(ValueError):
        search_course_chunks(
            1, _unit_basis(RAG_EMBEDDING_DIMENSIONS, 0), k=0, connection_provider=rag_pgvector_db
        )
    with pytest.raises(ValueError):
        search_course_chunks(
            1,
            _unit_basis(RAG_EMBEDDING_DIMENSIONS, 0),
            min_similarity=1.2,
            connection_provider=rag_pgvector_db,
        )


@pytest.mark.integration
def test_statement_timeout_raises_safe_error(rag_pgvector_db) -> None:
    """Test I: Statement timeout raises RetrievalTimeoutError without leaking SQL or data."""
    vec = _unit_basis(RAG_EMBEDDING_DIMENSIONS, 0)

    class _SlowCursorProxy:
        def __init__(self, inner) -> None:
            self._inner = inner

        def execute(self, query, params=None):
            if 'FROM "CourseChunks"' in str(query):
                self._inner.execute("SELECT pg_sleep(0.2)")
            return self._inner.execute(query, params)

        def __getattr__(self, name):
            return getattr(self._inner, name)

    def slow_connection():
        ctx = rag_pgvector_db()

        @contextmanager
        def wrapped():
            with ctx as conn:
                original_cursor = conn.cursor

                @contextmanager
                def slow_cursor(*args, **kwargs):
                    with original_cursor(*args, **kwargs) as cur:
                        yield _SlowCursorProxy(cur)

                conn.cursor = slow_cursor
                try:
                    yield conn
                finally:
                    conn.cursor = original_cursor

        return wrapped()

    with rag_pgvector_db() as conn:
        with conn.cursor() as cur:
            cur.execute(
                'INSERT INTO "Courses" ("id", "title", "status") VALUES (1, \'Course 1\', \'published\')'
            )
            _insert_chunk(
                cur,
                course_id=1,
                lesson_id=None,
                material_id=None,
                source_type="lesson_content",
                source_key="1",
                chunk_index=0,
                content="Secret chunk content",
                embedding=vec,
            )
        conn.commit()

    with pytest.raises(RetrievalTimeoutError) as exc_info:
        search_course_chunks(
            1,
            vec,
            statement_timeout_ms=20,
            connection_provider=slow_connection,
        )

    assert "Secret chunk content" not in str(exc_info.value)
    assert "SELECT" not in str(exc_info.value)
