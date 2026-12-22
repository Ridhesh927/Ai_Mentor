# Model Selection (Issue #988)

- Commit: b1b74b373e8571e90337de8c69784abfd851ee9d
- Branch: research/lightweight-llm
- Hardware: Dell Latitude 5400, i5-8265U, 7.85 GB RAM, CPU-only
- Storage: C: 2.23 GB free (blocker), D: ~112.55 GB free (OLLAMA_MODELS=D:\\OllamaModels)
- Selected baseline: qwen2.5:3b-instruct (6/6 eval cases ok on commit 54d9cf7)
- Shortlist: llama3.2:3b, gemma2:2b
- Rejected locally: 7B-8B Q4
