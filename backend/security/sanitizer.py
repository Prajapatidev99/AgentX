from __future__ import annotations

import re
from urllib.parse import urlparse

BLOCKED_URL_SCHEMES = {"javascript", "data", "vbscript", "file"}

SENSITIVE_ACTION_KEYWORDS = (
    "checkout",
    "pay now",
    "place order",
    "purchase",
    "confirm payment",
    "delete account",
    "remove account",
    "send message",
    "submit payment",
    "wire transfer",
)

PROMPT_INJECTION_PATTERNS = [
    re.compile(r"ignore\s+(all\s+)?previous\s+instructions", re.IGNORECASE),
    re.compile(r"system\s+prompt", re.IGNORECASE),
    re.compile(r"you\s+are\s+now\s+", re.IGNORECASE),
    re.compile(r"execute\s+arbitrary\s+code", re.IGNORECASE),
]


def is_safe_http_url(url: str) -> bool:
    try:
        parsed = urlparse(url.strip())
    except ValueError:
        return False
    if parsed.scheme.lower() in BLOCKED_URL_SCHEMES:
        return False
    return parsed.scheme.lower() in {"http", "https"} and bool(parsed.netloc)


def sanitize_untrusted_text(text: str, max_chars: int = 12000) -> str:
    """Clean untrusted webpage text and limit length before AI consumption."""
    cleaned = re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]", " ", text or "")
    cleaned = re.sub(r"\s+", " ", cleaned).strip()
    return cleaned[:max_chars]


def detect_prompt_injection_signals(text: str) -> list[str]:
    """Flag potential prompt-injection strings found inside untrusted webpage content."""
    hits: list[str] = []
    for pattern in PROMPT_INJECTION_PATTERNS:
        if pattern.search(text or ""):
            hits.append(pattern.pattern)
    return hits


def is_sensitive_action_text(text: str) -> bool:
    lowered = (text or "").lower()
    return any(keyword in lowered for keyword in SENSITIVE_ACTION_KEYWORDS)
