from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from typing import Any, Literal

from pydantic import BaseModel, Field, field_validator

from backend.security.sanitizer import is_safe_http_url, is_sensitive_action_text

ActionType = Literal[
    "navigate",
    "click",
    "type",
    "fill",
    "scroll",
    "select",
    "read_content",
    "extract_tables",
    "screenshot",
    "wait_for_selector",
    "switch_tab",
]

EngineType = Literal["chromium", "firefox", "webkit"]


class BrowserAction(BaseModel):
    action: ActionType
    target: str | None = Field(default=None, max_length=500)
    value: str | None = Field(default=None, max_length=2000)
    url: str | None = Field(default=None, max_length=1500)
    tab_index: int | None = Field(default=None, ge=0, le=20)

    @field_validator("url")
    @classmethod
    def check_url(cls, val: str | None) -> str | None:
        if val is not None and not is_safe_http_url(val):
            raise ValueError(f"Unsafe or unsupported URL scheme: {val}")
        return val


def validate_browser_action(raw: dict[str, Any]) -> tuple[BrowserAction, bool, str | None]:
    """Validate an AI or user action against strict schemas and sensitive-action gates."""
    action = BrowserAction.model_validate(raw)

    if action.action == "navigate" and not action.url:
        raise ValueError("Action 'navigate' requires a valid 'url'.")
    if action.action in {"click", "type", "fill", "select", "wait_for_selector"} and not action.target:
        raise ValueError(f"Action '{action.action}' requires a 'target' locator or label.")
    if action.action in {"type", "fill", "select"} and action.value is None:
        raise ValueError(f"Action '{action.action}' requires a 'value'.")

    combined_text = f"{action.target or ''} {action.value or ''}"
    if is_sensitive_action_text(combined_text):
        return (
            action,
            True,
            f"Sensitive action requires user confirmation: {action.action} -> {action.target}",
        )

    return action, False, None


@dataclass
class BrowserSessionInfo:
    session_id: str
    engine: EngineType
    status: str
    current_url: str = ""
    tabs_count: int = 1
    last_error: str | None = None


@dataclass
class ActionExecutionResult:
    ok: bool
    action: str
    url: str = ""
    title: str = ""
    content_snippet: str = ""
    tables: list[list[list[str]]] = field(default_factory=list)
    screenshot_base64: str | None = None
    requires_user_action: bool = False
    user_action_reason: str | None = None
    error: str | None = None


class BrowserEngineAdapter(ABC):
    engine_name: EngineType

    @abstractmethod
    async def launch_context(self, playwright: Any, profile_dir: str | None = None) -> Any:
        """Launch or create an isolated browser context for this engine."""
