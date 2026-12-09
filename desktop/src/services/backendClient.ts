import { isElectronRuntime } from '@/services/desktopBridge';

export interface BackendConnection {
  baseUrl: string;
  token: string;
  managedByElectron: boolean;
  running: boolean;
  error: string | null;
}

interface ElectronBackendWindow extends Window {
  agentx?: {
    getBackendConnection: () => Promise<BackendConnection>;
  };
}

let cachedConn: BackendConnection | null = null;

export async function getBackendConnection(forceRefresh = false): Promise<BackendConnection> {
  if (cachedConn && !forceRefresh) return cachedConn;
  const bridge = (window as ElectronBackendWindow).agentx;
  if (bridge && isElectronRuntime()) {
    cachedConn = await bridge.getBackendConnection();
    return cachedConn;
  }
  return {
    baseUrl: 'http://127.0.0.1:8000',
    token: '',
    managedByElectron: false,
    running: false,
    error: null,
  };
}

export class BackendOfflineError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'BackendOfflineError';
  }
}

async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const conn = await getBackendConnection(true);
  if (!conn.running && isElectronRuntime()) {
    throw new BackendOfflineError(conn.error || 'FastAPI backend is still starting or offline.');
  }
  const headers = new Headers(init.headers || {});
  if (!headers.has('Content-Type') && init.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (conn.token) {
    headers.set('Authorization', `Bearer ${conn.token}`);
  }

  let response: Response;
  try {
    response = await fetch(`${conn.baseUrl}${path}`, {
      ...init,
      headers,
    });
  } catch (err) {
    throw new BackendOfflineError(
      err instanceof Error ? err.message : 'Unable to reach FastAPI backend.'
    );
  }

  if (!response.ok) {
    let detail = `HTTP ${response.status}`;
    try {
      const errBody = await response.json();
      if (typeof errBody.detail === 'string') detail = errBody.detail;
      else if (errBody.detail?.message) detail = errBody.detail.message;
    } catch {
      // ignore json parse failure
    }
    throw new Error(detail);
  }
  return (await response.json()) as T;
}

export interface BackendHealth {
  status: string;
  service: string;
  ai_provider: string;
  ai_model: string;
  nvidia_key_configured: boolean;
  masked_nvidia_key: string;
  max_concurrent_browsers: number;
  active_playwright_sessions: number;
}

export interface AIStatusPayload {
  provider: string;
  configured: boolean;
  reachable: boolean;
  active_model: string;
  model_available: boolean | null;
  available_qwen_models: string[];
  masked_key: string;
  error: string | null;
}

export interface ProviderKeySummary {
  configured: boolean;
  masked_key: string;
}

export interface BackendTask {
  id: string;
  instruction: string;
  status: string;
  engine: string;
  plan?: {
    objective: string;
    search_queries: string[];
    target_urls: string[];
    extraction_fields: string[];
    steps: Array<{ step: string; kind: string; detail?: string }>;
    used_ai: boolean;
    planner_note?: string | null;
  } | null;
  visited_urls: string[];
  extracted_data: Array<Record<string, unknown>>;
  result?: {
    objective: string;
    used_ai: boolean;
    summary: string;
    products?: Array<{
      name: string;
      price: string;
      url: string;
      source?: string;
      image?: string | null;
      details?: string | null;
    }>;
    comparison?: {
      columns: string[];
      rows: Array<Record<string, unknown>>;
      conflicts: string[];
      missing_fields_count: number;
    };
    key_findings: string[];
    sources: string[];
    failed_sources?: Array<{ url: string; error: string }>;
    limitations: string[];
    conclusion: string;
  } | null;
  error_message?: string | null;
  requires_user_action: boolean;
  user_action_reason?: string | null;
  created_at: string;
  completed_at?: string | null;
}

export interface BackendTaskLog {
  id: number;
  task_id: string;
  level: string;
  step_name: string;
  message: string;
  created_at: string;
}

export interface PlaywrightSessionItem {
  session_id: string;
  engine: 'chromium' | 'firefox' | 'webkit';
  status: string;
  current_url: string;
  tabs_count: number;
  last_error?: string | null;
}

export interface MemoryItem {
  id: string;
  category: string;
  title: string;
  content: Record<string, unknown>;
  source_task_id?: string | null;
  created_at: string;
}

export interface ReportRecord {
  id: string;
  task_id?: string | null;
  title: string;
  format: string;
  file_path: string;
  sources_count: number;
  created_at: string;
}

export interface AutomationTemplate {
  id: string;
  name: string;
  description: string;
  instruction_template: string;
  engine: string;
  created_at: string;
}

export interface ScheduleRecord {
  id: string;
  name: string;
  instruction: string;
  interval_minutes: number;
  enabled: boolean;
  last_run_at?: string | null;
  next_run_at?: string | null;
  created_at: string;
}

export const backendClient = {
  health: () => apiRequest<BackendHealth>('/health'),

  getApiKeys: () =>
    apiRequest<{ keys: Record<string, ProviderKeySummary> }>('/api/v1/ai/keys'),

  saveApiKey: (providerId: string, apiKey: string) =>
    apiRequest<{ ok: boolean; provider_id: string; configured: boolean; masked_key: string }>(
      '/api/v1/ai/keys',
      {
        method: 'POST',
        body: JSON.stringify({ provider_id: providerId, api_key: apiKey }),
      }
    ),

  clearApiKey: (providerId: string) =>
    apiRequest<{ ok: boolean; provider_id: string; configured: boolean; masked_key: string }>(
      `/api/v1/ai/keys/${encodeURIComponent(providerId)}`,
      { method: 'DELETE' }
    ),

  getAiStatus: (providerId?: string, model?: string, baseUrl?: string) => {
    const params = new URLSearchParams();
    if (providerId) params.set('provider_id', providerId);
    if (model) params.set('model', model);
    if (baseUrl) params.set('base_url', baseUrl);
    const qs = params.toString();
    return apiRequest<AIStatusPayload>(`/api/v1/ai/status${qs ? `?${qs}` : ''}`);
  },

  testAiPrompt: (prompt: string, providerId?: string, model?: string, baseUrl?: string) =>
    apiRequest<{ provider: string; model: string; content: string }>('/api/v1/ai/test', {
      method: 'POST',
      body: JSON.stringify({ prompt, provider_id: providerId, model, base_url: baseUrl }),
    }),

  analyzeVision: (payload: {
    prompt: string;
    image_data_url: string;
    provider_id?: string;
    model?: string;
    base_url?: string;
    enable_thinking?: boolean;
  }) =>
    apiRequest<{
      provider: string;
      model: string;
      content: string;
      reasoning_content?: string | null;
    }>('/api/v1/ai/vision', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  listTasks: () => apiRequest<{ items: BackendTask[] }>('/api/v1/tasks?limit=40'),

  createTask: (payload: {
    instruction: string;
    engine?: string;
    provider_id?: string;
    model?: string;
    base_url?: string;
    save_to_memory?: boolean;
  }) =>
    apiRequest<{ task: BackendTask }>('/api/v1/tasks', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getTask: (taskId: string) =>
    apiRequest<{ task: BackendTask; logs: BackendTaskLog[] }>(`/api/v1/tasks/${taskId}`),

  pauseTask: (taskId: string) =>
    apiRequest<{ ok: boolean }>(`/api/v1/tasks/${taskId}/pause`, { method: 'POST' }),

  resumeTask: (taskId: string) =>
    apiRequest<{ ok: boolean }>(`/api/v1/tasks/${taskId}/resume`, { method: 'POST' }),

  cancelTask: (taskId: string) =>
    apiRequest<{ ok: boolean }>(`/api/v1/tasks/${taskId}/cancel`, { method: 'POST' }),

  retryTask: (taskId: string) =>
    apiRequest<{ task: BackendTask }>(`/api/v1/tasks/${taskId}/retry`, { method: 'POST' }),

  deleteTask: (taskId: string) =>
    apiRequest<{ deleted: boolean }>(`/api/v1/tasks/${taskId}`, { method: 'DELETE' }),

  askTaskFollowUp: (
    taskId: string,
    payload: {
      question: string;
      provider_id?: string;
      model?: string;
      base_url?: string;
    }
  ) =>
    apiRequest<{
      answer: string;
      matching_products: Array<{
        name: string;
        price?: string;
        source?: string;
        url: string;
        details?: string;
      }>;
      used_ai: boolean;
    }>(`/api/v1/tasks/${taskId}/followup`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  listPlaywrightSessions: () =>
    apiRequest<{ max_concurrent: number; sessions: PlaywrightSessionItem[] }>(
      '/api/v1/browsers/sessions'
    ),

  createPlaywrightSession: (engine: 'chromium' | 'firefox' | 'webkit') =>
    apiRequest<{ session: PlaywrightSessionItem }>('/api/v1/browsers/sessions', {
      method: 'POST',
      body: JSON.stringify({ engine }),
    }),

  runPlaywrightAction: (
    sessionId: string,
    action: Record<string, unknown>,
    userConfirmed = false
  ) =>
    apiRequest<{ result: Record<string, unknown> }>(
      `/api/v1/browsers/sessions/${sessionId}/action`,
      {
        method: 'POST',
        body: JSON.stringify({ action, user_confirmed: userConfirmed }),
      }
    ),

  closePlaywrightSession: (sessionId: string) =>
    apiRequest<{ closed: boolean }>(`/api/v1/browsers/sessions/${sessionId}`, {
      method: 'DELETE',
    }),

  exportReport: (payload: {
    task_id?: string;
    title: string;
    objective: string;
    summary: string;
    records: Array<Record<string, unknown>>;
    findings: string[];
    sources: string[];
    limitations: string[];
    conclusion: string;
    format: 'pdf' | 'xlsx' | 'csv' | 'json' | 'markdown';
  }) =>
    apiRequest<{ report: ReportRecord }>('/api/v1/reports/export', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  listReports: () => apiRequest<{ items: ReportRecord[] }>('/api/v1/reports'),

  listMemories: () => apiRequest<{ items: MemoryItem[] }>('/api/v1/memory'),

  deleteMemory: (memoryId: string) =>
    apiRequest<{ deleted: boolean }>(`/api/v1/memory/${memoryId}`, { method: 'DELETE' }),

  clearMemories: () => apiRequest<{ cleared: boolean }>('/api/v1/memory', { method: 'DELETE' }),

  listAutomations: () => apiRequest<{ items: AutomationTemplate[] }>('/api/v1/automations'),

  saveAutomation: (payload: {
    name: string;
    description: string;
    instruction_template: string;
    engine: string;
  }) =>
    apiRequest<{ automation: AutomationTemplate }>('/api/v1/automations', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  listSchedules: () => apiRequest<{ items: ScheduleRecord[] }>('/api/v1/schedules'),

  createSchedule: (payload: {
    name: string;
    instruction: string;
    interval_minutes: number;
  }) =>
    apiRequest<{ schedule: ScheduleRecord }>('/api/v1/schedules', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  toggleSchedule: (scheduleId: string) =>
    apiRequest<{ enabled: boolean }>(`/api/v1/schedules/${scheduleId}/toggle`, { method: 'POST' }),

  runScheduleNow: (scheduleId: string) =>
    apiRequest<{ task: BackendTask }>(`/api/v1/schedules/${scheduleId}/run`, { method: 'POST' }),

  deleteSchedule: (scheduleId: string) =>
    apiRequest<{ deleted: boolean }>(`/api/v1/schedules/${scheduleId}`, { method: 'DELETE' }),
};

export type TaskSocketEvent =
  | { type: 'task_status'; task_id: string; status: string }
  | {
      type: 'task_log';
      task_id: string;
      step: string;
      message: string;
      level: string;
      timestamp: string;
    }
  | {
      type: 'task_plan';
      task_id: string;
      plan: BackendTask['plan'];
      status: string;
    }
  | {
      type: 'task_visit';
      task_id: string;
      url: string;
      method: string;
      products_found: number;
    }
  | {
      type: 'task_completed';
      task_id: string;
      status: string;
      result: BackendTask['result'];
    }
  | {
      type: 'task_failed';
      task_id: string;
      status: string;
      error: string;
    };

export function connectTaskEventsWebSocket(
  onEvent: (event: TaskSocketEvent) => void,
  onStatusChange?: (connected: boolean) => void
): () => void {
  let closed = false;
  let ws: WebSocket | null = null;
  let reconnectTimer: number | null = null;

  const connect = async () => {
    if (closed) return;
    try {
      const conn = await getBackendConnection(true);
      if (closed || !conn.running || !conn.baseUrl) {
        onStatusChange?.(false);
        reconnectTimer = window.setTimeout(() => void connect(), 2500);
        return;
      }
      const wsBase = conn.baseUrl.replace(/^http/i, 'ws');
      const tokenQuery = conn.token ? `?token=${encodeURIComponent(conn.token)}` : '';
      ws = new WebSocket(`${wsBase}/ws/events${tokenQuery}`);

      ws.onopen = () => {
        onStatusChange?.(true);
      };

      ws.onmessage = (msg) => {
        try {
          const parsed = JSON.parse(String(msg.data)) as TaskSocketEvent;
          if (parsed && typeof parsed.type === 'string') {
            onEvent(parsed);
          }
        } catch {
          // ignore malformed messages
        }
      };

      ws.onerror = () => {
        onStatusChange?.(false);
      };

      ws.onclose = () => {
        onStatusChange?.(false);
        if (!closed) {
          reconnectTimer = window.setTimeout(() => void connect(), 2500);
        }
      };
    } catch {
      onStatusChange?.(false);
      if (!closed) {
        reconnectTimer = window.setTimeout(() => void connect(), 3000);
      }
    }
  };

  void connect();

  return () => {
    closed = true;
    if (reconnectTimer !== null) {
      window.clearTimeout(reconnectTimer);
    }
    try {
      ws?.close();
    } catch {
      // ignore close errors
    }
  };
}
