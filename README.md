# AgentX – AI Web Browser & Workspace

AgentX combines an Electron + React + TypeScript + Tailwind CSS desktop browser with a local Python FastAPI + Asyncio + Playwright + SQLite backend.

## Architecture & Key Capabilities

- **Desktop Browser Shell**: Electron security shell (`contextIsolation`, `sandbox`, `nodeIntegration: false`), dark/light token themes, collapsible sidebar with interactive slide logo, Tailwind CSS v4 + shadcn/motion `AvatarStack`, Chrome-style multi-tab strip, unified omnibox, navigation controls, bookmarks, browser history, local page cache, and Active Tab DOM/Vision inspection.
- **Dynamic Backend Sidecar & WebSocket Streaming**: Electron's `BackendSidecarManager` launches a local FastAPI sidecar on a dynamic free `127.0.0.1:<port>` with an ephemeral `Bearer` token, `/health` diagnostics, async SQLite persistence (`backend/database/schema.sql`), and live `/ws/events` WebSocket streaming for search progress, site visits, and answers.
- **AI Search, Planning & Model Fallback**: OpenAI-compatible AI provider adapter (`backend/ai/nvidia_nim.py`) supporting NVIDIA NIM defaults (`nvidia/nemotron-3.5-lightning-30b-a3b` & `nvidia/nemotron-3.5-super-vl-120b-a12b`) with automatic fallback to the configured backend model, rate-limit/timeout retries, and strict prompt-injection boundary checks (`backend/security/sanitizer.py`).
- **JS-Aware Extraction, Full-Display Results & Follow-Up Q&A**: `HTTPX + BeautifulSoup` extraction upgrades automatically to Playwright browser rendering (`Chromium`, `Firefox`, `WebKit`) for JS-heavy pages while respecting human-verification gates. Results render full-width with product cards, thumbnails, direct site links, comparison tables, live result filtering, conversational follow-up Q&A (`POST /api/v1/tasks/{task_id}/followup`), and exports to **PDF, Excel (.xlsx), CSV, JSON, and Markdown**.
- **Saved Pages, Automations & Schedules**: SQLite credential-stripped saved summaries, reusable workflow templates, and schedule definitions.

## Development Environment Requirements

- **OS**: Windows 10/11 (or macOS / Linux)
- **Node.js**: v20+ LTS and npm 10+
- **Python**: 3.11+ (verified on 3.12.10)
- **Git**: 2.40+

## Setup & Running

### 1. Backend Setup (`backend/`)

```bash
cd backend
python -m venv .venv
.\.venv\Scripts\pip install -r requirements.txt
.\.venv\Scripts\playwright install chromium
```

Configure AI credentials safely in `backend/.env` (copy from `backend/.env.example`, set `NVIDIA_API_KEY=...`; never commit `.env` or place API keys in `desktop/`).

Run backend tests:
```bash
cd d:\AgentX
.\backend\.venv\Scripts\python.exe -m pytest backend/tests -v
```

### 2. Desktop Application (`desktop/`)

```bash
cd desktop
npm install
npm run dev
```

*(Electron automatically spawns the local FastAPI backend on an available localhost port when `backend/.venv` is present.)*

### 3. Typecheck, Build & Desktop Packaging

```bash
cd desktop
npm run build        # Typecheck + Vite bundle + Electron compilation
npm run pack         # Unpacked desktop bundle in desktop/release/
npm run dist:win     # Windows NSIS installer in desktop/release/
```
