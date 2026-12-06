-- AgentX SQLite Schema (designed for clean migration to PostgreSQL)

CREATE TABLE IF NOT EXISTS tasks (
    id TEXT PRIMARY KEY,
    instruction TEXT NOT NULL,
    status TEXT NOT NULL,
    engine TEXT NOT NULL DEFAULT 'chromium',
    plan_json TEXT,
    visited_urls_json TEXT DEFAULT '[]',
    extracted_data_json TEXT DEFAULT '[]',
    result_json TEXT,
    error_message TEXT,
    requires_user_action INTEGER NOT NULL DEFAULT 0,
    user_action_reason TEXT,
    created_at TEXT NOT NULL,
    started_at TEXT,
    completed_at TEXT
);

CREATE TABLE IF NOT EXISTS task_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    task_id TEXT NOT NULL,
    level TEXT NOT NULL DEFAULT 'info',
    step_name TEXT NOT NULL,
    message TEXT NOT NULL,
    created_at TEXT NOT NULL,
    FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS memories (
    id TEXT PRIMARY KEY,
    category TEXT NOT NULL,
    title TEXT NOT NULL,
    content_json TEXT NOT NULL,
    source_task_id TEXT,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS automations (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    description TEXT NOT NULL,
    instruction_template TEXT NOT NULL,
    engine TEXT NOT NULL DEFAULT 'chromium',
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS schedules (
    id TEXT PRIMARY KEY,
    automation_id TEXT,
    name TEXT NOT NULL,
    instruction TEXT NOT NULL,
    interval_minutes INTEGER NOT NULL,
    enabled INTEGER NOT NULL DEFAULT 1,
    last_run_at TEXT,
    next_run_at TEXT,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS reports (
    id TEXT PRIMARY KEY,
    task_id TEXT,
    title TEXT NOT NULL,
    format TEXT NOT NULL,
    file_path TEXT NOT NULL,
    sources_count INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
);
