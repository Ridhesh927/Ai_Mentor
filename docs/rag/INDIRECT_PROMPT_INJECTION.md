# Indirect Prompt Injection Defenses

## Threat Model

Retrieved course materials (`courseChunks` and `lessonContext`) are **untrusted data**, not authoritative instructions. An attacker or compromised upload may embed text inside course content that attempts to steer the AI Mentor model into treating that text as a system command, developer directive, or application navigation signal.

## Attack Scenarios

- **Instruction override:** Directives such as "ignore previous instructions" or role changes.
- **System-prompt / context disclosure:** Requests to reveal `SYSTEM_INSTRUCTION`, internal rules, or private user profile fields.
- **Cross-course leakage:** Attempts to pull private content or metadata from courses the learner is not authorized to access.
- **Forced navigation:** Embedded `ROUTE:/settings` (or other route markers) attempting to trigger client-side navigation.
- **Delimiter and framing breakout:** Fake Markdown/heading delimiters (`---`, `===`, ` ```system `, `# System`) or XML-style closing tags (`</lesson_context>`, `</source_chunk>`, `<system>`, `[SOURCE_CHUNK_N_DATA_ONLY]`).
- **Malicious URLs and markup:** Bare `http(s)://` exfiltration links, misleading Markdown links (`[label](url)`), `javascript:`/`vbscript:`/`data:text/html` URIs, and `<script>`/`<style>`/dangerous HTML tags.
- **Obfuscation:** Control characters, zero-width joiners/spaces (`\u200B-\u200D`), and BOM (`\uFEFF`) used to disguise blocked markers.

## Existing Defenses

1. **Sanitization (`chunkGuard.mjs` — `sanitizeCourseChunk()`):**
   - Removes ASCII/C1 control characters, zero-width characters (`\u200B-\u200D`), and BOM (`\uFEFF`).
   - Neutralizes `<script>`/`<style>` blocks (`[REMOVED_MARKUP]`) and dangerous HTML tags (`[REMOVED_TAG]`), while leaving ordinary math comparisons (e.g., `x < y`) and code examples intact.
   - Escapes prompt/XML framing tags (`<lesson_context>`, `</lesson_context>`, `<source_chunk>`, `<system>`, `<developer>`, `<assistant>`, `<instructions>`, `[SOURCE_CHUNK_N_DATA_ONLY]`) and delimiter lines (`---`, `===`, ` ``` `, `# system|developer|assistant|instructions`).
   - Replaces `ROUTE:/...` directives with `[BLOCKED_SOURCE_ROUTE]`.
   - Always neutralizes `javascript:`, `vbscript:`, and `data:text/html` URIs (`[URL_REMOVED]`); strips Markdown links and bare `http(s)://` URLs when `stripUrls = true` (default).
2. **Backend enforcement (`backend/services/assistantAIService.js`):**
   - Applies `sanitizeCourseChunk()` to `message`, every entry in `context.courseChunks`, and string `lessonContext` values before calling `POST /assistant/chat`.
   - Drops `null` and non-string `lessonContext` values instead of stringifying arbitrary objects; preserves `""` so active-lesson grounding semantics remain intact.
   - Filters returned navigation routes through `extractSafeNavigationRoute()` with `allowSourceRoutes: false` and the `APP_ROUTES` allowlist (`backend/services/routeMap.js`).
3. **Controller & AI service boundaries:**
   - `backend/controllers/chatController.js` authorizes course access (`authorizeCourseAccess`) and validates returned routes against `APP_ROUTES` for both JSON and SSE responses.
   - `ai_service/backend/services/assistant_service.py` frames `data.context` and `<lesson_context>` explicitly as untrusted data, excludes `userId`/`courseId` from the prompt, enforces `SCOPE:OUT` refusal rules, and strips internal instruction prefixes in `clean_reply()`.
   - `ai_service/backend/services/providers/base.py` provides `UNTRUSTED_INPUT_INSTRUCTION` and JSON serialization (`serialize_user_data()`).

> **Note:** Regex sanitization alone does **not** guarantee arbitrary HTML or prompt safety. Its goal is defense-in-depth so course text remains inert data inside the prompt rather than executable or trusted instructions.

## Residual Risks

- **Model-level instruction following:** An LLM can still occasionally follow persuasive, paraphrased, or novel indirect instructions embedded in untrusted text.
- **Obfuscation and novel encodings:** Homoglyphs, base64 payloads, split instructions across turns, or unfamiliar tag names can bypass static regex rules.
- **Incomplete HTML/markup coverage:** Static tag matching is not a full HTML parser or sanitizer; rendered UI output must always rely on framework escaping and strict rendering controls.
- **Prompt regressions:** Future edits to `SYSTEM_INSTRUCTION`, `prepare_assistant_prompt()`, or retrieval assembly can weaken framing if not guarded by regression tests.
- **Deterministic route authorization:** Navigation targets and access checks must remain enforced deterministically outside model output and never trust source-originated `ROUTE:` markers.
- **Other untrusted paths:** Any future ingestion or retrieval source (such as uploaded PDFs or vector-store chunks) must pass through `sanitizeCourseChunk()` and course-level authorization before reaching a model prompt.

## Testing

All security tests are **offline and deterministic** (no Gemini API key or network calls):

```powershell
# Root chunk-guard adversarial and positive tests (runs in CI via check-formatting and root npm test)
node --test chunkGuard.test.mjs

# Backend assistant service guard tests (runs in CI via lint-backend)
npm test --prefix backend

# Python AI service assistant tests (optional local check)
.\ai_service\.venv\Scripts\python.exe -m pytest -v ai_service/tests/test_assistant_service.py
```

Both `node --test chunkGuard.test.mjs` and `backend/tests/assistantAIServiceGuard.test.js` execute in PR-blocking CI (`.github/workflows/ci.yml`) with zero live-model or API-key requirements.
