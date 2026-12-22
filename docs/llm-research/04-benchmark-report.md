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
