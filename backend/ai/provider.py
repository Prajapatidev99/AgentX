from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from typing import Any


@dataclass(frozen=True)
class AIModelInfo:
    id: str
    owned_by: str = ""


@dataclass(frozen=True)
class AIHealthStatus:
    provider: str
    configured: bool
    reachable: bool
    active_model: str
    model_available: bool | None
    available_qwen_models: list[str] = field(default_factory=list)
    masked_key: str = "Not configured"
    error: str | None = None


@dataclass(frozen=True)
class AIResponse:
    content: str
    model: str
    provider: str
    reasoning_content: str | None = None
    parsed_json: dict[str, Any] | list[Any] | None = None
    usage: dict[str, Any] | None = None


class AIProviderError(Exception):
    def __init__(self, message: str, code: str = "ai_error", retryable: bool = False) -> None:
        super().__init__(message)
        self.code = code
        self.retryable = retryable


class AIProvider(ABC):
    provider_id: str

    @abstractmethod
    async def list_models(self) -> list[AIModelInfo]:
        """Query the provider for available models."""

    @abstractmethod
    async def health_check(self, configured_model: str) -> AIHealthStatus:
        """Check connectivity, key status, and configured model availability."""

    @abstractmethod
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
        """Execute a chat completion request."""
