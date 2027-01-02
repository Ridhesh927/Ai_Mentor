import logging
from contextlib import contextmanager
from typing import Annotated
from uuid import UUID

from fastapi import (
    APIRouter,
    BackgroundTasks,
    Depends,
    File,
    Form,
    HTTPException,
    Path,
    Request,
    UploadFile,
)
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from fastapi.routing import APIRoute

from backend import config
from backend.extractors import registry
from backend.schemas.rag import (
    CourseIngestionResponse,
    MaterialDeletedResponse,
    MaterialStatusResponse,
)
from backend.services import job_tracker
from backend.services.ingestion import (
    AlreadyProcessingError,
    IngestionOrchestrator,
    UnknownSourceError,
    get_ingestion_orchestrator,
)
from backend.utils.service_auth import verify_service_key

logger = logging.getLogger(__name__)


class RedactedValidationRoute(APIRoute):
    """Keep submitted values (possibly document text) out of 422 responses."""

    def get_route_handler(self):
        handler = super().get_route_handler()

        async def redacted(request: Request):
            try:
                return await handler(request)
            except RequestValidationError as exc:
                errors = [
                    {"type": e["type"], "loc": list(e["loc"]), "msg": e["msg"]}
                    for e in exc.errors()
                ]
                return JSONResponse({"detail": errors}, status_code=422)

        return redacted


def require_rag_available() -> None:
    if not config.RAG_ENABLED or job_tracker.shutting_down:
        raise HTTPException(status_code=503, detail="RAG is unavailable.")


router = APIRouter(
    prefix="/rag",
    tags=["rag"],
    route_class=RedactedValidationRoute,
    # Order matters: unauthenticated callers get 401, not the RAG state.
    dependencies=[Depends(verify_service_key), Depends(require_rag_available)],
    responses={401: {}, 503: {}},
)

Orchestrator = Annotated[IngestionOrchestrator, Depends(get_ingestion_orchestrator)]
CourseId = Annotated[int, Path(gt=0)]


@contextmanager
def domain_errors():
    try:
        yield
    except UnknownSourceError:
        raise HTTPException(status_code=404, detail="Not found.") from None
    except AlreadyProcessingError:
        raise HTTPException(status_code=409, detail="Ingestion is already running.") from None


def run_safely(task, *args, **kwargs) -> None:
    try:
        task(*args, **kwargs)
    except Exception as exc:
        # Type only: exception messages can contain document text.
        logger.error("RAG ingestion failed: %s", type(exc).__name__)


@router.post(
    "/ingest/course/{course_id}",
    status_code=202,
    response_model=CourseIngestionResponse,
    responses={404: {}, 409: {}},
)
def ingest_course(
    course_id: CourseId,
    background_tasks: BackgroundTasks,
    orchestrator: Orchestrator,
    force: bool = False,
):
    with domain_errors():
        current = orchestrator.begin_course(course_id, force=force)
    background_tasks.add_task(run_safely, orchestrator.run_course, course_id, force=force)
    return {"course_id": course_id, "status": current}


@router.post(
    "/ingest/material/{material_id}",
    status_code=202,
    response_model=MaterialStatusResponse,
    responses={404: {}, 409: {}, 413: {}, 415: {}},
)
def ingest_material(
    material_id: UUID,
    background_tasks: BackgroundTasks,
    orchestrator: Orchestrator,
    file: Annotated[UploadFile, File()],
    course_id: Annotated[int, Form(gt=0)],
):
    filename = file.filename or ""
    extension = "." + filename.rsplit(".", 1)[-1].lower() if "." in filename else ""
    if extension not in registry.extractors:
        raise HTTPException(status_code=415, detail="Unsupported file format.")

    data = file.file.read(config.RAG_MAX_UPLOAD_BYTES + 1)
    if len(data) > config.RAG_MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=413, detail="File exceeds the maximum allowed size.")

    with domain_errors():
        current = orchestrator.begin_material(material_id, course_id)
    background_tasks.add_task(
        run_safely, orchestrator.run_material, material_id, course_id, filename, data
    )
    return {"material_id": material_id, "status": current}


@router.delete(
    "/materials/{material_id}", response_model=MaterialDeletedResponse, responses={409: {}}
)
def delete_material(material_id: UUID, orchestrator: Orchestrator):
    with domain_errors():
        try:
            orchestrator.delete_material(material_id)
        except UnknownSourceError:
            pass  # Already gone: deletion is idempotent.
    return {"material_id": material_id}


@router.get(
    "/materials/{material_id}/status",
    response_model=MaterialStatusResponse,
    responses={404: {}},
)
def material_status(material_id: UUID, orchestrator: Orchestrator):
    with domain_errors():
        current = orchestrator.get_material_status(material_id)
    return {"material_id": material_id, "status": current}
