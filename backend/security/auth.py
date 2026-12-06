from __future__ import annotations

import secrets
from fastapi import Header, HTTPException, status

from backend.config import get_settings


def verify_local_token(authorization: str | None = Header(default=None)) -> None:
    """Validate ephemeral Electron session bearer token when configured."""
    expected = get_settings().api_token
    if not expected:
        return
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing or invalid AgentX session authorization header.",
        )
    provided = authorization.removeprefix("Bearer ").strip()
    if not secrets.compare_digest(provided, expected):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid AgentX session token.",
        )
