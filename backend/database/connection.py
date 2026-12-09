from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Any

import aiosqlite

from backend.config import get_settings

SCHEMA_PATH = (
    Path(getattr(sys, "_MEIPASS", Path(__file__).resolve().parent))
    / "backend"
    / "database"
    / "schema.sql"
    if getattr(sys, "frozen", False)
    else Path(__file__).resolve().parent / "schema.sql"
)


class Database:
    """Async SQLite repository wrapper structured for future PostgreSQL migration."""

    def __init__(self, db_path: Path | None = None) -> None:
        settings = get_settings()
        self.db_path = db_path or settings.db_path
        self._conn: aiosqlite.Connection | None = None

    async def connect(self) -> None:
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self._conn = await aiosqlite.connect(self.db_path)
        self._conn.row_factory = aiosqlite.Row
        await self._conn.execute("PRAGMA foreign_keys = ON;")
        schema_sql = SCHEMA_PATH.read_text(encoding="utf-8")
        await self._conn.executescript(schema_sql)
        await self._conn.commit()

    async def fail_interrupted_tasks(self) -> int:
        """Mark leftover in-progress tasks as interrupted after a process restart."""
        cur = await self.conn.execute(
            """
            UPDATE tasks
            SET status = 'Failed',
                error_message = COALESCE(error_message, 'Interrupted when AgentX backend restarted.')
            WHERE status IN ('Pending', 'Planning', 'Running')
            """
        )
        await self.conn.commit()
        return cur.rowcount

    async def close(self) -> None:
        if self._conn is not None:
            await self._conn.close()
            self._conn = None

    @property
    def conn(self) -> aiosqlite.Connection:
        if self._conn is None:
            raise RuntimeError("Database connection is not initialized.")
        return self._conn

    async def create_task(self, task: dict[str, Any]) -> None:
        await self.conn.execute(
            """
            INSERT INTO tasks (
                id, instruction, status, engine, plan_json, visited_urls_json,
                extracted_data_json, result_json, error_message,
                requires_user_action, user_action_reason, created_at, started_at, completed_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                task["id"],
                task["instruction"],
                task["status"],
                task.get("engine", "chromium"),
                json.dumps(task.get("plan")) if task.get("plan") is not None else None,
                json.dumps(task.get("visited_urls", [])),
                json.dumps(task.get("extracted_data", [])),
                json.dumps(task.get("result")) if task.get("result") is not None else None,
                task.get("error_message"),
                1 if task.get("requires_user_action") else 0,
                task.get("user_action_reason"),
                task["created_at"],
                task.get("started_at"),
                task.get("completed_at"),
            ),
        )
        await self.conn.commit()

    async def update_task(self, task_id: str, fields: dict[str, Any]) -> None:
        if not fields:
            return
        serialized: dict[str, Any] = {}
        for key, value in fields.items():
            if key in {"plan", "visited_urls", "extracted_data", "result"}:
                col = f"{key}_json"
                serialized[col] = json.dumps(value) if value is not None else None
            elif key == "requires_user_action":
                serialized[key] = 1 if value else 0
            else:
                serialized[key] = value

        assignments = ", ".join(f"{col} = ?" for col in serialized.keys())
        values = [*serialized.values(), task_id]
        await self.conn.execute(f"UPDATE tasks SET {assignments} WHERE id = ?", values)
        await self.conn.commit()

    async def get_task(self, task_id: str) -> dict[str, Any] | None:
        async with self.conn.execute("SELECT * FROM tasks WHERE id = ?", (task_id,)) as cur:
            row = await cur.fetchone()
            return self._deserialize_task(row) if row else None

    async def list_tasks(self, limit: int = 50, offset: int = 0) -> list[dict[str, Any]]:
        async with self.conn.execute(
            "SELECT * FROM tasks ORDER BY created_at DESC LIMIT ? OFFSET ?",
            (limit, offset),
        ) as cur:
            rows = await cur.fetchall()
            return [self._deserialize_task(r) for r in rows]

    async def delete_task(self, task_id: str) -> bool:
        cur = await self.conn.execute("DELETE FROM tasks WHERE id = ?", (task_id,))
        await self.conn.commit()
        return cur.rowcount > 0

    async def append_task_log(
        self, task_id: str, step_name: str, message: str, level: str, created_at: str
    ) -> None:
        await self.conn.execute(
            """
            INSERT INTO task_logs (task_id, level, step_name, message, created_at)
            VALUES (?, ?, ?, ?, ?)
            """,
            (task_id, level, step_name, message, created_at),
        )
        await self.conn.commit()

    async def get_task_logs(self, task_id: str, limit: int = 200) -> list[dict[str, Any]]:
        async with self.conn.execute(
            "SELECT id, task_id, level, step_name, message, created_at FROM task_logs WHERE task_id = ? ORDER BY id ASC LIMIT ?",
            (task_id, limit),
        ) as cur:
            rows = await cur.fetchall()
            return [dict(r) for r in rows]

    @staticmethod
    def _deserialize_task(row: aiosqlite.Row) -> dict[str, Any]:
        raw = dict(row)
        return {
            "id": raw["id"],
            "instruction": raw["instruction"],
            "status": raw["status"],
            "engine": raw["engine"],
            "plan": json.loads(raw["plan_json"]) if raw.get("plan_json") else None,
            "visited_urls": json.loads(raw.get("visited_urls_json") or "[]"),
            "extracted_data": json.loads(raw.get("extracted_data_json") or "[]"),
            "result": json.loads(raw["result_json"]) if raw.get("result_json") else None,
            "error_message": raw.get("error_message"),
            "requires_user_action": bool(raw.get("requires_user_action")),
            "user_action_reason": raw.get("user_action_reason"),
            "created_at": raw["created_at"],
            "started_at": raw.get("started_at"),
            "completed_at": raw.get("completed_at"),
        }


db = Database()
