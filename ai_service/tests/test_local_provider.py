from __future__ import annotations

import io
import json
import sys
import urllib.error
from pathlib import Path
from unittest.mock import patch

import pytest

AI_SERVICE_ROOT = Path(__file__).resolve().parents[1]
if str(AI_SERVICE_ROOT) not in sys.path:
    sys.path.insert(0, str(AI_SERVICE_ROOT))

from backend.services.providers.local_provider import LocalAIProvider, LocalProviderError


class _FakeResponse:
    def __init__(self, body: bytes) -> None:
        self._body = body

    def read(self) -> bytes:
        return self._body

    def __enter__(self) -> "_FakeResponse":
        return self

    def __exit__(self, exc_type, exc, tb) -> None:
        return None


def test_disabled_by_default_does_not_open_network() -> None:
    provider = LocalAIProvider(enabled=False)
    assert provider.provider_name == "local"
    with patch("urllib.request.urlopen") as mock_urlopen:
        with pytest.raises(LocalProviderError, match="disabled"):
            provider._generate_raw_completion("sys", {"topic": "SQL"})
        mock_urlopen.assert_not_called()


def test_successful_completion() -> None:
    provider = LocalAIProvider(
        base_url="http://127.0.0.1:11434/v1",
        model="qwen2.5:3b",
        enabled=True,
    )
    payload = json.dumps(
        {"choices": [{"message": {"content": "{\"ok\":true}"}}]}
    ).encode("utf-8")
    with patch("urllib.request.urlopen", return_value=_FakeResponse(payload)):
        out = provider._generate_raw_completion("sys", {"topic": "SQL"})
    assert out == '{"ok":true}'


def test_http_error_redacts_query() -> None:
    provider = LocalAIProvider(base_url="http://127.0.0.1:11434/v1", enabled=True)
    err = urllib.error.HTTPError(
        "http://127.0.0.1:11434/v1/chat/completions?api_key=secret",
        503,
        "Busy",
        None,
        io.BytesIO(b"busy"),
    )
    with patch("urllib.request.urlopen", side_effect=err):
        with pytest.raises(LocalProviderError, match="HTTP 503") as exc:
            provider._generate_raw_completion("sys", {"topic": "SQL"})
    assert "secret" not in str(exc.value)
