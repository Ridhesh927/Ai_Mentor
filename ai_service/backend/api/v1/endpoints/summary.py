from fastapi import APIRouter, Depends, Request

from backend.schemas.summary import SummaryRequest, SummaryResponse
from backend.services.providers import manager as provider_manager

from backend.services.rate_limiter import enforce_rate_limit


async def enforce_interactive_rate_limit(request: Request):
    await enforce_rate_limit(request, category="interactive")


router = APIRouter()


@router.post(
    "/generate-summary",
    response_model=SummaryResponse,
    dependencies=[Depends(enforce_interactive_rate_limit)],
)
def generate_summary(data: SummaryRequest) -> SummaryResponse:
    """Return an introduction paragraph and key concepts for a topic."""
    return provider_manager.generate_summary(data)
