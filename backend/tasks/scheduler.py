from __future__ import annotations

import asyncio
from datetime import datetime, timedelta, timezone

from backend.database.connection import db
from backend.tasks.task_manager import task_manager


class ScheduleRunner:
    """Executes enabled recurring schedules when their next_run_at timestamp is due."""

    def __init__(self, poll_seconds: float = 30.0) -> None:
        self.poll_seconds = poll_seconds
        self._task: asyncio.Task[None] | None = None

    def start(self) -> None:
        if self._task is None or self._task.done():
            self._task = asyncio.create_task(self._loop())

    async def stop(self) -> None:
        if self._task is not None and not self._task.done():
            self._task.cancel()
            try:
                await self._task
            except asyncio.CancelledError:
                pass
        self._task = None

    async def _loop(self) -> None:
        while True:
            try:
                await self.run_due_schedules()
            except asyncio.CancelledError:
                raise
            except Exception:
                # Never crash background loop on transient DB/provider hiccups
                pass
            await asyncio.sleep(self.poll_seconds)

    async def run_due_schedules(self, now: datetime | None = None) -> list[str]:
        current = now or datetime.now(timezone.utc)
        triggered_task_ids: list[str] = []

        async with db.conn.execute(
            "SELECT id, instruction, interval_minutes, next_run_at, last_run_at, created_at FROM schedules WHERE enabled = 1"
        ) as cur:
            rows = await cur.fetchall()

        for row in rows:
            next_raw = row["next_run_at"]
            interval = max(5, int(row["interval_minutes"] or 60))
            if next_raw:
                try:
                    due_at = datetime.fromisoformat(str(next_raw))
                    if due_at.tzinfo is None:
                        due_at = due_at.replace(tzinfo=timezone.utc)
                except ValueError:
                    due_at = current
            else:
                try:
                    base = datetime.fromisoformat(str(row["last_run_at"] or row["created_at"]))
                    if base.tzinfo is None:
                        base = base.replace(tzinfo=timezone.utc)
                except ValueError:
                    base = current
                due_at = base + timedelta(minutes=interval)

            if current >= due_at:
                task = await task_manager.start_task(str(row["instruction"]))
                triggered_task_ids.append(str(task["id"]))
                next_run = (current + timedelta(minutes=interval)).isoformat()
                await db.conn.execute(
                    "UPDATE schedules SET last_run_at = ?, next_run_at = ? WHERE id = ?",
                    (current.isoformat(), next_run, row["id"]),
                )

        if triggered_task_ids:
            await db.conn.commit()
        return triggered_task_ids


schedule_runner = ScheduleRunner()
