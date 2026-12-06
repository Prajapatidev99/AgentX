import React, { useRef } from 'react';
import {
  Activity,
  ArrowUpRight,
  Clock,
  Cpu,
  FileText,
  Globe,
  Paperclip,
  Send,
  ShieldCheck,
  Terminal,
  Trash2,
  X,
} from 'lucide-react';
import type {
  AppRuntimeInfo,
  AttachmentItem,
  BrowserEngine,
  PreviewBrowserSession,
  PreviewReport,
  PreviewTask,
  TaskStatus,
  UserPreferences,
} from '@shared/types/agentx';
import {
  SAMPLE_BROWSER_SESSIONS,
  SAMPLE_RECENT_REPORTS,
  SUGGESTED_TASKS,
} from '@/services/samplePreviewData';
import { BrowserEngineSvg, SpinnerSvg } from '@/components/Common/Icons';

interface DashboardViewProps {
  promptText: string;
  onPromptChange: (value: string) => void;
  selectedEngine: BrowserEngine;
  onSelectEngine: (engine: BrowserEngine) => void;
  attachments: AttachmentItem[];
  onPickAttachments: () => void;
  onAddFallbackAttachments?: (files: AttachmentItem[]) => void;
  onRemoveAttachment: (id: string) => void;
  onSubmitTask: () => void;
  isSimulating: boolean;
  tasks: PreviewTask[];
  onInspectTask: (task: PreviewTask) => void;
  onDeleteTask: (taskId: string) => void;
  preferences: UserPreferences;
  runtimeInfo: AppRuntimeInfo;
  promptInputRef: React.RefObject<HTMLTextAreaElement | null>;
}

function getStatusBadgeClass(status: TaskStatus): string {
  switch (status) {
    case 'Completed':
      return 'completed';
    case 'Running':
    case 'Planning':
      return 'running';
    case 'Waiting for User':
    case 'Pending':
      return 'waiting';
    case 'Failed':
    case 'Cancelled':
      return 'failed';
  }
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  promptText,
  onPromptChange,
  selectedEngine,
  onSelectEngine,
  attachments,
  onPickAttachments,
  onAddFallbackAttachments,
  onRemoveAttachment,
  onSubmitTask,
  isSimulating,
  tasks,
  onInspectTask,
  onDeleteTask,
  preferences,
  runtimeInfo,
  promptInputRef,
}) => {
  const fileFallbackRef = useRef<HTMLInputElement | null>(null);

  const handleKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
      event.preventDefault();
      if (promptText.trim() && !isSimulating) {
        onSubmitTask();
      }
    }
  };

  const handleAttachmentClick = () => {
    if (window && 'agentx' in window) {
      onPickAttachments();
    } else {
      fileFallbackRef.current?.click();
    }
  };

  const browserSessions: PreviewBrowserSession[] = SAMPLE_BROWSER_SESSIONS.map((session) =>
    session.engine === selectedEngine
      ? {
          ...session,
          status: isSimulating ? 'active' : 'standby',
          activeTabs: isSimulating ? 2 : 0,
          currentUrl: isSimulating
            ? 'Preview simulation active (no live browser launched)'
            : session.currentUrl,
        }
      : session
  );

  const recentReports: PreviewReport[] = SAMPLE_RECENT_REPORTS;

  return (
    <div className="workspace-container">
      {/* Hero */}
      <section className="hero-header view-animate">
        <div className="hero-eyebrow">
          <Terminal size={12} strokeWidth={1.7} />
          <span>AGENTX WORKSPACE</span>
        </div>
        <h1 className="hero-title">Your browser. Your AI. Your productivity.</h1>
        <p className="hero-subtitle">
          Explain a research or browser automation objective in plain language. AgentX plans
          structured steps, isolates browser contexts, verifies sources, and exports reports.
        </p>
      </section>

      {/* Command Composer */}
      <section className="prompt-card stagger-1" aria-label="New AI Task">
        <textarea
          ref={promptInputRef}
          className="prompt-textarea"
          value={promptText}
          onChange={(e) => onPromptChange(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Tell AgentX what you want to research or automate..."
          aria-label="Task instruction"
        />

        {attachments.length > 0 && (
          <div className="attachment-strip">
            {attachments.map((file) => (
              <span key={file.id} className="attachment-chip" title={file.path}>
                <Paperclip size={11} strokeWidth={1.7} />
                <span>{file.name}</span>
                <button
                  type="button"
                  className="attachment-remove"
                  onClick={() => onRemoveAttachment(file.id)}
                  aria-label={`Remove ${file.name}`}
                >
                  <X size={11} strokeWidth={1.8} />
                </button>
              </span>
            ))}
          </div>
        )}

        <div className="prompt-toolbar">
          <div className="prompt-toolbar-left">
            <button type="button" className="pill-btn" onClick={handleAttachmentClick}>
              <Paperclip size={13} strokeWidth={1.65} />
              <span>Attach</span>
            </button>

            <input
              ref={fileFallbackRef}
              type="file"
              multiple
              style={{ display: 'none' }}
              onChange={(e) => {
                const fileList = e.currentTarget.files;
                if (fileList && fileList.length > 0 && onAddFallbackAttachments) {
                  const items: AttachmentItem[] = Array.from(fileList).map((file) => ({
                    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
                    name: file.name,
                    path: file.name,
                    sizeBytes: file.size,
                  }));
                  onAddFallbackAttachments(items);
                }
                e.currentTarget.value = '';
              }}
            />

            <select
              className="select-compact"
              value={selectedEngine}
              onChange={(e) => onSelectEngine(e.target.value as BrowserEngine)}
              aria-label="Select browser engine"
              title="Target Playwright browser engine"
            >
              <option value="chromium">Chromium (Primary)</option>
              <option value="firefox">Firefox (Modular)</option>
              <option value="webkit">WebKit (Modular)</option>
            </select>

            <span style={{ fontSize: 11, color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
              Ctrl+Enter
            </span>
          </div>

          <button
            type="button"
            className="send-btn"
            onClick={onSubmitTask}
            disabled={!promptText.trim() || isSimulating}
          >
            {isSimulating ? <SpinnerSvg size={13} /> : <Send size={13} strokeWidth={1.8} />}
            <span>{isSimulating ? 'Running Preview' : 'Run Preview'}</span>
          </button>
        </div>
      </section>

      {/* Suggested Examples */}
      <section className="stagger-2" aria-label="Suggested Task Examples">
        <div className="suggestions-grid">
          {SUGGESTED_TASKS.map((example) => (
            <button
              key={example}
              type="button"
              className="suggestion-chip"
              onClick={() => {
                onPromptChange(example);
                promptInputRef.current?.focus();
              }}
            >
              <span className="suggestion-text">{example}</span>
              <ArrowUpRight size={14} strokeWidth={1.65} style={{ flexShrink: 0, marginTop: 1 }} />
            </button>
          ))}
        </div>
      </section>

      {/* Minimal Metrics */}
      <section className="stats-grid stagger-2" aria-label="Workspace Overview">
        <div className="stat-card">
          <div className="stat-header">
            <span>AI Provider</span>
            <Cpu size={14} strokeWidth={1.65} />
          </div>
          <div className="stat-value" style={{ fontSize: 15.5 }}>
            {preferences.aiProvider === 'nvidia-nim' ? 'NVIDIA NIM' : preferences.aiProvider}
          </div>
          <div className="stat-foot" title={preferences.aiModel}>
            {preferences.aiModel}
          </div>
        </div>

        <div className="stat-card">
          <div className="stat-header">
            <span>Concurrency</span>
            <Globe size={14} strokeWidth={1.65} />
          </div>
          <div className="stat-value">{preferences.maxConcurrentBrowsers} sessions</div>
          <div className="stat-foot" style={{ textTransform: 'capitalize' }}>
            Default: {preferences.defaultBrowserEngine}
          </div>
        </div>

        <div className="stat-card">
          <div className="stat-header">
            <span>Preview Tasks</span>
            <Activity size={14} strokeWidth={1.65} />
          </div>
          <div className="stat-value">{tasks.length}</div>
          <div className="stat-foot">Sample &amp; local runs</div>
        </div>

        <div className="stat-card">
          <div className="stat-header">
            <span>Isolation</span>
            <ShieldCheck size={14} strokeWidth={1.65} />
          </div>
          <div className="stat-value" style={{ fontSize: 15.5 }}>
            {runtimeInfo.backendConnected ? 'Connected' : 'Sandboxed UI'}
          </div>
          <div className="stat-foot">Electron {runtimeInfo.electronVersion}</div>
        </div>
      </section>

      {/* Recent Tasks + Browser Adapters & Reports */}
      <section className="two-col-grid stagger-3">
        <div className="panel-card">
          <div className="panel-header">
            <div className="panel-title-wrap">
              <Clock size={15} strokeWidth={1.65} />
              <h2 className="panel-title">Recent Tasks</h2>
            </div>
            <span className="preview-tag">preview</span>
          </div>

          <div className="list-stack">
            {tasks.length === 0 ? (
              <div className="alert-banner">
                No tasks yet. Pick a suggested prompt or enter your own instruction above.
              </div>
            ) : (
              tasks.map((task) => (
                <div key={task.id} className="task-row">
                  <div className="task-row-top">
                    <span className="task-instruction">{task.instruction}</span>
                    <span className={`status-badge ${getStatusBadgeClass(task.status)}`}>
                      {task.status}
                    </span>
                  </div>
                  <div className="task-meta">
                    <span>{task.createdAt}</span>
                    <span style={{ textTransform: 'capitalize' }}>{task.engine}</span>
                    <span>{task.sitesVisited} sites</span>
                    <span>{task.durationLabel}</span>
                    <div style={{ marginLeft: 'auto', display: 'flex', gap: 6 }}>
                      <button
                        type="button"
                        className="pill-btn"
                        style={{ height: 24, padding: '0 8px', fontSize: 11 }}
                        onClick={() => onInspectTask(task)}
                      >
                        Inspect
                      </button>
                      <button
                        type="button"
                        className="icon-btn"
                        style={{ width: 24, height: 24 }}
                        onClick={() => onDeleteTask(task.id)}
                        title="Remove task"
                        aria-label="Remove task"
                      >
                        <Trash2 size={12} strokeWidth={1.65} />
                      </button>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="list-stack" style={{ gap: 14 }}>
          <div className="panel-card">
            <div className="panel-header">
              <div className="panel-title-wrap">
                <Globe size={15} strokeWidth={1.65} />
                <h2 className="panel-title">Browser Adapters</h2>
              </div>
              <span className="preview-tag">modular</span>
            </div>

            <div className="list-stack">
              {browserSessions.map((session) => (
                <div key={session.id} className="task-row">
                  <div className="task-row-top">
                    <span
                      className="task-instruction"
                      style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}
                    >
                      <BrowserEngineSvg engine={session.engine} size={14} />
                      {session.label}
                    </span>
                    <span
                      className={`status-badge ${
                        session.status === 'active'
                          ? 'running'
                          : session.status === 'standby'
                            ? 'waiting'
                            : ''
                      }`}
                    >
                      {session.status}
                    </span>
                  </div>
                  <div className="task-meta">
                    <span>{session.currentUrl}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="panel-card">
            <div className="panel-header">
              <div className="panel-title-wrap">
                <FileText size={15} strokeWidth={1.65} />
                <h2 className="panel-title">Recent Reports</h2>
              </div>
              <span className="preview-tag">preview</span>
            </div>

            <div className="list-stack">
              {recentReports.map((report) => (
                <div key={report.id} className="task-row" style={{ padding: '9px 11px' }}>
                  <div className="task-row-top">
                    <span className="task-instruction" style={{ fontSize: 12 }}>
                      {report.title}
                    </span>
                    <span className="status-badge">{report.format}</span>
                  </div>
                  <div className="task-meta">
                    <span>{report.sourcesCount} sources</span>
                    <span>Export engine in Phase 8</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};
