from uuid import uuid4

import pytest
from fastapi.testclient import TestClient

from backend import config
from backend.main import create_app
from backend.services import job_tracker
from backend.services.ingestion import (
    AlreadyProcessingError,
    UnknownSourceError,
    get_ingestion_orchestrator,
)

KEY = {"x-service-key": "test-secret"}
MID = uuid4()
ENDPOINTS = [
    ("post", "/rag/ingest/course/1"),
    ("post", f"/rag/ingest/material/{MID}"),
    ("delete", f"/rag/materials/{MID}"),
    ("get", f"/rag/materials/{MID}/status"),
]


class FakeOrchestrator:
    error = None
    run_error = None

    def _check(self):
        if self.error:
            raise self.error

    def begin_course(self, course_id, *, force):
        self._check()
        return "processing"

    def begin_material(self, material_id, course_id):
        self._check()
        return "processing"

    def run_course(self, course_id, *, force):
        self.ran = (course_id, force)

    def run_material(self, material_id, course_id, filename, data):
        if self.run_error:
            raise self.run_error
        self.ran = (material_id, course_id, filename, data)

    def get_material_status(self, material_id):
        self._check()
        return "indexed"

    def delete_material(self, material_id):
        self._check()


@pytest.fixture
def fake():
    return FakeOrchestrator()


@pytest.fixture
def client(monkeypatch, fake):
    monkeypatch.setattr("backend.utils.service_auth.AI_SERVICE_KEY", "test-secret")
    monkeypatch.setattr(config, "RAG_ENABLED", True)
    monkeypatch.setattr(job_tracker, "shutting_down", False)
    app = create_app()
    app.dependency_overrides[get_ingestion_orchestrator] = lambda: fake
    return TestClient(app)


def upload(client, name="notes.md", data=b"# Title", course_id="1"):
    return client.post(
        f"/rag/ingest/material/{MID}",
        headers=KEY,
        files={"file": (name, data)},
        data={"course_id": course_id},
    )


@pytest.mark.parametrize("method,path", ENDPOINTS)
def test_requires_service_key(client, method, path):
    assert getattr(client, method)(path).status_code == 401


@pytest.mark.parametrize("method,path", ENDPOINTS)
@pytest.mark.parametrize(
    "target,name,value",
    [
        (config, "RAG_ENABLED", False),
        (job_tracker, "shutting_down", True),
    ],
)
def test_unavailable(client, monkeypatch, method, path, target, name, value):
    monkeypatch.setattr(target, name, value)
    assert getattr(client, method)(path, headers=KEY).status_code == 503


def test_course_and_material_accepted(client, fake):
    response = client.post("/rag/ingest/course/3?force=true", headers=KEY)
    assert response.status_code == 202
    assert fake.ran == (3, True)

    response = upload(client)
    assert response.status_code == 202
    assert response.json() == {"material_id": str(MID), "status": "processing"}
    assert fake.ran == (MID, 1, "notes.md", b"# Title")


@pytest.mark.parametrize(
    "error,code",
    [
        (UnknownSourceError(), 404),
        (AlreadyProcessingError(), 409),
    ],
)
def test_domain_errors(client, fake, error, code):
    fake.error = error
    assert client.post("/rag/ingest/course/1", headers=KEY).status_code == code
    assert upload(client).status_code == code


def test_unknown_status_is_404(client, fake):
    fake.error = UnknownSourceError()
    assert client.get(f"/rag/materials/{MID}/status", headers=KEY).status_code == 404


def test_oversize_and_unsupported(client, monkeypatch):
    monkeypatch.setattr(config, "RAG_MAX_UPLOAD_BYTES", 4)
    assert upload(client, data=b"12345").status_code == 413
    assert upload(client, name="a.exe").status_code == 415


def test_delete_twice_matches(client):
    first = client.delete(f"/rag/materials/{MID}", headers=KEY)
    second = client.delete(f"/rag/materials/{MID}", headers=KEY)
    assert first.status_code == second.status_code == 200
    assert first.json() == second.json()


def test_validation_and_logs_do_not_echo_text(client, fake, caplog):
    response = client.post(
        f"/rag/ingest/material/{MID}",
        headers=KEY,
        data={"file": "SECRET-TEXT", "course_id": "SECRET-TEXT"},
    )
    assert response.status_code == 422
    assert "SECRET-TEXT" not in response.text

    fake.run_error = RuntimeError("SECRET-TEXT")
    assert upload(client, data=b"SECRET-TEXT").status_code == 202
    assert "SECRET-TEXT" not in caplog.text


def test_openapi_lists_endpoints(client):
    paths = client.app.openapi()["paths"]
    assert "/rag/ingest/course/{course_id}" in paths
    assert "/rag/ingest/material/{material_id}" in paths
    assert "/rag/materials/{material_id}" in paths
    assert "/rag/materials/{material_id}/status" in paths
