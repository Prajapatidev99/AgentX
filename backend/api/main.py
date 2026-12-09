from __future__ import annotations

from contextlib import asynccontextmanager
from typing import AsyncIterator

from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware

from backend.api.routes import ai, browsers, health, research, tasks
from backend.browsers.manager import browser_manager
from backend.config import get_settings
from backend.database.connection import db
from backend.tasks.scheduler import schedule_runner
from backend.tasks.task_manager import task_manager


@asynccontextmanager
async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
    await db.connect()
    await db.fail_interrupted_tasks()
    schedule_runner.start()
    try:
        yield
    finally:
        await schedule_runner.stop()
        await browser_manager.close_all()
        await db.close()


app = FastAPI(
    title="AgentX Backend API",
    version="0.1.0",
    lifespan=lifespan,
)

# Restrict CORS strictly to local Electron / Vite development origins
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://127.0.0.1:5188",
        "http://localhost:5188",
        "null",
    ],
    allow_origin_regex=r"^https?://(127\.0\.0\.1|localhost)(:\d+)?$",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(health.router)
app.include_router(tasks.router)
app.include_router(ai.router)
app.include_router(browsers.router)
app.include_router(research.router)


@app.websocket("/ws/events")
async def websocket_events(websocket: WebSocket) -> None:
    expected_token = get_settings().api_token
    if expected_token:
        provided = websocket.query_params.get("token")
        if provided != expected_token:
            await websocket.close(code=1008)
            return

    await websocket.accept()
    task_manager.register_ws(websocket)
    try:
        while True:
            await websocket.receive_text()
    except WebSocketDisconnect:
        task_manager.unregister_ws(websocket)
    except Exception:
        task_manager.unregister_ws(websocket)
