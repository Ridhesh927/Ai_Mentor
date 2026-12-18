# Phase 2 - Model Discovery & Selection

- Commit SHA: b1b74b373e8571e90337de8c69784abfd851ee9d
- Branch: research/lightweight-llm

## 1. Hardware Inventory (Measured)
- Machine: Dell Inc. Latitude 5400
- CPU: Intel(R) Core(TM) i5-8265U CPU @ 1.60GHz (4 cores, 8 threads)
- RAM: 7.85 GB
- GPU: None detected (nvidia-smi not available; CPU/integrated only)
- Disk C: 115.8 GB used, 2.23 GB free (blocker for local weight downloads)

## 2. Candidate Comparison (Verify Exact Cards/Licenses Before Finalizing)
| Model ID/revision | License | Parameters | Context | Quantization | Estimated memory | Runtime | Decision |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| Shortlist candidate 1 (1.5B-3B instruct) | verify card | ~1.5B-3B | verify card | Q4_K_M (estimate) | ~1.5-3 GB (estimate) | llama.cpp / Ollama | Candidate (pending disk space) |
| Shortlist candidate 2 (1B-4B instruct) | verify card | ~1B-4B | verify card | Q4_K_M (estimate) | ~1.5-4 GB (estimate) | llama.cpp / Ollama | Candidate (pending RAM/VRAM check) |
| 7B-8B instruct baseline | verify card | 7B-8B | verify card | Q4_K_M | >5-6 GB + KV (estimate) | Deferred | Rejected for local 7.85 GB RAM |

## 3. Storage Workaround & Next Checks
- Drive D: ~112.55 GB free (use for local model artifacts/cache instead of C:).
- Before Phase 4: verify exact Hugging Face/Ollama model IDs, licenses, context windows, and update candidate table from placeholder entries.
