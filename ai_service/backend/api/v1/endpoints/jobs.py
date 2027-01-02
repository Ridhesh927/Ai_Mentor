import hashlib
import os

from fastapi import APIRouter, Header, HTTPException, Path, Response
from fastapi.responses import StreamingResponse

from backend import config
from backend.services.job_tracker import (
    get_job_status,
    iter_transcript,
    resolve_transcript_path,
)
from backend.services.media_processor import BASE_DIR

router = APIRouter()

ACTIVE_JOB_STATUSES = frozenset({"queued", "processing"})



@router.get("/status/{job_id}")
def get_status(
    response: Response,
    job_id: str = Path(..., min_length=1, max_length=150, pattern=r"^[\w-]+$"),
):
    payload = get_job_status(job_id)
    if payload.get("status") in ACTIVE_JOB_STATUSES:
        response.headers["Retry-After"] = str(config.JOB_STATUS_RETRY_AFTER_SECONDS)
    return payload

@router.get("/transcript/{filename}")
def get_transcript(
    if_none_match: str | None = Header(default=None, alias="If-None-Match"),
    filename: str = Path(
        ...,
        min_length=6,
        max_length=200,
        pattern=r"^[\w-]+\.txt$",
    ),
):
    file_path = resolve_transcript_path(BASE_DIR, filename)

    try:
        stream = file_path.open("rb")
    except FileNotFoundError:
        return {"error": "Transcript not found"}

    try:
        file_size = os.fstat(stream.fileno()).st_size

        if file_size > config.MAX_TRANSCRIPT_RESPONSE_BYTES:
            raise HTTPException(
                status_code=413,
                detail="Transcript is too large",
            )

        digest = hashlib.sha256()

        while chunk := stream.read(64 * 1024):
            digest.update(chunk)

        etag = f'"{digest.hexdigest()}"'

        if if_none_match:
            validators = [value.strip() for value in if_none_match.split(",")]

            matches = any(
                validator == "*" or validator.removeprefix("W/") == etag
                for validator in validators
            )

            if matches:
                stream.close()
                return Response(
                    status_code=304,
                    headers={"ETag": etag},
                )

        stream.seek(0)

        return StreamingResponse(
            iter_transcript(stream),
            media_type="text/plain",
            headers={"ETag": etag},
        )

    except Exception:
        stream.close()
        raise
