from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field

from backend.agent.planner import planner
from backend.database.connection import db
from backend.security.auth import verify_local_token
from backend.tasks.task_manager import task_manager

router = APIRouter(
    prefix="/api/v1/tasks",
    tags=["tasks"],
    dependencies=[Depends(verify_local_token)],
)


class CreateTaskRequest(BaseModel):
    instruction: str = Field(min_length=2, max_length=2000)
    engine: str = Field(default="chromium")
    provider_id: str | None = None
    model: str | None = None
    base_url: str | None = None
    save_to_memory: bool = True


class FollowUpTaskRequest(BaseModel):
    question: str = Field(min_length=2, max_length=1000)
    provider_id: str | None = None
    model: str | None = None
    base_url: str | None = None


@router.get("")
async def list_tasks(
    limit: int = Query(default=30, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
) -> dict[str, object]:
    items = await db.list_tasks(limit=limit, offset=offset)
    return {"items": items, "limit": limit, "offset": offset}


@router.post("")
async def create_task(body: CreateTaskRequest) -> dict[str, object]:
    task = await task_manager.start_task(
        body.instruction,
        engine=body.engine,
        provider_id=body.provider_id,
        model=body.model,
        base_url=body.base_url,
        save_to_memory=body.save_to_memory,
    )
    return {"task": task}


@router.get("/{task_id}")
async def get_task(task_id: str) -> dict[str, object]:
    task = await db.get_task(task_id)
    if not task:
        raise HTTPException(status_code=404, detail="Task not found")
    logs = await db.get_task_logs(task_id)
    return {"task": task, "logs": logs}


@router.post("/{task_id}/pause")
async def pause_task(task_id: str) -> dict[str, object]:
    ok = await task_manager.pause_task(task_id)
    if not ok:
        raise HTTPException(status_code=400, detail="Task is not currently running")
    return {"ok": True}


@router.post("/{task_id}/resume")
async def resume_task(task_id: str) -> dict[str, object]:
    ok = await task_manager.resume_task(task_id)
    if not ok:
        raise HTTPException(status_code=400, detail="Task is not paused")
    return {"ok": True}


@router.post("/{task_id}/cancel")
async def cancel_task(task_id: str) -> dict[str, object]:
    await task_manager.cancel_task(task_id)
    return {"ok": True}


@router.post("/{task_id}/retry")
async def retry_task(task_id: str) -> dict[str, object]:
    existing = await db.get_task(task_id)
    if not existing:
        raise HTTPException(status_code=404, detail="Task not found")
    retried = await task_manager.start_task(existing["instruction"], engine=existing["engine"])
    return {"task": retried}


@router.delete("/{task_id}")
async def delete_task(task_id: str) -> dict[str, object]:
    deleted = await db.delete_task(task_id)
    if not deleted:
        raise HTTPException(status_code=404, detail="Task not found")
    return {"deleted": True}


@router.post("/{task_id}/followup")
async def followup_task(task_id: str, body: FollowUpTaskRequest) -> dict[str, object]:
    task = await db.get_task(task_id)
    if not task:
        raise HTTPException(status_code=404, detail="Task not found")
    result_data = task.get("result") or {}
    if not isinstance(result_data, dict):
        result_data = {}
    return await planner.answer_followup(
        body.question.strip(),
        str(task.get("instruction") or ""),
        result_data,
        provider_id=body.provider_id,
        model=body.model,
        base_url=body.base_url,
    )
