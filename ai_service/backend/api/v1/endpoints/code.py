from fastapi import APIRouter
from backend.schemas.lessons import ExplainCodeRequest, ExplainCodeResponse
from backend.services.providers import manager as provider_manager

router = APIRouter()


@router.post("/explain-code", response_model=ExplainCodeResponse)
def explain_code(data: ExplainCodeRequest) -> ExplainCodeResponse:
    return provider_manager.explain_code(data)
