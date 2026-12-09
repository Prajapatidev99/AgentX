from __future__ import annotations

import json
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field

from backend.agent.memory import agent_memory
from backend.database.connection import db
from backend.extraction.extractor import build_comparison_matrix, extractor
from backend.reports.generator import ReportFormat, generate_report
from backend.security.auth import verify_local_token
from backend.tasks.task_manager import task_manager

router = APIRouter(
    prefix="/api/v1",
    tags=["research-and-reports"],
    dependencies=[Depends(verify_local_token)],
)


class ExtractUrlRequest(BaseModel):
    url: str
    use_browser: bool = False
    engine: str = "chromium"


class ExportReportRequest(BaseModel):
    task_id: str | None = None
    title: str = Field(min_length=2, max_length=200)
    objective: str = Field(min_length=2, max_length=1000)
    summary: str = Field(min_length=1)
    records: list[dict[str, Any]] = Field(default_factory=list)
    findings: list[str] = Field(default_factory=list)
    sources: list[str] = Field(default_factory=list)
    limitations: list[str] = Field(default_factory=list)
    conclusion: str = "Review verified source links above."
    format: ReportFormat = "markdown"


class SaveAutomationRequest(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    description: str = Field(default="", max_length=400)
    instruction_template: str = Field(min_length=3, max_length=1500)
    engine: str = "chromium"


class CreateScheduleRequest(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    instruction: str = Field(min_length=3, max_length=1500)
    interval_minutes: int = Field(ge=5, le=10080)
    automation_id: str | None = None


@router.post("/extract")
async def extract_page(body: ExtractUrlRequest) -> dict[str, object]:
    data = await extractor.extract_url(
        body.url, use_browser=body.use_browser, engine=body.engine
    )
    return {
        "url": data.url,
        "title": data.title,
        "method": data.method,
        "headings": data.headings,
        "tables": data.tables,
        "emails": data.emails,
        "phones": data.phones,
        "prices": data.prices,
        "injection_warnings": data.injection_warnings,
        "text_preview": data.text_content[:1500],
        "error": data.error,
    }


@router.post("/reports/export")
async def export_report(body: ExportReportRequest) -> dict[str, object]:
    report_id = f"rep-{uuid.uuid4().hex[:10]}"
    comparison = build_comparison_matrix(body.records)
    path = generate_report(
        report_id=report_id,
        title=body.title,
        objective=body.objective,
        summary=body.summary,
        comparison=comparison,
        findings=body.findings,
        sources=body.sources,
        limitations=body.limitations,
        conclusion=body.conclusion,
        fmt=body.format,
    )
    now = datetime.now(timezone.utc).isoformat()
    await db.conn.execute(
        """
        INSERT INTO reports (id, task_id, title, format, file_path, sources_count, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
        """,
        (report_id, body.task_id, body.title, body.format, str(path), len(body.sources), now),
    )
    await db.conn.commit()
    return {
        "report": {
            "id": report_id,
            "title": body.title,
            "format": body.format,
            "file_path": str(path),
            "sources_count": len(body.sources),
            "created_at": now,
        }
    }


@router.get("/reports")
async def list_reports() -> dict[str, object]:
    async with db.conn.execute(
        "SELECT id, task_id, title, format, file_path, sources_count, created_at FROM reports ORDER BY created_at DESC LIMIT 50"
    ) as cur:
        rows = await cur.fetchall()
        return {"items": [dict(r) for r in rows]}


@router.get("/reports/{report_id}/download")
async def download_report(report_id: str) -> FileResponse:
    async with db.conn.execute("SELECT title, file_path FROM reports WHERE id = ?", (report_id,)) as cur:
        row = await cur.fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Report not found")
    return FileResponse(path=row["file_path"], filename=f"{row['title']}_{report_id}.{row['file_path'].split('.')[-1]}")


@router.get("/memory")
async def list_memories() -> dict[str, object]:
    return {"items": await agent_memory.list_memories()}


@router.delete("/memory/{memory_id}")
async def delete_memory(memory_id: str) -> dict[str, object]:
    deleted = await agent_memory.delete_memory(memory_id)
    if not deleted:
        raise HTTPException(status_code=404, detail="Memory not found")
    return {"deleted": True}


@router.delete("/memory")
async def clear_memories() -> dict[str, object]:
    await agent_memory.clear_memories()
    return {"cleared": True}


@router.get("/automations")
async def list_automations() -> dict[str, object]:
    async with db.conn.execute("SELECT * FROM automations ORDER BY created_at DESC") as cur:
        rows = await cur.fetchall()
        return {"items": [dict(r) for r in rows]}


@router.post("/automations")
async def save_automation(body: SaveAutomationRequest) -> dict[str, object]:
    aid = f"auto-{uuid.uuid4().hex[:8]}"
    now = datetime.now(timezone.utc).isoformat()
    await db.conn.execute(
        "INSERT INTO automations (id, name, description, instruction_template, engine, created_at) VALUES (?, ?, ?, ?, ?, ?)",
        (aid, body.name, body.description, body.instruction_template, body.engine, now),
    )
    await db.conn.commit()
    return {
        "automation": {
            "id": aid,
            "name": body.name,
            "description": body.description,
            "instruction_template": body.instruction_template,
            "engine": body.engine,
            "created_at": now,
        }
    }


@router.get("/schedules")
async def list_schedules() -> dict[str, object]:
    async with db.conn.execute("SELECT * FROM schedules ORDER BY created_at DESC") as cur:
        rows = await cur.fetchall()
        return {"items": [dict(r) for r in rows]}


@router.post("/schedules")
async def create_schedule(body: CreateScheduleRequest) -> dict[str, object]:
    sid = f"sched-{uuid.uuid4().hex[:8]}"
    now_dt = datetime.now(timezone.utc)
    now = now_dt.isoformat()
    next_run = (now_dt + timedelta(minutes=body.interval_minutes)).isoformat()
    await db.conn.execute(
        "INSERT INTO schedules (id, automation_id, name, instruction, interval_minutes, enabled, next_run_at, created_at) VALUES (?, ?, ?, ?, ?, 1, ?, ?)",
        (sid, body.automation_id, body.name, body.instruction, body.interval_minutes, next_run, now),
    )
    await db.conn.commit()
    return {
        "schedule": {
            "id": sid,
            "name": body.name,
            "instruction": body.instruction,
            "interval_minutes": body.interval_minutes,
            "enabled": True,
            "next_run_at": next_run,
            "created_at": now,
        }
    }


@router.post("/schedules/{schedule_id}/toggle")
async def toggle_schedule(schedule_id: str) -> dict[str, object]:
    async with db.conn.execute(
        "SELECT enabled FROM schedules WHERE id = ?", (schedule_id,)
    ) as cur:
        row = await cur.fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Schedule not found")
    new_enabled = 0 if row["enabled"] else 1
    await db.conn.execute(
        "UPDATE schedules SET enabled = ? WHERE id = ?", (new_enabled, schedule_id)
    )
    await db.conn.commit()
    return {"enabled": bool(new_enabled)}


@router.post("/schedules/{schedule_id}/run")
async def run_schedule_now(schedule_id: str) -> dict[str, object]:
    async with db.conn.execute(
        "SELECT instruction, interval_minutes FROM schedules WHERE id = ?", (schedule_id,)
    ) as cur:
        row = await cur.fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Schedule not found")
    now_dt = datetime.now(timezone.utc)
    next_run = (now_dt + timedelta(minutes=max(5, int(row["interval_minutes"] or 60)))).isoformat()
    task = await task_manager.start_task(str(row["instruction"]))
    await db.conn.execute(
        "UPDATE schedules SET last_run_at = ?, next_run_at = ? WHERE id = ?",
        (now_dt.isoformat(), next_run, schedule_id),
    )
    await db.conn.commit()
    return {"task": task}


@router.delete("/schedules/{schedule_id}")
async def delete_schedule(schedule_id: str) -> dict[str, object]:
    cur = await db.conn.execute("DELETE FROM schedules WHERE id = ?", (schedule_id,))
    await db.conn.commit()
    if cur.rowcount == 0:
        raise HTTPException(status_code=404, detail="Schedule not found")
    return {"deleted": True}
