from __future__ import annotations

from dataclasses import asdict

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from backend.ai.model_config import create_ai_provider
from backend.ai.provider import AIProviderError
from backend.config import (
    clear_provider_api_key,
    get_provider_key_summaries,
    get_settings,
    save_provider_api_key,
)
from backend.security.auth import verify_local_token

router = APIRouter(
    prefix="/api/v1/ai",
    tags=["ai"],
    dependencies=[Depends(verify_local_token)],
)


class AIStatusQuery(BaseModel):
    provider_id: str | None = None
    model: str | None = None
    base_url: str | None = None


class AIPromptTestRequest(BaseModel):
    prompt: str = Field(min_length=1, max_length=2000)
    provider_id: str | None = None
    model: str | None = None
    base_url: str | None = None


class AIVisionRequest(BaseModel):
    prompt: str = Field(
        default="Summarize the key visible UI elements, headings, prices, and calls-to-action in this webpage screenshot.",
        min_length=1,
        max_length=2000,
    )
    image_data_url: str = Field(min_length=16, max_length=8_000_000)
    provider_id: str | None = None
    model: str | None = None
    base_url: str | None = None
    enable_thinking: bool = True


class SaveAPIKeyRequest(BaseModel):
    provider_id: str = Field(min_length=2, max_length=40)
    api_key: str = Field(min_length=4, max_length=512)


@router.get("/keys")
async def list_api_keys() -> dict[str, object]:
    """Return masked configuration status for each AI provider."""
    return {"keys": get_provider_key_summaries()}


@router.post("/keys")
async def save_api_key(body: SaveAPIKeyRequest) -> dict[str, object]:
    """Validate and save a provider API key to local backend user data storage."""
    try:
        saved = save_provider_api_key(body.provider_id, body.api_key)
        return {"ok": True, **saved}
    except ValueError as exc:
        raise HTTPException(status_code=400, detail={"code": "invalid_key", "message": str(exc)}) from exc


@router.delete("/keys/{provider_id}")
async def delete_api_key(provider_id: str) -> dict[str, object]:
    """Remove a saved provider API key from local backend user data storage."""
    try:
        cleared = clear_provider_api_key(provider_id)
        return {"ok": True, **cleared}
    except ValueError as exc:
        raise HTTPException(status_code=400, detail={"code": "invalid_provider", "message": str(exc)}) from exc


@router.get("/status")
async def ai_status(
    provider_id: str | None = None,
    model: str | None = None,
    base_url: str | None = None,
) -> dict[str, object]:
    settings = get_settings()
    provider = create_ai_provider(provider_id=provider_id, base_url=base_url)
    health = await provider.health_check(model or settings.ai_model)
    return asdict(health)


@router.get("/models")
async def list_models(
    provider_id: str | None = None,
    base_url: str | None = None,
) -> dict[str, object]:
    provider = create_ai_provider(provider_id=provider_id, base_url=base_url)
    try:
        models = await provider.list_models()
        return {"provider": provider.provider_id, "models": [asdict(m) for m in models]}
    except AIProviderError as exc:
        raise HTTPException(status_code=400, detail={"code": exc.code, "message": str(exc)}) from exc


@router.post("/test")
async def test_prompt(body: AIPromptTestRequest) -> dict[str, object]:
    settings = get_settings()
    provider = create_ai_provider(provider_id=body.provider_id, base_url=body.base_url)
    try:
        resp = await provider.complete(
            messages=[{"role": "user", "content": body.prompt}],
            model=body.model or settings.ai_model,
            max_tokens=400,
            enable_thinking=False,
        )
        return {
            "provider": resp.provider,
            "model": resp.model,
            "content": resp.content,
            "usage": resp.usage,
        }
    except AIProviderError as exc:
        raise HTTPException(status_code=400, detail={"code": exc.code, "message": str(exc)}) from exc


@router.post("/vision")
async def analyze_vision(body: AIVisionRequest) -> dict[str, object]:
    url_val = body.image_data_url.strip()
    is_valid_data = url_val.startswith(
        ("data:image/png;base64,", "data:image/jpeg;base64,", "data:image/webp;base64,")
    )
    is_valid_https = url_val.startswith("https://")
    if not is_valid_data and not is_valid_https:
        raise HTTPException(
            status_code=400,
            detail={"code": "invalid_image", "message": "Only base64 image data URLs or HTTPS image URLs are allowed."},
        )

    settings = get_settings()
    provider = create_ai_provider(provider_id=body.provider_id, base_url=body.base_url)
    chosen_model = body.model or settings.ai_vision_model

    try:
        resp = await provider.complete(
            messages=[
                {
                    "role": "user",
                    "content": [
                        {"type": "text", "text": body.prompt},
                        {"type": "image_url", "image_url": {"url": url_val}},
                    ],
                }
            ],
            model=chosen_model,
            temperature=0.6,
            top_p=0.95,
            max_tokens=2048,
            enable_thinking=body.enable_thinking,
        )
        return {
            "provider": resp.provider,
            "model": resp.model,
            "content": resp.content,
            "reasoning_content": resp.reasoning_content,
            "usage": resp.usage,
        }
    except AIProviderError as exc:
        raise HTTPException(status_code=400, detail={"code": exc.code, "message": str(exc)}) from exc
