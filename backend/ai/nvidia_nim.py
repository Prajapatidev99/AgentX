from __future__ import annotations

import asyncio
import json
import re
from typing import Any

import httpx

from backend.ai.provider import (
    AIHealthStatus,
    AIModelInfo,
    AIProvider,
    AIProviderError,
    AIResponse,
)
from backend.config import mask_secret


def _extract_json_payload(raw_text: str) -> dict[str, Any] | list[Any] | None:
    text = (raw_text or "").strip()
    if not text:
        return None
    try:
        parsed = json.loads(text)
        if isinstance(parsed, (dict, list)):
            return parsed
    except json.JSONDecodeError:
        pass

    fence_match = re.search(r"```(?:json)?\s*([\s\S]*?)```", text, re.IGNORECASE)
    if fence_match:
        try:
            parsed = json.loads(fence_match.group(1).strip())
            if isinstance(parsed, (dict, list)):
                return parsed
        except json.JSONDecodeError:
            pass

    for opener, closer in (("{", "}"), ("[", "]")):
        start = text.find(opener)
        end = text.rfind(closer)
        if start != -1 and end > start:
            try:
                parsed = json.loads(text[start : end + 1])
                if isinstance(parsed, (dict, list)):
                    return parsed
            except json.JSONDecodeError:
                continue
    return None


class OpenAICompatibleProvider(AIProvider):
    """Async adapter for NVIDIA NIM and OpenAI-compatible inference endpoints."""

    def __init__(
        self,
        provider_id: str,
        base_url: str,
        api_key: str | None,
        timeout_seconds: float = 90.0,
    ) -> None:
        self.provider_id = provider_id
        self.base_url = base_url.rstrip("/")
        self.api_key = api_key
        self.timeout_seconds = timeout_seconds

    def _headers(self) -> dict[str, str]:
        headers = {"Content-Type": "application/json", "Accept": "application/json"}
        if self.api_key:
            headers["Authorization"] = f"Bearer {self.api_key}"
        return headers

    async def list_models(self) -> list[AIModelInfo]:
        keyless_allowed = self.provider_id in ("custom-openai", "hosted-proxy")
        if not self.api_key and not keyless_allowed:
            raise AIProviderError(
                f"API key is not configured for provider '{self.provider_id}'.",
                code="missing_api_key",
            )

        url = f"{self.base_url}/models"
        try:
            async with httpx.AsyncClient(timeout=15.0) as client:
                resp = await client.get(url, headers=self._headers())
        except httpx.TimeoutException as exc:
            raise AIProviderError("Timed out querying available models.", code="timeout", retryable=True) from exc
        except httpx.RequestError as exc:
            raise AIProviderError(f"Network error querying models: {exc}", code="network_error", retryable=True) from exc

        if resp.status_code == 401:
            raise AIProviderError("Authentication failed (invalid API key).", code="unauthorized")
        if resp.status_code == 429:
            raise AIProviderError("Rate limit exceeded while listing models.", code="rate_limit", retryable=True)
        if resp.status_code >= 400:
            raise AIProviderError(f"Model endpoint returned HTTP {resp.status_code}.", code="http_error")

        payload = resp.json()
        items = payload.get("data", []) if isinstance(payload, dict) else []
        models: list[AIModelInfo] = []
        for entry in items:
            if isinstance(entry, dict) and isinstance(entry.get("id"), str):
                models.append(
                    AIModelInfo(id=entry["id"], owned_by=str(entry.get("owned_by", "")))
                )
        return models

    async def health_check(self, configured_model: str) -> AIHealthStatus:
        keyless_allowed = self.provider_id in ("custom-openai", "hosted-proxy")
        configured = bool(self.api_key) or keyless_allowed
        masked = (
            "Hosted Proxy (Managed)"
            if self.provider_id == "hosted-proxy"
            else mask_secret(self.api_key)
        )
        if not configured:
            return AIHealthStatus(
                provider=self.provider_id,
                configured=False,
                reachable=False,
                active_model=configured_model,
                model_available=None,
                masked_key=masked,
                error="API key not set in backend environment (.env).",
            )

        try:
            models = await self.list_models()
            model_ids = [m.id for m in models]
            qwen_models = [mid for mid in model_ids if "qwen" in mid.lower()][:20]
            available = configured_model in model_ids if model_ids else None
            return AIHealthStatus(
                provider=self.provider_id,
                configured=True,
                reachable=True,
                active_model=configured_model,
                model_available=available,
                available_qwen_models=qwen_models,
                masked_key=masked,
                error=None
                if available is not False
                else f"Configured model '{configured_model}' was not found in {self.provider_id} /models catalog.",
            )
        except AIProviderError as exc:
            return AIHealthStatus(
                provider=self.provider_id,
                configured=True,
                reachable=False,
                active_model=configured_model,
                model_available=None,
                masked_key=masked,
                error=str(exc),
            )

    async def complete(
        self,
        messages: list[dict[str, Any]],
        model: str,
        *,
        temperature: float = 0.2,
        top_p: float | None = None,
        max_tokens: int = 1600,
        expect_json: bool = False,
        enable_thinking: bool | None = None,
    ) -> AIResponse:
        keyless_allowed = self.provider_id in ("custom-openai", "hosted-proxy")
        if not self.api_key and not keyless_allowed:
            raise AIProviderError(
                f"API key not configured for '{self.provider_id}'. Set it in Settings or backend/.env.",
                code="missing_api_key",
            )

        url = f"{self.base_url}/chat/completions"
        body: dict[str, Any] = {
            "model": model,
            "messages": messages,
            "temperature": temperature,
            "max_tokens": max_tokens,
        }
        if top_p is not None:
            body["top_p"] = top_p
        if enable_thinking is not None and self.provider_id in ("nvidia-nim", "hosted-proxy"):
            body["chat_template_kwargs"] = {"enable_thinking": enable_thinking}
            if enable_thinking:
                body["reasoning_budget"] = max(1024, min(max_tokens, 8192))
        if expect_json:
            body["response_format"] = {"type": "json_object"}

        last_error: AIProviderError | None = None
        for attempt in range(3):
            try:
                async with httpx.AsyncClient(timeout=self.timeout_seconds) as client:
                    resp = await client.post(url, headers=self._headers(), json=body)
            except httpx.TimeoutException as exc:
                last_error = AIProviderError("AI request timed out.", code="timeout", retryable=True)
                await asyncio.sleep(1.0 * (attempt + 1))
                continue
            except httpx.RequestError as exc:
                raise AIProviderError(f"AI connection error: {exc}", code="network_error", retryable=True) from exc

            if resp.status_code == 429:
                retry_after = float(resp.headers.get("Retry-After", "2"))
                last_error = AIProviderError(
                    "Provider rate limit (429) reached.", code="rate_limit", retryable=True
                )
                if attempt < 2:
                    await asyncio.sleep(min(retry_after, 6.0))
                    continue
                raise last_error

            if resp.status_code == 401:
                raise AIProviderError("Unauthorized: check your backend API key.", code="unauthorized")

            if resp.status_code == 404 or (resp.status_code == 400 and "model" in resp.text.lower()):
                # Retry once without response_format if endpoint rejects json_object parameter
                if expect_json and "response_format" in body and resp.status_code == 400:
                    body.pop("response_format", None)
                    continue
                raise AIProviderError(
                    f"Model '{model}' unavailable or rejected ({resp.status_code}): {resp.text[:220]}",
                    code="model_unavailable",
                )

            if resp.status_code >= 500:
                last_error = AIProviderError(
                    f"Provider server error ({resp.status_code}).", code="server_error", retryable=True
                )
                await asyncio.sleep(1.0 * (attempt + 1))
                continue

            if resp.status_code >= 400:
                raise AIProviderError(
                    f"Provider error ({resp.status_code}): {resp.text[:240]}", code="bad_request"
                )

            data = resp.json()
            choices = data.get("choices") or []
            if not choices:
                raise AIProviderError("Provider returned empty choices.", code="invalid_response")

            msg_obj = choices[0].get("message", {})
            message_content = msg_obj.get("content", "")
            reasoning_content = msg_obj.get("reasoning_content")
            if isinstance(message_content, list):
                message_content = "".join(
                    part.get("text", "") for part in message_content if isinstance(part, dict)
                )

            parsed_json = _extract_json_payload(message_content) if expect_json else None
            if expect_json and parsed_json is None:
                raise AIProviderError(
                    "AI response did not contain valid JSON.", code="invalid_json"
                )

            return AIResponse(
                content=str(message_content),
                model=str(data.get("model", model)),
                provider=self.provider_id,
                reasoning_content=str(reasoning_content) if reasoning_content else None,
                parsed_json=parsed_json,
                usage=data.get("usage"),
            )

        raise last_error or AIProviderError("AI request failed after retries.", code="failed")
