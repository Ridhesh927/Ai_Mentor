"""Contract between the RAG endpoints and the ingestion orchestrator (#780)."""

from typing import Protocol
from uuid import UUID

from fastapi import HTTPException


class UnknownSourceError(Exception):
    """The course or material does not exist."""


class AlreadyProcessingError(Exception):
    """Ingestion is already running for this source."""


class IngestionOrchestrator(Protocol):
    # begin_* must atomically claim the source (mark it processing) and return
    # the status, raising one of the errors above. run_* does the work and
    # records "indexed" or "failed".
    def begin_course(self, course_id: int, *, force: bool) -> str: ...

    def run_course(self, course_id: int, *, force: bool) -> None: ...

    def begin_material(self, material_id: UUID, course_id: int) -> str: ...

    def run_material(
        self, material_id: UUID, course_id: int, filename: str, data: bytes
    ) -> None: ...

    def get_material_status(self, material_id: UUID) -> str: ...

    def delete_material(self, material_id: UUID) -> None:
        """Remove chunks. Must succeed when there is nothing to remove."""


def get_ingestion_orchestrator() -> IngestionOrchestrator:
    # TODO(#780): return the real orchestrator.
    raise HTTPException(status_code=503, detail="Ingestion is unavailable.")
