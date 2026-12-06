from __future__ import annotations

from fastapi import APIRouter

from backend.browsers.manager import browser_manager
from backend.config import get_settings, mask_secret

router = APIRouter(tags=["health"])


@router.get("/health")
async def health() -> dict[str, object]:
    settings = get_settings()
    return {
        "status": "ok",
        "service": "agentx-backend",
        "ai_provider": settings.ai_provider,
        "ai_model": settings.ai_model,
        "nvidia_key_configured": bool(settings.nvidia_api_key),
        "masked_nvidia_key": mask_secret(settings.nvidia_api_key),
        "max_concurrent_browsers": settings.max_concurrent_browsers,
        "active_playwright_sessions": len(browser_manager.list_sessions()),
    }
