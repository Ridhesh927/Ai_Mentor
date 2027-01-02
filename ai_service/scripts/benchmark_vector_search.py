"""Reproducible synthetic benchmark for course-scoped pgvector similarity search (CODE-21).

Creates 200 courses and 100,000 chunks (768-dim normalized vectors) in a dedicated
benchmark schema/tables, builds the HNSW cosine index, and compares:
1. Exact cosine search (B-tree courseId scan + exact sort)
2. HNSW search with default settings (ef_search=40, iterative_scan=off)
3. HNSW search with tuned hnsw.ef_search
4. HNSW search with iterative_scan=strict_order and relaxed_order
5. Small-course exact search vs filtered ANN

Usage:
    $env:TEST_DATABASE_URL = "postgresql://postgres@localhost:55432/postgres"
    python ai_service/scripts/benchmark_vector_search.py
"""

from __future__ import annotations

import math
import os
import random
import statistics
import time
from typing import Any

import psycopg
from pgvector.psycopg import register_vector

SEED = 20270102
DIMENSIONS = 768
NUM_COURSES = 200
TOTAL_CHUNKS = 100_000
SMALL_COURSE_ID = 1  # 25 chunks (0.025% of dataset)
MEDIUM_COURSE_ID = 2  # 250 chunks (0.25% of dataset)
LARGE_COURSE_ID = 3  # 2,000 chunks (2.0% of dataset)
EMBEDDING_MODEL = "text-embedding-004"
K = 10
MIN_SIMILARITY = 0.0
REPEATS = 15


def _unit_vector(rng: random.Random, dim: int = DIMENSIONS) -> list[float]:
    vec = [rng.gauss(0.0, 1.0) for _ in range(dim)]
    norm = math.sqrt(sum(v * v for v in vec))
    return [v / norm for v in vec]


def _blend_vector(base: list[float], noise: list[float], alpha: float) -> list[float]:
    vec = [(1.0 - alpha) * b + alpha * n for b, n in zip(base, noise)]
    norm = math.sqrt(sum(v * v for v in vec))
    return [v / norm for v in vec]


def _percentile(values: list[float], pct: float) -> float:
    ordered = sorted(values)
    idx = (len(ordered) - 1) * pct / 100.0
    lo = math.floor(idx)
    hi = math.ceil(idx)
    if lo == hi:
        return ordered[lo]
    return ordered[lo] + (ordered[hi] - ordered[lo]) * (idx - lo)


def setup_benchmark_data(conn: psycopg.Connection) -> dict[int, list[float]]:
    rng = random.Random(SEED)
    with conn.cursor() as cur:
        cur.execute("CREATE EXTENSION IF NOT EXISTS vector")
        cur.execute('DROP TABLE IF EXISTS "BenchCourseChunks" CASCADE')
        cur.execute('DROP TABLE IF EXISTS "BenchCourses" CASCADE')
        cur.execute(
            """
            CREATE TABLE "BenchCourses" (
                "id" INTEGER PRIMARY KEY,
                "status" VARCHAR(32) NOT NULL DEFAULT 'published'
            )
            """
        )
        cur.execute(
            f"""
            CREATE TABLE "BenchCourseChunks" (
                "id" INTEGER PRIMARY KEY,
                "courseId" INTEGER NOT NULL REFERENCES "BenchCourses"("id") ON DELETE CASCADE,
                "content" TEXT NOT NULL,
                "embedding" vector({DIMENSIONS}) NOT NULL,
                "embeddingModel" VARCHAR(100) NOT NULL
            )
            """
        )

        # Course sizes:
        # course 1: 25 chunks (tiny: 0.025%)
        # course 2: 250 chunks (small: 0.25%)
        # course 3: 2,000 chunks (medium-large: 2.0%)
        # remaining 197 courses: share the rest (~496 chunks each)
        course_sizes: dict[int, int] = {
            SMALL_COURSE_ID: 25,
            MEDIUM_COURSE_ID: 250,
            LARGE_COURSE_ID: 2000,
        }
        remaining = TOTAL_CHUNKS - sum(course_sizes.values())
        other_courses = NUM_COURSES - 3
        base_size, extra = divmod(remaining, other_courses)
        for cid in range(4, NUM_COURSES + 1):
            course_sizes[cid] = base_size + (1 if (cid - 4) < extra else 0)

        with cur.copy('COPY "BenchCourses" ("id", "status") FROM STDIN') as copy:
            for cid in range(1, NUM_COURSES + 1):
                copy.write_row((cid, "published"))

        # Generate a topic anchor per course so queries have high-similarity matches.
        anchors = {
            cid: _unit_vector(rng) for cid in (SMALL_COURSE_ID, MEDIUM_COURSE_ID, LARGE_COURSE_ID)
        }

        chunk_id = 1
        with cur.copy(
            'COPY "BenchCourseChunks" ("id", "courseId", "content", "embedding", "embeddingModel") FROM STDIN'
        ) as copy:
            for cid in range(1, NUM_COURSES + 1):
                n_chunks = course_sizes[cid]
                anchor = anchors.get(cid)
                for j in range(n_chunks):
                    if anchor is not None and j < max(15, n_chunks // 2):
                        vec = _blend_vector(anchor, _unit_vector(rng), alpha=0.25 + 0.01 * (j % 20))
                    else:
                        vec = _unit_vector(rng)
                    vec_str = "[" + ",".join(f"{x:.6f}" for x in vec) + "]"
                    copy.write_row((chunk_id, cid, f"chunk-{cid}-{j}", vec_str, EMBEDDING_MODEL))
                    chunk_id += 1

        cur.execute("SET maintenance_work_mem = '1GB'")
        cur.execute(
            'CREATE INDEX "BenchCourseChunks_courseId_idx" ON "BenchCourseChunks" ("courseId")'
        )
        t0 = time.perf_counter()
        cur.execute(
            'CREATE INDEX "BenchCourseChunks_embedding_hnsw_idx" '
            'ON "BenchCourseChunks" USING hnsw ("embedding" vector_cosine_ops)'
        )
        index_time = time.perf_counter() - t0
        cur.execute('ANALYZE "BenchCourses"')
        cur.execute('ANALYZE "BenchCourseChunks"')
    conn.commit()
    print(
        f"Loaded {TOTAL_CHUNKS} chunks across {NUM_COURSES} courses; HNSW build={index_time:.2f}s",
        flush=True,
    )
    return anchors


def run_query(
    conn: psycopg.Connection,
    *,
    course_id: int,
    query_vec: list[float],
    exact: bool,
    ef_search: int | None = None,
    iterative_scan: str | None = None,
    explain: bool = False,
) -> tuple[list[int], float, list[str]]:
    if exact:
        sql = """
            SELECT cc."id"
            FROM "BenchCourseChunks" cc
            INNER JOIN "BenchCourses" c ON c."id" = cc."courseId"
            WHERE cc."courseId" = %s
              AND c."status" = 'published'
              AND cc."embeddingModel" = %s
              AND (1.0 - (cc."embedding" <=> %s::vector)) >= %s
            ORDER BY (cc."embedding" <=> %s::vector) + 0.0 ASC, cc."id" ASC
            LIMIT %s
        """
        params: tuple[Any, ...] = (
            course_id,
            EMBEDDING_MODEL,
            query_vec,
            MIN_SIMILARITY,
            query_vec,
            K,
        )
    else:
        sql = """
            WITH ann AS (
                SELECT cc."id", (cc."embedding" <=> %s::vector) AS distance
                FROM "BenchCourseChunks" cc
                INNER JOIN "BenchCourses" c ON c."id" = cc."courseId"
                WHERE cc."courseId" = %s
                  AND c."status" = 'published'
                  AND cc."embeddingModel" = %s
                ORDER BY cc."embedding" <=> %s::vector ASC
                LIMIT %s
            )
            SELECT id
            FROM ann
            WHERE (1.0 - distance) >= %s
            ORDER BY distance ASC, id ASC
        """
        params = (
            query_vec,
            course_id,
            EMBEDDING_MODEL,
            query_vec,
            K,
            MIN_SIMILARITY,
        )

    plan_lines: list[str] = []
    with conn.transaction():
        with conn.cursor() as cur:
            if not exact:
                if ef_search is not None:
                    cur.execute(f"SET LOCAL hnsw.ef_search = {int(ef_search)}")
                if iterative_scan is not None:
                    cur.execute(f"SET LOCAL hnsw.iterative_scan = {iterative_scan}")
            t0 = time.perf_counter()
            if explain:
                cur.execute(f"EXPLAIN (ANALYZE, BUFFERS) {sql}", params)
                plan_lines = [row[0] for row in cur.fetchall()]
                ids: list[int] = []
            else:
                cur.execute(sql, params)
                ids = [row[0] for row in cur.fetchall()]
            elapsed_ms = (time.perf_counter() - t0) * 1000.0
    return ids, elapsed_ms, plan_lines


def main() -> None:
    db_url = os.environ["TEST_DATABASE_URL"]
    with psycopg.connect(db_url) as conn:
        register_vector(conn)
        with conn.cursor() as cur:
            cur.execute("SELECT version(), extversion FROM pg_extension WHERE extname = 'vector'")
            pg_ver, vec_ver = cur.fetchone()
            print(f"PostgreSQL: {pg_ver}")
            print(f"pgvector: {vec_ver}")

        anchors = setup_benchmark_data(conn)

        configs = [
            ("exact", dict(exact=True)),
            (
                "hnsw_default (ef=40, iter=off)",
                dict(exact=False, ef_search=40, iterative_scan="off"),
            ),
            ("hnsw_ef100_off", dict(exact=False, ef_search=100, iterative_scan="off")),
            ("hnsw_ef100_strict", dict(exact=False, ef_search=100, iterative_scan="strict_order")),
            (
                "hnsw_ef100_relaxed",
                dict(exact=False, ef_search=100, iterative_scan="relaxed_order"),
            ),
            ("hnsw_ef200_strict", dict(exact=False, ef_search=200, iterative_scan="strict_order")),
        ]

        for cid, label in [
            (SMALL_COURSE_ID, "small_25 (0.025%)"),
            (MEDIUM_COURSE_ID, "medium_250 (0.25%)"),
            (LARGE_COURSE_ID, "large_2000 (2.0%)"),
        ]:
            print(f"\n=== Course {cid}: {label} ===")
            qvec = anchors[cid]
            gt_ids, _, _ = run_query(conn, course_id=cid, query_vec=qvec, exact=True)
            gt_set = set(gt_ids)

            for name, kwargs in configs:
                latencies = []
                got_ids: list[int] = []
                for _ in range(REPEATS):
                    ids, ms, _ = run_query(conn, course_id=cid, query_vec=qvec, **kwargs)
                    latencies.append(ms)
                    got_ids = ids
                recall = len(set(got_ids) & gt_set) / len(gt_set) if gt_set else 1.0
                p50 = statistics.median(latencies)
                p95 = _percentile(latencies, 95)
                print(
                    f"  {name:30s} | returned={len(got_ids):2d}/{K} | recall@{K}={recall:.2f} "
                    f"| p50={p50:6.2f}ms | p95={p95:6.2f}ms"
                )

            # Print EXPLAIN (ANALYZE, BUFFERS) for exact vs tuned HNSW
            for exp_name, exp_kw in [
                ("exact", dict(exact=True)),
                (
                    "hnsw_ef100_strict",
                    dict(exact=False, ef_search=100, iterative_scan="strict_order"),
                ),
            ]:
                _, _, plan = run_query(conn, course_id=cid, query_vec=qvec, explain=True, **exp_kw)
                print(f"  -- EXPLAIN ({exp_name}) --")
                for line in plan[:6]:
                    print(f"     {line}")

        with conn.cursor() as cur:
            cur.execute('DROP TABLE IF EXISTS "BenchCourseChunks" CASCADE')
            cur.execute('DROP TABLE IF EXISTS "BenchCourses" CASCADE')
        conn.commit()


if __name__ == "__main__":
    main()
