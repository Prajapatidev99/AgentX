# AgentX Architecture & System Specification

## 1. Layered Architecture

AgentX separates presentation, desktop OS integration, browser automation, and AI reasoning into four distinct layers:

1. **Electron Desktop Shell (`desktop/electron`)**
   - Manages application lifecycle, native Chromium `WebContentsView` tabs, file dialogs, and sanitized local settings (`userData/agentx-preferences.json`, including profile name, selected avatar, theme, and model migrations).
   - Enforces `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, Content Security Policy headers, and strict IPC channel validation via `preload.ts`.
   - `BackendSidecarManager` (`desktop/electron/backend/sidecar.ts`) dynamically allocates a free `127.0.0.1:<port>` loopback socket, generates a per-session `Bearer` token, launches the local FastAPI sidecar (resolving `backend/` from either the workspace or `process.resourcesPath` when packaged), and cleans up the process tree on exit.

2. **React + TypeScript + Tailwind UI (`desktop/src`)**
   - Responsive workspace layout featuring a collapsible Sidebar with slide-in logo morph (`244px` <-> `68px`), Chrome-style tab strip & omnibox, full-width Dashboard & AI Web Search output views (`FormattedResearchResult` + `SearchProgressAnimation`), Settings avatar & model controls, and a slide-animated Right AI Side Panel (hidden by default until opened by the user).
   - Built with Tailwind CSS v4, shadcn structure (`desktop/components.json`, `desktop/src/lib/utils.ts`, `desktop/src/components/ui/xevrion-avatar-stack.tsx`), `motion/react` animations, and route/panel code splitting (`React.lazy` + Rollup `manualChunks`).
   - Communicates strictly through `window.agentx` IPC bridges and authenticated local HTTP/WebSocket calls (`/ws/events?token=...`) to FastAPI—never holding raw AI provider keys in renderer memory or `localStorage`.

3. **Python FastAPI + Asyncio Backend (`backend/`)**
   - **API Layer**: Authenticated REST routes (`tasks`, `ai`, `browsers`, `research`, reports, memory, automations, schedules) and real-time WebSocket broadcasting (`/ws/events` emitting `task_status`, `task_log`, `task_plan`, `task_visit`, `task_completed`, `task_failed`).
   - **AI Layer**: `AIProvider` interface with `OpenAICompatibleProvider` (`backend/ai/nvidia_nim.py`), defaulting to NVIDIA NIM Nemotron models (`nvidia/nemotron-3.5-lightning-30b-a3b` and `nvidia/nemotron-3.5-super-vl-120b-a12b`), automatic fallback when an outdated/rejected model name is passed, retries, timeouts, and JSON/plain-text synthesis recovery.
   - **Agent Core**: `AgentPlanner` (query planning, iterative `refine_search_queries` self-correction, finding synthesis, screenshot vision extraction, and grounded `POST /api/v1/tasks/{task_id}/followup` Q&A), `TaskManager`, `VerificationManager`, `AgentMemory`, `ErrorRecoveryManager`, and `ScheduleRunner` (`backend/tasks/scheduler.py` running due recurring schedules in FastAPI lifespan).
   - **Browser Manager**: Adapter-based Playwright orchestration (`Chromium`, `Firefox`, `WebKit`) with configurable concurrency limits, isolated contexts, strict action schema validation (`backend/browsers/base.py`), and crash recovery.
   - **Extraction, Comparison & Reports**: Fast `HTTPX + BeautifulSoup` extraction paired with automatic Playwright DOM rendering fallback (`_needs_browser_upgrade`) and autonomous Vision AI screenshot extraction (`_supplement_with_vision`) when DOM cards lack prices/tables, SQLite persistence (`backend/database/schema.sql`), and exports to **PDF, Excel (.xlsx), CSV, JSON, and Markdown**.

## 2. Communication Flow (Electron ↔ React ↔ Python ↔ Playwright ↔ NVIDIA NIM)

```text
[React UI (Renderer)]
   │  window.agentx IPC (native dialogs, theme/avatar prefs, Chromium tab controls)
   ▼
[Electron Preload + Main Process]
   │  allocates free 127.0.0.1:<port>, spawns FastAPI sidecar with ephemeral Bearer token
   ▼
[Python FastAPI Backend + ScheduleRunner] ◄── /ws/events (live logs, visits, completion) ──► [React UI]
   ├──► [AIProvider (NVIDIA NIM / Nemotron)] : HTTPS JSON (plans, grounded summaries, follow-up Q&A)
   └──► [BrowserManager (Playwright)]         : isolated Chromium / Firefox / WebKit contexts
```

## 3. Security & Technical Guardrails

- **Anti-Bot / CAPTCHA / Auth Gates**: Websites protected by Cloudflare Turnstile, CAPTCHAs, or human-verification gates (`AUTH_OR_BOT_SIGNALS`) must never be bypassed. `_needs_browser_upgrade` leaves gated pages untouched and pauses tasks in `Waiting for User` so the user can open the page directly in Browser and resume.
- **Prompt Injection Defense**: Extracted HTML/DOM text is sanitized (`backend/security/sanitizer.py`) and strictly treated as untrusted data (`sources_data`) when passed to AI models; no AI-generated shell/Python/JS code is executed.
- **Rate Limits & Model Availability**: Provider endpoints enforce RPM/TPM quotas and models can rotate; backend configuration validates `/v1/models` and falls back to the configured active `.env` model if needed.
- **Packaging Hygiene**: [electron-builder.json](file:///d:/AgentX/desktop/electron-builder.json) excludes `.env`, `backend/data/**`, `tests/**`, and `__pycache__/**` from packaged resources (`desktop/release/`) so secrets and local databases are never bundled.

## 4. Verification & Packaging Capabilities

- Backend unit & API suite (`pytest`): action validation, extraction/comparison matrix, JS-upgrade + CAPTCHA heuristics, report exporters, follow-up Q&A endpoint, and background `ScheduleRunner` execution.
- Desktop bundle & packaging: `npm run typecheck`, `npm run build` (code-split Vite + Electron TypeScript), `npm run pack`, and `npm run dist:win` using custom AgentX icons (`desktop/build/icon.ico` & `desktop/build/icon.png`).
