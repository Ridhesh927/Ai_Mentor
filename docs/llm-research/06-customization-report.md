# Phase 6 Customization & Prompting Report (Issue #988)

- Branch: research/lightweight-llm
- Hardware: Dell Latitude 5400, i5-8265U, 7.85 GB RAM, CPU-only
- Model cache: OLLAMA_MODELS=D:\OllamaModels
- Settings: num_ctx=512, num_predict=128, timeout=180, --json-mode

## Findings

- Baseline (no JSON mode): 0/6 raw JSON start for both `qwen2.5:3b` and `gemma2:2b`.
- With `--json-mode`:
  - `gemma2:2b`: 4/6 valid JSON (83612.7 ms total); invalid: `summary-002`, `lesson-001`.
  - `qwen2.5:3b`: 4/6 valid JSON (78364.4 ms total); invalid: `summary-002`, `lesson-002`.

## Decision

- Skip fine-tuning/QLoRA on CPU-only 7.85 GB hardware.
- Next: enforce explicit schema keys in prompts and test `num_predict=256` in Phase 5.

## Schema-Guided Prompt Check (`qwen2.5:3b`, `num_predict=256`, `--json-mode`)

- Result: 6/6 valid JSON (`experiments/llm/results/qwen2.5-3b-schema.jsonl`), eliminating metadata echoing.
- `summary-001..003`: `introduction` + `key_concepts` (8, 7, 8 items).
- `lesson-001..002`: `script` returned, but word counts (26, 27) missed the 45-60 word target.
- `lesson-003`: returned structured `error` refusal.
