# Phase 5 Optimization Report (Issue #988)

- Branch: research/lightweight-llm (after 2d83fae)
- Hardware: Dell Latitude 5400, i5-8265U, 7.85 GB RAM, CPU-only
- Model cache: OLLAMA_MODELS=D:\OllamaModels
- Controlled change: num_predict 128 -> 256 (num_ctx=512, timeout=180, --json-mode)

## Results

- `qwen2.5:3b`: 6/6 valid JSON, total 53098.2 ms (~53.1s) (`experiments/llm/results/qwen2.5-3b-json-p256.jsonl`)
  - summary-001: VALID (17045.2 ms, len=32)
  - summary-002: VALID (6247.6 ms, len=59)
  - summary-003: VALID (4616.3 ms, len=46)
  - lesson-001: VALID (5470.2 ms, len=46)
  - lesson-002: VALID (7576.5 ms, len=71)
  - lesson-003: VALID (12142.4 ms, len=276)
- `gemma2:2b`: 5/6 valid JSON, total 72099.0 ms (~72.1s) (`experiments/llm/results/gemma2-2b-json-p256.jsonl`)
  - summary-001: VALID (10268.1 ms, len=30)
  - summary-002: VALID (5278.4 ms, len=57)
  - summary-003: VALID (5303.7 ms, len=94)
  - lesson-001: INVALID JSONDecodeError (35902.0 ms, len=1146)
  - lesson-002: VALID (6705.1 ms, len=69)
  - lesson-003: VALID (8641.7 ms, len=198)

## Recommendation

- Prefer `qwen2.5:3b` with `--json-mode` and `num_predict=256` for initial local JSON experiments, while adding schema/field checks before Phase 8 routing integration.
