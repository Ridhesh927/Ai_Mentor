from __future__ import annotations

import json
import os
import urllib.error
import urllib.request
from typing import Any

from .base import BaseAIProvider


class LocalProviderError(RuntimeError):
    """Raised when the local inference endpoint fails or returns invalid data."""


def _redact_url(url: str) -> str:
    return url.split("?", 1)[0].rstrip("/")


class LocalAIProvider(BaseAIProvider):
    """Isolated self-hosted LLM provider (disabled by default via LOCAL_LLM_ENABLED)."""

    def __init__(
        self,
        base_url: str | None = None,
        model: str | None = None,
        timeout_seconds: float = 60.0,
        enabled: bool | None = None,
    ) -> None:
        if enabled is None:
            enabled = os.getenv("LOCAL_LLM_ENABLED", "false").lower() in ("1", "true", "yes")
        self.enabled = enabled
        self.base_url = (
            base_url or os.getenv("LOCAL_LLM_BASE_URL", "http://127.0.0.1:11434/v1")
        ).rstrip("/")
        self.model = model or os.getenv("LOCAL_LLM_MODEL", "qwen2.5:3b")
        self.timeout_seconds = float(timeout_seconds)

    @property
    def provider_name(self) -> str:
        return "local"

    @property
    def model_name(self) -> str:
        return self.model

    def _generate_raw_completion(
        self,
        system_instruction: str,
        user_data: dict[str, Any],
        **kwargs: Any,
    ) -> str:
        if not self.enabled:
            raise LocalProviderError("Local LLM provider is disabled (LOCAL_LLM_ENABLED=false).")
        if not self.base_url or not self.model:
            raise LocalProviderError("Local LLM configuration is incomplete.")

        model = kwargs.get("model") or self.model
        timeout = float(kwargs.get("timeout") or self.timeout_seconds)
        temperature = float(kwargs.get("temperature", 0.2))
        max_tokens = int(kwargs.get("max_tokens", 256))

        messages: list[dict[str, str]] = []
        if system_instruction:
            messages.append({"role": "system", "content": system_instruction})
        messages.append(
            {"role": "user", "content": json.dumps(user_data, ensure_ascii=False)}
        )

        payload: dict[str, Any] = {
            "model": model,
            "temperature": temperature,
            "max_tokens": max_tokens,
            "messages": messages,
        }

        endpoint = f"{self.base_url}/chat/completions"
        req = urllib.request.Request(
            endpoint,
            data=json.dumps(payload).encode("utf-8"),
            headers={"Content-Type": "application/json"},
            method="POST",
        )

        try:
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                raw_body = resp.read().decode("utf-8", errors="replace")
        except urllib.error.HTTPError as exc:
            raise LocalProviderError(
                f"Local LLM HTTP {exc.code} at {_redact_url(endpoint)}."
            ) from exc
        except (urllib.error.URLError, TimeoutError, OSError) as exc:
            raise LocalProviderError(
                f"Local LLM unreachable or timed out at {_redact_url(endpoint)}."
            ) from exc

        try:
            parsed = json.loads(raw_body)
        except json.JSONDecodeError as exc:
            raise LocalProviderError("Local LLM returned malformed JSON envelope.") from exc

        choices = parsed.get("choices") if isinstance(parsed, dict) else None
        if not choices or not isinstance(choices, list):
            raise LocalProviderError("Local LLM response missing choices.")

        message = choices[0].get("message") if isinstance(choices[0], dict) else None
        content = message.get("content") if isinstance(message, dict) else None
        if not isinstance(content, str) or not content.strip():
            raise LocalProviderError("Local LLM returned empty completion.")

        return content
