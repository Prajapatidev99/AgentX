from __future__ import annotations

from backend.ai.nvidia_nim import OpenAICompatibleProvider
from backend.ai.provider import AIProvider
from backend.config import get_settings


def create_ai_provider(
    provider_id: str | None = None,
    base_url: str | None = None,
) -> AIProvider:
    settings = get_settings()
    active_provider = (provider_id or settings.ai_provider).strip().lower()

    if active_provider == "hosted-proxy":
        return OpenAICompatibleProvider(
            provider_id="hosted-proxy",
            base_url=base_url or settings.ai_proxy_url or "http://127.0.0.1:8787/v1",
            api_key=None,
        )

    if active_provider == "nvidia-nim":
        effective_base = (base_url or settings.ai_base_url or "https://integrate.api.nvidia.com/v1").rstrip("/")
        if (
            not settings.nvidia_api_key
            and settings.ai_proxy_url
            and effective_base == "https://integrate.api.nvidia.com/v1"
        ):
            return OpenAICompatibleProvider(
                provider_id="hosted-proxy",
                base_url=settings.ai_proxy_url,
                api_key=None,
            )
        return OpenAICompatibleProvider(
            provider_id="nvidia-nim",
            base_url=effective_base,
            api_key=settings.nvidia_api_key,
        )

    if active_provider == "groq":
        return OpenAICompatibleProvider(
            provider_id="groq",
            base_url=base_url or "https://api.groq.com/openai/v1",
            api_key=settings.groq_api_key,
        )

    if active_provider == "custom-openai":
        return OpenAICompatibleProvider(
            provider_id="custom-openai",
            base_url=base_url or settings.ai_base_url or "http://127.0.0.1:11434/v1",
            api_key=settings.custom_api_key or settings.nvidia_api_key,
        )

    # Default fallback to OpenAI-compatible adapter for configurable URLs
    return OpenAICompatibleProvider(
        provider_id=active_provider,
        base_url=base_url or settings.ai_base_url,
        api_key=settings.gemini_api_key or settings.nvidia_api_key,
    )
