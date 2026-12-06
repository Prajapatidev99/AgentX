# AgentX – Autonomous Multi-Browser AI Agent

AgentX is a modular AI-powered desktop workspace that combines a modern multi-engine browser environment with an autonomous task-planning and research backend. Users describe research or automation goals in natural language, and AgentX plans structured actions, runs isolated browser sessions via Playwright, extracts and verifies data, compares sources, and exports structured reports.

> **Current Stage:** Phase 1 – Desktop Foundation (Electron + React + TypeScript UI, navigation, theme system, preview dashboard, live activity panel, and settings persistence).

## Architecture Overview

- **Desktop Shell (`desktop/electron`)**: Electron main process with `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, validated IPC handlers, and local UI preference persistence (excluding API keys, which belong in backend environment configuration in Phase 3+).
- **Renderer UI (`desktop/src`)**: React 19 + TypeScript + Vite three-pane desktop workspace (collapsible left sidebar, dynamic central workspace, right AI activity panel) with dark/light themes.
- **Shared Contracts (`shared/types`)**: Shared TypeScript domain interfaces for tasks, browser engines, AI providers, activity updates, and settings.
- **Backend (`backend/`, Phase 3+)**: Python 3.12 + FastAPI + Asyncio + Playwright (Chromium primary, Firefox/WebKit adapters) + SQLite + NVIDIA NIM provider abstraction.

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the complete architecture, communication flows, technical limitations, and phased roadmap.

## Development Environment Requirements

- **OS**: Windows 10/11 (or macOS / Linux)
- **Node.js**: v20+ LTS (verified on v26.14.0) and npm 10+
- **Python**: 3.11+ (verified on 3.12.10) — required starting Phase 3
- **Git**: 2.40+

## Getting Started (Phase 1)

```bash
cd desktop
npm install
```

### Run Vite + Electron in Development

```bash
npm run dev
```

### Typecheck and Production Build

```bash
npm run typecheck
npm run build
```

### Run Built Electron App Locally

```bash
npm run start:electron
```

## Project Structure

```text
AGENTX/
├── desktop/
│   ├── electron/        # Main process, preload bridge, typed IPC handlers
│   ├── src/             # React UI components, hooks, services, styles, types
│   ├── package.json
│   └── vite.config.ts
├── backend/             # Python FastAPI + Playwright + AI (added in Phase 3+)
├── shared/
│   └── types/           # Cross-layer TypeScript contracts
├── docs/                # Architecture & phase checklists
├── .gitignore
└── README.md
```
