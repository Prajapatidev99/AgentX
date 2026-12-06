from __future__ import annotations

import json
import uuid
from datetime import datetime, timezone
from typing import Any

from backend.database.connection import db
from backend.security.sanitizer import is_sensitive_action_text

SENSITIVE_MEMORY_KEYS = ("password", "token", "secret", "cookie", "session", "api_key")


class AgentMemory:
    async def save_memory(
        self, category: str, title: str, content: dict[str, Any], source_task_id: str | None = None
    ) -> dict[str, Any]:
        # Strip any accidental sensitive keys before storing in SQLite
        safe_content = {
            k: v
            for k, v in content.items()
            if not any(sk in k.lower() for sk in SENSITIVE_MEMORY_KEYS)
        }
        if is_sensitive_action_text(title):
            raise ValueError("Refusing to store sensitive credential or payment data in memory.")

        memory_id = f"mem-{uuid.uuid4().hex[:10]}"
        now = datetime.now(timezone.utc).isoformat()
        await db.conn.execute(
            """
            INSERT INTO memories (id, category, title, content_json, source_task_id, created_at)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (memory_id, category, title[:180], json.dumps(safe_content), source_task_id, now),
        )
        await db.conn.commit()
        return {
            "id": memory_id,
            "category": category,
            "title": title[:180],
            "content": safe_content,
            "source_task_id": source_task_id,
            "created_at": now,
        }

    async def list_memories(self, limit: int = 100) -> list[dict[str, Any]]:
        async with db.conn.execute(
            "SELECT * FROM memories ORDER BY created_at DESC LIMIT ?", (limit,)
        ) as cur:
            rows = await cur.fetchall()
            return [
                {
                    "id": r["id"],
                    "category": r["category"],
                    "title": r["title"],
                    "content": json.loads(r["content_json"]),
                    "source_task_id": r["source_task_id"],
                    "created_at": r["created_at"],
                }
                for r in rows
            ]

    async def delete_memory(self, memory_id: str) -> bool:
        cur = await db.conn.execute("DELETE FROM memories WHERE id = ?", (memory_id,))
        await db.conn.commit()
        return cur.rowcount > 0

    async def clear_memories(self) -> None:
        await db.conn.execute("DELETE FROM memories")
        await db.conn.commit()


agent_memory = AgentMemory()
