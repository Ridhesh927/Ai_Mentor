from fastapi import APIRouter, Depends, Request
from backend.schemas.lessons import QuizRequest, QuizResponse
from backend.services.providers import manager as provider_manager

from backend.services.rate_limiter import enforce_rate_limit


async def enforce_interactive_rate_limit(request: Request):
    await enforce_rate_limit(request, category="interactive")


router = APIRouter()


@router.post(
    "/generate-quiz",
    response_model=QuizResponse,
    dependencies=[Depends(enforce_interactive_rate_limit)],
)
def generate_quiz(data: QuizRequest):
    return provider_manager.generate_quiz(data)
