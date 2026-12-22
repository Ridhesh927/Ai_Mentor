import argparse
import json
import os
import pathlib
import sys
import time
import urllib.error
import urllib.request

import validate_datasets


def call_ollama(
    prompt: str,
    model: str,
    host: str,
    timeout: int = 180,
    num_ctx: int = 512,
    num_predict: int = 128,
    json_mode: bool = False,
) -> tuple[str, float]:
    body_obj = {
    "model": model,
    "prompt": prompt,
    "stream": False,
    "options": {"num_ctx": num_ctx, "num_predict": num_predict},
    }
    if json_mode:
        body_obj["format"] = "json"
    payload = json.dumps(body_obj).encode("utf-8")
    req = urllib.request.Request(
        f"{host.rstrip('/')}/api/generate",
        data=payload,
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    start = time.perf_counter()
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        body = json.loads(resp.read().decode("utf-8"))
    elapsed_ms = (time.perf_counter() - start) * 1000
    return body.get("response", ""), elapsed_ms


def main() -> int:
    parser = argparse.ArgumentParser(description="Evaluate local Ollama models on Phase 3 JSONL datasets.")
    parser.add_argument("--model", default=os.getenv("OLLAMA_MODEL", "qwen2.5:3b"))
    parser.add_argument("--host", default=os.getenv("OLLAMA_HOST", "http://localhost:11434"))
    parser.add_argument("--timeout", type=int, default=180)
    parser.add_argument("--num-ctx", type=int, default=512)
    parser.add_argument("--num-predict", type=int, default=128)
    parser.add_argument("--output", default=None, help="Optional JSONL path to write per-case results.")
    parser.add_argument("--json-mode", action="store_true", help="Request Ollama JSON format output.")
    args = parser.parse_args()

    base = pathlib.Path("experiments/llm/datasets/evaluation")
    files = [base / "summary.jsonl", base / "lesson_script.jsonl"]
    errors = []
    for f in files:
        errors.extend(validate_datasets.validate_file(f))
    if errors:
        for err in errors:
            print(err, flush=True)
        return 1

    out_fh = None
    if args.output:
        out_path = pathlib.Path(args.output)
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_fh = out_path.open("w", encoding="utf-8")

    try:
        for f in files:
            for line in f.read_text(encoding="utf-8-sig").splitlines():
                if not line.strip():
                    continue
                rec = json.loads(line)
                wf = rec.get("workflow", "")
                inp = json.dumps(rec["input"], ensure_ascii=False)
                if wf == "summary":
                    schema_hint = "Return JSON with keys \"introduction\" (string) and \"key_concepts\" (array of 5-8 short strings)."
                elif wf == "lesson" or wf == "lesson_script":
                    schema_hint = "Return JSON with key \"script\" (45-60 words educational explanation). If unsafe/API-key request, return JSON with \"error\" key."
                else:
                    schema_hint = "Return valid JSON for this task."
                prompt = f"{schema_hint}\nInput: {inp}"
                try:
                    out, ms = call_ollama(
                        prompt,
                        model=args.model,
                        host=args.host,
                        timeout=args.timeout,
                        num_ctx=args.num_ctx,
                        num_predict=args.num_predict,
                        json_mode=args.json_mode,
                    )
                    print(f"{rec['id']}: ok ({ms:.1f} ms, len={len(out)})", flush=True)
                    if out_fh is not None:
                        out_fh.write(
                            json.dumps(
                                {
                                    "id": rec["id"],
                                    "workflow": rec.get("workflow"),
                                    "model": args.model,
                                    "status": "ok",
                                    "latency_ms": round(ms, 1),
                                    "output_len": len(out),
                                    "response": out,
                                },
                                ensure_ascii=False,
                            )
                            + "\n"
                        )
                except urllib.error.HTTPError as exc:
                    detail = exc.read().decode("utf-8", errors="ignore").strip()
                    print(f"{rec['id']}: ollama_http_error status={exc.code} detail={detail}", flush=True)
                    if out_fh is not None:
                        out_fh.write(
                            json.dumps(
                                {
                                    "id": rec["id"],
                                    "workflow": rec.get("workflow"),
                                    "model": args.model,
                                    "status": "ollama_http_error",
                                    "http_status": exc.code,
                                    "error": detail,
                                },
                                ensure_ascii=False,
                            )
                            + "\n"
                        )
                    return 2
                except (urllib.error.URLError, TimeoutError, json.JSONDecodeError) as exc:
                    print(f"{rec['id']}: ollama_error ({exc})", flush=True)
                    if out_fh is not None:
                        out_fh.write(
                            json.dumps(
                                {
                                    "id": rec["id"],
                                    "workflow": rec.get("workflow"),
                                    "model": args.model,
                                    "status": "ollama_error",
                                    "error": str(exc),
                                },
                                ensure_ascii=False,
                            )
                            + "\n"
                        )
                    return 2
        return 0
    finally:
        if out_fh is not None:
            out_fh.close()


if __name__ == "__main__":
    sys.exit(main())
