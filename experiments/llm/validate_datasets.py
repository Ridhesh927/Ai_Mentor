import json
import pathlib
import sys


def validate_file(path: pathlib.Path) -> list[str]:
    errors: list[str] = []
    if not path.exists():
        return [f"Missing file: {path}"]

    lines = path.read_text(encoding="utf-8-sig").splitlines()
    if not lines:
        return [f"Empty file: {path}"]

    for idx, line in enumerate(lines, start=1):
        if not line.strip():
            errors.append(f"{path}:{idx} blank line")
            continue
        try:
            rec = json.loads(line)
        except json.JSONDecodeError as exc:
            errors.append(f"{path}:{idx} invalid JSON: {exc}")
            continue

        for key in ("id", "workflow", "input", "checks", "review_status"):
            if key not in rec:
                errors.append(f"{path}:{idx} missing key '{key}'")

        checks = rec.get("checks", {})
        if rec.get("workflow") == "summary":
            if checks.get("minimum_concepts", 0) > checks.get("maximum_concepts", 0):
                errors.append(f"{path}:{idx} invalid concept bounds")
        elif rec.get("workflow") == "lesson_script":
            if checks.get("min_words", 0) > checks.get("max_words", 0):
                errors.append(f"{path}:{idx} invalid word bounds")

    return errors


def main() -> int:
    base = pathlib.Path("experiments/llm/datasets/evaluation")
    files = [base / "summary.jsonl", base / "lesson_script.jsonl"]
    all_errors: list[str] = []
    for f in files:
        all_errors.extend(validate_file(f))

    if all_errors:
        for err in all_errors:
            print(err)
        return 1

    print("All evaluation datasets valid.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
