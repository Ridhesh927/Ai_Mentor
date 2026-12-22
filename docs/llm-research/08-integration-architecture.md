# Phase 8 — Integration Architecture (Prototype)

## Scope & Status

- **Branch:** `research/lightweight-llm` (from `6444f1d9fa2a1c89414387cb4f78432219a0a1b6`)
- **Hardware:** Dell Latitude 5400 (i5-8265U, 7.85GB RAM, CPU-only)
- **Status:** Isolated prototype implemented; production routing deferred pending review approval.

## Implemented Prototype

- **Provider:** `ai_service/backend/services/providers/local_provider.py` (`LocalAIProvider`, `LocalProviderError`)
- **Default Posture:** `LOCAL_LLM_ENABLED=false` (opt-in only; no network calls when disabled)
- **Unit Tests:** `ai_service/tests/test_local_provider.py` (`9 passed` via mocked `urllib.request.urlopen`; no Ollama daemon or model download required in CI)

## Guardrails & Untouched Files

- `ai_service/backend/config.py` and `ai_service/backend/services/providers/manager.py` remain untouched so `GEMINI_API_KEY` and existing Gemini/Groq routing stay intact.
- Raw benchmark outputs under `experiments/llm/results/*.jsonl` remain gitignored.

## Findings & Follow-Up Gates

- **Phase 5 (`74d6876`):** `qwen2.5:3b` with `num_predict=256` recorded 6/6 valid JSON checks in `docs/llm-research/05-optimization-report.md`.
- **Phase 6 (`b9195ea`):** Workflow schema prompts recorded in `docs/llm-research/06-customization-report.md` (`summary` schema passed; `lesson` word count at 26-27 vs 45-60 target).
- **Next PR / Routing Gate:** Re-evaluate `lesson` length tuning, then add workflow-scoped config/routing in `config.py` and `manager.py` only after maintainer approval.
