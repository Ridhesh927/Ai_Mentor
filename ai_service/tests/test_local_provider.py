import ast, pathlib, py_compile

p = pathlib.Path("experiments/llm/run_eval.py")
src = p.read_text(encoding="utf-8")

if "--json-mode" in src:
    print("ALREADY_HAS_JSON_MODE")
    raise SystemExit(0)

# 1. Update call_ollama signature to accept json_mode
src = src.replace(
    "num_predict: int,\n) -> tuple[str, float]:",
    "num_predict: int,\n    json_mode: bool = False,\n) -> tuple[str, float]:",
    1,
)

# 2. Add format="json" to payload when json_mode is True
old_payload = '"options": {"num_ctx": num_ctx, "num_predict": num_predict},'
new_payload = (
    '"options": {"num_ctx": num_ctx, "num_predict": num_predict},\n'
    '        **({"format": "json"} if json_mode else {}),'
)
assert old_payload in src, "payload anchor not found"
src = src.replace(old_payload, new_payload, 1)

# 3. Add --json-mode CLI argument
old_arg = '    parser.add_argument("--output", default=None, help="Optional JSONL path to write per-case results.")'
new_arg = (
    old_arg
    + '\n    parser.add_argument("--json-mode", action="store_true", help="Request Ollama JSON format output.")'
)
assert old_arg in src, "arg anchor not found"
src = src.replace(old_arg, new_arg, 1)

# 4. Pass json_mode=args.json_mode in call_ollama()
old_call = "                        num_predict=args.num_predict,\n                    )"
new_call = (
    "                        num_predict=args.num_predict,\n"
    "                        json_mode=args.json_mode,\n"
    "                    )"
)
assert old_call in src, "call anchor not found"
src = src.replace(old_call, new_call, 1)

ast.parse(src)
p.write_text(src, encoding="utf-8")
py_compile.compile(str(p), doraise=True)
print("JSON_MODE_ADDED_OK")