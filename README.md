# AgentX — AI Web Browser & Workspace

AgentX is a modern AI-powered desktop browser combining an **Electron + React + TypeScript + Tailwind CSS v4** frontend with a local **Python FastAPI + Asyncio + Playwright + SQLite** backend.

Search the live web, browse websites inside embedded Chromium tabs, compare products and schedules side by side, ask follow-up questions over extracted data, and export clean reports locally.

---

## Key Features

### Desktop Browser & Workspace (`desktop/`)
- **Hardened Electron Shell**: Enforces `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, Content Security Policy headers, and a whitelisted `window.agentx` IPC preload bridge.
- **Built-in Chromium Browser**: Chrome-style multi-tab strip, smart Omnibox (URL navigation + search suggestions), navigation controls (`Back`, `Forward`, `Reload`, `Home`), bookmarks bar, browsing history, most-searched chips, local page cache, page zoom, and Active Tab DOM & Vision screenshot inspection.
- **Collapsible Sidebar with Slide Logo**: Smoothly collapses between a full workspace rail (`244px`) and a compact icon rail (`68px`) featuring a morphing interactive AgentX slide logo, plus your selected profile avatar and name.
- **Customizable Profile & Avatars**: Pick from built-in portrait avatars or initials and customize theme (`Dark` / `Light`), browser engine (`Chromium` / `Firefox` / `WebKit`), and AI models inside **Settings**.
- **Default-Off Animated AI Side Panel**: Keeps the workspace clean and full-width by default, sliding open smoothly on click (`AI Panel`) with ambient status animations.
- **Full-Width Results & Search Animations**: Both **Dashboard** and **AI Web Search** display a `motion/react` radar & stage progress indicator while searching, followed by full-width formatted results:
  - Executive answer summary
  - Product & website cards with thumbnails, prices, and 1-click **Visit Website** buttons opening in Browser tabs
  - Live result filtering & conversational AI **Follow-Up Q&A** (`POST /api/v1/tasks/{task_id}/followup`)
  - Side-by-side comparison tables, key takeaways, **Delete Search** management, gated-site **Resume Search** prompts, and **PDF / Excel (.xlsx) / CSV / Markdown / JSON** exports
- **Code-Split Bundle & Custom App Icons**: Route/panel lazy loading (`React.lazy` + Vite `manualChunks`) and multi-resolution custom AgentX icons (`desktop/build/icon.ico` & `icon.png`).

### Local FastAPI Backend & Automation Engine (`backend/`)
- **Ephemeral Loopback Sidecar & WebSocket Streaming**: Electron's `BackendSidecarManager` automatically binds a free `127.0.0.1:<port>` with a per-launch `Bearer` token and streams live `task_status`, `task_log`, `task_plan`, `task_visit`, `task_completed`, and `task_failed` events over `/ws/events`.
- **AI Planning, Synthesis & Model Fallback**: OpenAI-compatible `AIProvider` (`backend/ai/nvidia_nim.py`) supporting NVIDIA NIM defaults (`nvidia/nemotron-3.5-lightning-30b-a3b` and vision `nvidia/nemotron-3.5-super-vl-120b-a12b`) with automatic fallback to your configured `.env` model if a stale/unavailable model is requested.
- **JS-Aware Extraction & Resilient Fallbacks**: Fast `HTTPX + BeautifulSoup` extraction automatically upgrades to Playwright browser rendering (`_needs_browser_upgrade`) on JS-heavy shopping sites while respecting human-verification / CAPTCHA gates (`Waiting for User`). If all fetched sites restrict automated scraping (e.g., HTTP/2 CDN or anti-bot errors), AgentX falls back cleanly to search-engine snippets and clickable website cards instead of failing with raw Playwright stack logs.
- **Background Scheduler & Saved Pages**: `ScheduleRunner` executes enabled recurring schedules in FastAPI lifespan (`Run`, `Pause/Resume`, and `Delete` controls), alongside SQLite memory storage (`backend/database/schema.sql`) with sensitive-key stripping and prompt-injection defense (`backend/security/sanitizer.py`).

---

## Project Structure

```text
AgentX/
├── backend/
│   ├── agent/          # AgentPlanner, ErrorRecoveryManager, AgentMemory, VerificationManager
│   ├── ai/             # AIProvider interface & NVIDIA NIM / OpenAI-compatible client
│   ├── api/            # FastAPI app, WebSocket /ws/events, REST routes (tasks, ai, browsers, research)
│   ├── browsers/       # Modular Chromium, Firefox, & WebKit Playwright adapters
│   ├── database/       # Async SQLite connection & schema (PostgreSQL-ready layout)
│   ├── extraction/     # HTTPX + BeautifulSoup & Playwright DOM product/table extractors
│   ├── reports/        # PDF, XLSX, CSV, JSON, and Markdown exporters
│   ├── search/         # Web search discovery & URL deduplication
│   ├── security/       # Local Bearer token auth & untrusted content sanitization
│   ├── tasks/          # TaskManager orchestration & ScheduleRunner background loop
│   └── tests/          # Pytest backend unit & API test suite
├── desktop/
│   ├── build/          # Custom AgentX PNG & ICO application icons
│   ├── electron/       # Main process, preload bridge, tab manager, IPC handlers, backend sidecar
│   ├── scripts/        # Electron launch helper
│   ├── src/            # React + TypeScript + Tailwind v4 UI, shadcn components/ui, motion animations
│   ├── components.json # shadcn/ui configuration
│   └── electron-builder.json
├── docs/
│   └── ARCHITECTURE.md # Detailed layered architecture & security specifications
└── shared/
    └── types/          # Shared TypeScript interfaces between Electron and React
```

---

## Requirements

- **OS**: Windows 10/11 (primary packaging target), macOS, or Linux
- **Node.js**: v20+ LTS and npm 10+
- **Python**: 3.11+ (verified on 3.12.10)
- **Git**: 2.40+

---

## Quick Start

### 1. Backend Setup (`backend/`)

```bash
cd backend
python -m venv .venv
.\.venv\Scripts\pip install -r requirements.txt
.\.venv\Scripts\playwright install chromium
```

Configure AI credentials in `backend/.env` (copy from `backend/.env.example` and set `NVIDIA_API_KEY=...`). Never commit `.env` or store API keys inside `desktop/`.

Run the backend test suite:

```bash
.\backend\.venv\Scripts\python.exe -m pytest backend/tests -v
```

### 2. Run Desktop App (`desktop/`)

```bash
cd desktop
npm install
npm run dev
```

Electron automatically starts and authenticates the local Python FastAPI sidecar on an available localhost port when `backend/.venv` exists.

### 3. Typecheck, Build & Packaging

```bash
cd desktop
npm run typecheck    # TypeScript checks for React & Electron
npm run build        # Code-split Vite production bundle + Electron tsc build
npm run pack         # Unpacked app bundle in desktop/release/win-unpacked/
npm run dist:win     # Windows NSIS installer in desktop/release/
```

Packaging excludes `backend/.env`, `backend/data/**`, `tests/**`, and `__pycache__/**` automatically via `desktop/electron-builder.json`.

---

## Architecture & Security Docs

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for communication diagrams, security boundaries, and technical limitations.
