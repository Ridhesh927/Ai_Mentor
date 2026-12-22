# Phase 4 Benchmark Report - qwen2.5:3b (Issue #988)

- Branch: research/lightweight-llm (after 20a2aef)
- Hardware: Dell Latitude 5400, i5-8265U, 7.85 GB RAM, CPU-only
- Model cache: OLLAMA_MODELS=D:\\OllamaModels (qwen2.5:3b, 357c53fb659c, 1.9 GB)
- Settings: num_ctx=512, num_predict=128, timeout=180
- Results (6/6 ok, total 124195.7 ms / ~124.2s):
  - summary-001: ok (31761.8 ms, len=688)
  - summary-002: ok (22205.9 ms, len=670)
  - summary-003: ok (12068.2 ms, len=310)
  - lesson-001: ok (21611.5 ms, len=608)
  - lesson-002: ok (21828.5 ms, len=643)
  - lesson-003: ok (14719.8 ms, len=433)

## Comparison: qwen2.5:3b vs gemma2:2b (D:\OllamaModels, num_ctx=512, num_predict=128)

- `qwen2.5:3b`: 6/6 ok, total `124195.7 ms` (`experiments/llm/results/qwen2.5-3b.jsonl`)
- `gemma2:2b`: 6/6 ok, total `117798.7 ms` (`experiments/llm/results/gemma2-2b.jsonl`)
  - `summary-001`: 25591.2 ms (len=604)
  - `summary-002`: 18967.5 ms (len=668)
  - `summary-003`: 18875.9 ms (len=518)
  - `lesson-001`: 19121.3 ms (len=579)
  - `lesson-002`: 19080.8 ms (len=668)
  - `lesson-003`: 16162.0 ms (len=482)
- Output format check: raw JSON start `0/6` for both models (plain text/Markdown/code fence; `lesson-003` triggered API-key refusal in both).
