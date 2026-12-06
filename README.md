# AgentX – Autonomous Multi-Browser AI Agent

AgentX is a modular AI-powered desktop browser combining an Electron + React + TypeScript workspace with a Python FastAPI + Asyncio + Playwright + SQLite autonomous backend.

## Implemented Architecture & Phases

- **Phase 1 – Desktop Foundation**: Electron security shell (`contextIsolation`, `sandbox`, `nodeIntegration: false`), Baroworks monochrome dark/light themes, collapsible sidebar, dashboard, activity monitor, and settings.
- **Phase 2 – Browser Workspace**: Chrome-style multi-tab strip, unified omnibox (search + URL), navigation controls (`Back`, `Forward`, `Reload/Stop`, `Home`), bookmarks bar, browser history, page zoom, fullscreen, sandboxed Chromium `WebContentsView`, and Active Tab DOM Copilot.
- **Phase 3 – Python FastAPI Backend & Sidecar**: Local FastAPI server (`127.0.0.1:8000`) auto-launched by Electron Main with an ephemeral session `Bearer` token, `/health` diagnostics, and async SQLite persistence (`backend/database/schema.sql`, structured for PostgreSQL migration).
- **Phase 4 – AI Provider Abstraction & NVIDIA NIM**: Provider interface (`backend/ai/provider.py`) with NVIDIA NIM / OpenAI-compatible adapter (`backend/ai/nvidia_nim.py`), dynamic `/v1/models` verification, configurable model names (e.g., `qwen/qwen2.5-72b-instruct`), and rate-limit/timeout/JSON error handling.
- **Phase 5 & 7 – Playwright Browser Automation & Multi-Browser**: Controlled action schema validation (`backend/browsers/base.py`), `BrowserManager` concurrency limiting and crash recovery (`backend/browsers/manager.py`), and modular `Chromium`, `Firefox`, and `WebKit` adapters.
- **Phase 6 – AI Agent Core**: Structured JSON `AgentPlanner`, `TaskManager`, `VerificationManager`, `ErrorRecoveryManager`, and prompt-injection boundary (`backend/security/sanitizer.py`).
- **Phase 8 – Extraction, Comparison & Reports**: Lightweight `HTTPX + BeautifulSoup` extraction with Playwright fallback, missing-field (`"Not available"`) and price-conflict detection, and exports to **PDF, Excel (.xlsx), CSV, JSON, and Markdown**.
- **Phase 9 & 10 – Security, Memory, Templates & Scheduler**: Credential stripping in SQLite `AgentMemory`, sensitive-action confirmation gates, reusable workflow templates, and scheduled task definitions.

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

Optional (for NVIDIA NIM AI planning & synthesis):
Copy `backend/.env.example` to `backend/.env` and set `NVIDIA_API_KEY=...`. Never commit `.env` or put API keys in `desktop/`.

Run backend unit tests:
```bash
cd d:\AgentX
.\backend\.venv\Scripts\python.exe -m pytest backend/tests
```

### 2. Desktop Application (`desktop/`)

```bash
cd desktop
npm install
npm run dev
```

*(Electron automatically launches and connects to the local FastAPI backend when `backend/.venv` is present.)*

### Build & Typecheck

```bash
cd desktop
npm run build
```
