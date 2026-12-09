import React, { useRef, useState } from 'react';
import {
  ArrowUpRight,
  Clock,
  Paperclip,
  Send,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type {
  AgentActivityState,
  AttachmentItem,
  BrowserEngine,
  UserPreferences,
} from '@shared/types/agentx';
import { backendClient, type BackendTask } from '@/services/backendClient';
import { SUGGESTED_TASKS } from '@/services/samplePreviewData';
import { SpinnerSvg } from '@/components/Common/Icons';
import { FormattedResearchResult } from '@/components/Common/FormattedResearchResult';
import { SearchProgressAnimation } from '@/components/Common/SearchProgressAnimation';
import { AvatarStack, TEAM } from '@/components/ui/xevrion-avatar-stack';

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
  activity: AgentActivityState;
  backendTasks: BackendTask[];
  focusedBackendTaskId: string | null;
  onSelectBackendTask: (taskId: string) => void;
  onDeleteBackendTask?: (taskId: string) => void;
  onResumeBackendTask?: (taskId: string) => void;
  onOpenUrlInBrowser: (url: string) => void;
  preferences: UserPreferences;
  promptInputRef: React.RefObject<HTMLTextAreaElement | null>;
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
  activity,
  backendTasks,
  focusedBackendTaskId,
  onSelectBackendTask,
  onDeleteBackendTask,
  onResumeBackendTask,
  onOpenUrlInBrowser,
  promptInputRef,
}) => {
  const fileFallbackRef = useRef<HTMLInputElement | null>(null);
  const [exportMessage, setExportMessage] = useState<string | null>(null);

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

  const activeTask =
    backendTasks.find((t) => t.id === focusedBackendTaskId) ?? backendTasks[0] ?? null;

  const handleExportTask = async (
    task: BackendTask,
    format: 'pdf' | 'xlsx' | 'csv' | 'json' | 'markdown'
  ) => {
    try {
      const res = await backendClient.exportReport({
        task_id: task.id,
        title: task.result?.objective || task.instruction.slice(0, 80),
        objective: task.instruction,
        summary: task.result?.summary || 'Web search results',
        records: task.result?.comparison?.rows || [],
        findings: task.result?.key_findings || [],
        sources: task.result?.sources || task.visited_urls,
        limitations: task.result?.limitations || [],
        conclusion: task.result?.conclusion || 'Complete',
        format,
      });
      setExportMessage(`Saved ${format.toUpperCase()} report to: ${res.report.file_path}`);
    } catch (err) {
      setExportMessage(err instanceof Error ? err.message : 'Unable to export report.');
    }
  };

  return (
    <div className="workspace-container">
      {/* Clean Hero Header */}
      <section className="hero-header view-animate">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-col gap-1.5">
            <div className="hero-eyebrow">
              <Sparkles size={12} strokeWidth={1.7} />
              <span>AGENTX WEB WORKSPACE</span>
            </div>
            <h1 className="hero-title">Search, compare, and browse websites.</h1>
            <p className="hero-subtitle">
              Ask for products, prices, or answers across live websites and view clean, ready-to-use
              results right here.
            </p>
          </div>
          <div className="flex flex-col items-end gap-1.5">
            <AvatarStack people={TEAM} max={5} size={36} label="Workspace members" />
            <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
              Workspace Team
            </span>
          </div>
        </div>
      </section>

      {/* Search / Task Composer */}
      <section className="prompt-card stagger-1" aria-label="Search or Ask AgentX">
        <textarea
          ref={promptInputRef}
          className="prompt-textarea"
          value={promptText}
          onChange={(e) => onPromptChange(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Search products, prices, websites, or ask a question..."
          aria-label="Search instruction"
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
              title="Browser engine"
            >
              <option value="chromium">Chromium (Primary)</option>
              <option value="firefox">Firefox</option>
              <option value="webkit">WebKit</option>
            </select>

            <span style={{ fontSize: 11, color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
              Ctrl+Enter to search
            </span>
          </div>

          <button
            type="button"
            className="send-btn"
            onClick={onSubmitTask}
            disabled={!promptText.trim() || isSimulating}
          >
            {isSimulating ? <SpinnerSvg size={13} /> : <Send size={13} strokeWidth={1.8} />}
            <span>{isSimulating ? 'Searching...' : 'Search Web'}</span>
          </button>
        </div>
      </section>

      {/* Quick Examples */}
      <section className="stagger-2" aria-label="Suggested Searches">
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

      {exportMessage && <div className="alert-banner">{exportMessage}</div>}

      {/* Full-Display Search Output */}
      <section className="panel-card stagger-2" aria-label="Full Search Output">
        <div className="panel-header">
          <div className="panel-title-wrap">
            <Sparkles size={15} strokeWidth={1.65} />
            <h2 className="panel-title">
              {activeTask ? activeTask.instruction : 'Search Results'}
            </h2>
          </div>
          {isSimulating ? (
            <span className="status-badge running">Searching {activity.progressPercent}%</span>
          ) : activeTask ? (
            <span className="status-badge completed">{activeTask.status}</span>
          ) : null}
        </div>

        {isSimulating && (!activeTask || !activeTask.result) ? (
          <SearchProgressAnimation
            query={activeTask?.instruction || promptText.trim() || 'Live search'}
            statusLabel={activity.statusLabel}
            progressPercent={activity.progressPercent}
            websitesVisited={
              activity.websitesVisited.length > 0
                ? activity.websitesVisited
                : activeTask?.visited_urls ?? []
            }
          />
        ) : activeTask ? (
          <FormattedResearchResult
            task={activeTask}
            onOpenUrlInBrowser={onOpenUrlInBrowser}
            onResumeTask={onResumeBackendTask}
            onExportReport={(task, fmt) => void handleExportTask(task, fmt)}
          />
        ) : (
          <div className="alert-banner">
            Enter a query above or click any suggestion to see full formatted websites, prices, and
            comparisons here.
          </div>
        )}
      </section>

      {/* Recent Real Searches */}
      {backendTasks.length > 0 && (
        <section className="panel-card stagger-3" aria-label="Recent Searches">
          <div className="panel-header">
            <div className="panel-title-wrap">
              <Clock size={15} strokeWidth={1.65} />
              <h2 className="panel-title">Recent Searches ({backendTasks.length})</h2>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
            {backendTasks.slice(0, 8).map((task) => {
              const isSelected = activeTask?.id === task.id;
              return (
                <div
                  key={task.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => onSelectBackendTask(task.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onSelectBackendTask(task.id);
                    }
                  }}
                  className="task-row text-left transition-colors"
                  style={{
                    cursor: 'pointer',
                    borderColor: isSelected ? 'var(--border-strong)' : undefined,
                    background: isSelected ? 'var(--bg-card-elevated)' : undefined,
                  }}
                >
                  <div className="task-row-top">
                    <span className="task-instruction">{task.instruction}</span>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <span className="status-badge">{task.status}</span>
                      {onDeleteBackendTask && (
                        <button
                          type="button"
                          className="icon-btn"
                          style={{ width: 22, height: 22 }}
                          onClick={(e) => {
                            e.stopPropagation();
                            onDeleteBackendTask(task.id);
                          }}
                          title="Delete search"
                          aria-label={`Delete search ${task.instruction}`}
                        >
                          <Trash2 size={11} />
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="task-meta">
                    <span>{task.visited_urls.length} websites</span>
                    <span>{task.result?.products?.length ?? 0} matches</span>
                    <span style={{ marginLeft: 'auto' }}>
                      {new Date(task.created_at).toLocaleTimeString()}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
};
