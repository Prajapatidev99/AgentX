from __future__ import annotations

from dataclasses import asdict
from typing import Any

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from backend.browsers.base import EngineType
from backend.browsers.manager import browser_manager
from backend.security.auth import verify_local_token

router = APIRouter(
    prefix="/api/v1/browsers",
    tags=["browsers"],
    dependencies=[Depends(verify_local_token)],
)


class CreateSessionRequest(BaseModel):
    engine: EngineType = "chromium"
    persistent_profile: str | None = None


class ExecuteActionRequest(BaseModel):
    action: dict[str, Any]
    user_confirmed: bool = False


@router.get("/sessions")
async def list_sessions() -> dict[str, object]:
    return {
        "max_concurrent": browser_manager.max_concurrent,
        "sessions": [asdict(s) for s in browser_manager.list_sessions()],
    }


@router.post("/sessions")
async def create_session(body: CreateSessionRequest) -> dict[str, object]:
    try:
        info = await browser_manager.create_session(
            engine=body.engine, persistent_profile=body.persistent_profile
        )
        return {"session": asdict(info)}
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/sessions/{session_id}/action")
async def run_action(session_id: str, body: ExecuteActionRequest) -> dict[str, object]:
    result = await browser_manager.execute_action(
        session_id, body.action, user_confirmed=body.user_confirmed
    )
    return {"result": asdict(result)}


@router.delete("/sessions/{session_id}")
async def close_session(session_id: str) -> dict[str, object]:
    await browser_manager.close_session(session_id)
    return {"closed": True}
