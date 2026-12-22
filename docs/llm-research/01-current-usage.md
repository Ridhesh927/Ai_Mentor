# Phase 1 - Existing LLM Usage Analysis

- Commit SHA: 6444f1d9fa2a1c89414387cb4f78432219a0a1b6
- Branch: research/lightweight-llm
- Evidence source: docs/llm-research/grep-inventory.txt (285 lines)

## 1. Provider & Workflow Inventory

| Workflow          | Entrypoint / File                                           | Provider / Model Env                                | Timeout / Retry / Fallback      | Notes                                  |
| :---------------- | :---------------------------------------------------------- | :-------------------------------------------------- | :------------------------------ | :------------------------------------- |
| Lesson script     | ai_service/backend/services/lesson_pipeline.py              | verify in ai_service/backend/config.py & providers/ | verify in manager.py            | Check provider metadata & cache        |
| Summary           | ai_service/backend/services/providers/manager.py            | verify in config.py                                 | verify in manager.py            | Confirm direct helper vs provider path |
| Quiz / Flashcards | ai_service/backend/services/providers/manager.py            | verify in config.py                                 | verify in manager.py            | Confirm direct Gemini/Groq helpers     |
| Code explanation  | ai_service/backend/services/providers/                      | verify GEMINI_EXPLAIN_MODEL / GROQ_EXPLAIN_MODEL    | verify in manager.py & routes   | Check end-to-end timeout               |
| Assistant         | ai_service/backend/services/assistant_service.py            | verify GEMINI_API_KEY / model                       | verify in assistantAIService.js | Keep Gemini path initially             |
| Embeddings        | ai_service/backend/services/providers/embedding_provider.py | verify in config.py                                 | unchanged in prototype          | Separate interface; keep unchanged     |

## 2. Configuration Defaults & Gaps

- Model/key env vars referenced in grep: ai_service/backend/.env.example, ai_service/backend/config.py, ai_service/backend/services/assistant_service.py, ai_service/backend/services/providers/embedding_provider.py, ai_service/backend/services/providers/gemini_provider.py, ai_service/backend/services/providers/groq_provider.py, ai_service/backend/services/providers/manager.py, ai_service/backend/tests/test_optional_config.py, ai_service/backend/utils/logging_utils.py, ai_service/conftest.py, ai_service/README.md, ai_service/tests/test_api_contract.py, ai_service/tests/test_assistant_service.py, ai_service/tests/test_async_processing.py, ai_service/tests/test_config.py, ai_service/tests/test_failure_status.py, ai_service/tests/test_generation_cache.py, ai_service/tests/test_graceful_shutdown.py, ai_service/tests/test_inference_timeouts.py, ai_service/tests/test_lesson_output_validation.py, ai_service/tests/test_llm_timeout.py, ai_service/tests/test_provider_model_config.py, backend/data/docData.js, backend/tests/chatValidation.test.js
- Exact default values (GEMINI_MODEL, GEMINI_EXPLAIN_MODEL, GROQ_MODEL, GROQ_EXPLAIN_MODEL, LLM_TIMEOUT_SECONDS): inspect ai_service/backend/config.py directly (no secrets).
- Missing telemetry / billing data (unavailable - do not treat estimates as measurements): token counts, latency percentiles, cache-hit rates, retry/fallback counts, billing export.

## 3. Candidate Ranking & Acceptance Thresholds

- Primary candidates for Phase 4-8 prototype: lesson_script, summary
- Schema / latency / error-rate thresholds: verify from ai_service/backend/schemas/lessons.py, schemas/summary.py, and api/v1/endpoints/ before Phase 4 benchmarking.

## 4. Verified Config Defaults (Commit 1d1675fc3546fcab6f7bbcf1eacd75ecbdaaa862)

- GEMINI_MODEL: gemini-2.5-flash
- GEMINI_EXPLAIN_MODEL: gemini-3.8-flash
- GROQ_MODEL: llama-3.3-70b-versatile
- GROQ_EXPLAIN_MODEL: openai/gpt-oss-120b
- RAG_EMBEDDING_MODEL: text-embedding-004
- LLM_TIMEOUT_SECONDS: 60
- PDF_TIMEOUT_SECONDS: 10
