from fastapi import APIRouter, BackgroundTasks, HTTPException, Request
from backend import config
from backend.config import MAX_ACTIVE_LESSON_JOBS
from backend.schemas.lessons import LessonRequest
from backend.services.job_tracker import (
    compute_base_filename,
    compute_cache_key,
    get_cached_job,
    get_or_queue_job,
    job_status,
)
from backend.services.lesson_pipeline import run_tracked_lesson
from backend.services.rate_limiter import enforce_rate_limit

router = APIRouter()


@router.post("/generate")
async def generate_lesson(
    data: LessonRequest,
    background_tasks: BackgroundTasks,
    request: Request,
    force: bool = False,
):
    import backend.services.job_tracker as jt

    if jt.shutting_down:
        raise HTTPException(
            status_code=503,
            detail="Service is shutting down; new jobs are not accepted.",
        )

    cache_key = compute_cache_key(data, revision=config.LESSON_CACHE_REVISION)
    base_filename = compute_base_filename(data.topic, force=force)

    existing_job_id = get_cached_job(cache_key, force=force)

    if existing_job_id is not None:
        existing_status = job_status.get(
            existing_job_id,
            {"status": "processing"},
        )

        return {
            "status": existing_status.get("status", "processing").capitalize(),
            "filename": f"{existing_job_id}.mp4",
            "text_file": f"{existing_job_id}.txt",
            "audio_file": f"{existing_job_id}.mp3",
            "jobId": existing_job_id,
            "cached": True,
        }

    await enforce_rate_limit(request, category="lesson")

    is_new_job, job_id = get_or_queue_job(
        base_filename,
        cache_key=cache_key,
        force=force,
        max_active_jobs=MAX_ACTIVE_LESSON_JOBS,
    )

    if not is_new_job:
        if job_id is None:
            raise HTTPException(
                status_code=503,
                detail="Lesson generation is busy. Please try again later.",
            )

        existing_status = job_status.get(
            job_id,
            {"status": "processing"},
        )

        return {
            "status": existing_status.get("status", "processing").capitalize(),
            "filename": f"{job_id}.mp4",
            "text_file": f"{job_id}.txt",
            "audio_file": f"{job_id}.mp3",
            "jobId": job_id,
            "cached": True,
        }

    background_tasks.add_task(run_tracked_lesson, data, base_filename)

    return {
        "status": "Processing",
        "filename": f"{base_filename}.mp4",
        "text_file": f"{base_filename}.txt",
        "audio_file": f"{base_filename}.mp3",
        "jobId": base_filename,
        "cached": False,
    }
