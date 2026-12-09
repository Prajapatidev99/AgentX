import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bookmark,
  Clock,
  Database,
  ExternalLink,
  FileBarChart2,
  FolderKanban,
  Globe,
  Layers,
  Pause,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  Sparkles,
  Square,
  Star,
  Trash2,
  TrendingUp,
  Workflow,
} from 'lucide-react';
import type {
  BookmarkItem,
  BrowserEngine,
  BrowserHistoryEntry,
  BrowserStorageStats,
  CachedPageEntry,
  NavSectionId,
  PreviewTask,
  SearchHistoryEntry,
  UserPreferences,
} from '@shared/types/agentx';
import { browserBridge } from '@/services/desktopBridge';
import { FormattedResearchResult } from '@/components/Common/FormattedResearchResult';
import { SearchProgressAnimation } from '@/components/Common/SearchProgressAnimation';
import { AvatarStack, TEAM } from '@/components/ui/xevrion-avatar-stack';
import {
  AutomationTemplate,
  backendClient,
  BackendTask,
  MemoryItem,
  PlaywrightSessionItem,
  ReportRecord,
  ScheduleRecord,
} from '@/services/backendClient';

interface PhasedModuleViewProps {
  section: Exclude<NavSectionId, 'dashboard' | 'settings' | 'browser-workspace'>;
  preferences: UserPreferences;
  tasks: PreviewTask[];
  bookmarks: BookmarkItem[];
  focusedTaskId?: string | null;
  onFocusedTaskChange?: (taskId: string | null) => void;
  onRefreshBrowserStores: () => Promise<void>;
  onInspectTask: (task: PreviewTask) => void;
  onDeleteTask: (taskId: string) => void;
  onOpenUrlInBrowser: (url: string) => void;
  onNavigate: (section: NavSectionId) => void;
}

export const PhasedModuleView: React.FC<PhasedModuleViewProps> = ({
  section,
  preferences,
  tasks,
  bookmarks,
  focusedTaskId,
  onFocusedTaskChange,
  onRefreshBrowserStores,
  onInspectTask,
  onDeleteTask,
  onOpenUrlInBrowser,
  onNavigate,
}) => {
  const [query, setQuery] = useState('');
  const [historyTab, setHistoryTab] = useState<
    'browser' | 'searches' | 'favorites' | 'cache' | 'backend' | 'previews'
  >('browser');
  const [browserHistory, setBrowserHistory] = useState<BrowserHistoryEntry[]>([]);
  const [searchHistory, setSearchHistory] = useState<SearchHistoryEntry[]>([]);
  const [cachedPages, setCachedPages] = useState<CachedPageEntry[]>([]);
  const [storageStats, setStorageStats] = useState<BrowserStorageStats>({
    historyCount: 0,
    bookmarksCount: 0,
    searchCount: 0,
    cachedPagesCount: 0,
    cacheSizeBytes: 0,
  });

  // Backend live data states
  const [backendTasks, setBackendTasks] = useState<BackendTask[]>([]);
  const [selectedTask, setSelectedTask] = useState<BackendTask | null>(null);
  const selectedTaskIdRef = useRef<string | null>(null);
  const focusedTaskIdRef = useRef<string | null>(focusedTaskId ?? null);
  const [researchPrompt, setResearchPrompt] = useState('');
  const [researchBusy, setResearchBusy] = useState(false);

  useEffect(() => {
    selectedTaskIdRef.current = selectedTask?.id ?? null;
  }, [selectedTask?.id]);

  useEffect(() => {
    focusedTaskIdRef.current = focusedTaskId ?? null;
  }, [focusedTaskId]);

  const [pwSessions, setPwSessions] = useState<PlaywrightSessionItem[]>([]);
  const [pwEngine, setPwEngine] = useState<BrowserEngine>('chromium');
  const [pwMaxConcurrent, setPwMaxConcurrent] = useState(2);
  const [pwUrl, setPwUrl] = useState('https://example.com');
  const [pwActionOutput, setPwActionOutput] = useState<string | null>(null);

  const [memories, setMemories] = useState<MemoryItem[]>([]);
  const [reports, setReports] = useState<ReportRecord[]>([]);
  const [automations, setAutomations] = useState<AutomationTemplate[]>([]);
  const [schedules, setSchedules] = useState<ScheduleRecord[]>([]);

  const [autoName, setAutoName] = useState('');
  const [autoTemplate, setAutoTemplate] = useState('');
  const [schedName, setSchedName] = useState('');
  const [schedPrompt, setSchedPrompt] = useState('');
  const [schedInterval, setSchedInterval] = useState(60);

  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const loadSectionData = useCallback(async () => {
    setStatusMessage(null);
    try {
      if (section === 'ai-research' || section === 'task-history') {
        const res = await backendClient.listTasks();
        setBackendTasks(res.items);
        setSelectedTask((prev) => {
          const targetId = prev?.id ?? selectedTaskIdRef.current ?? focusedTaskIdRef.current;
          if (targetId) {
            return res.items.find((t) => t.id === targetId) ?? prev ?? res.items[0] ?? null;
          }
          return res.items[0] ?? null;
        });
      }
      if (section === 'task-history') {
        const [hist, searches, cached, stats] = await Promise.all([
          browserBridge.getHistory(),
          browserBridge.getSearchHistory(),
          browserBridge.getCachedPages(),
          browserBridge.getStorageStats(),
        ]);
        setBrowserHistory(hist);
        setSearchHistory(searches);
        setCachedPages(cached);
        setStorageStats(stats);
      }
      if (section === 'multi-browser') {
        const res = await backendClient.listPlaywrightSessions();
        setPwSessions(res.sessions);
        setPwMaxConcurrent(res.max_concurrent);
      }
      if (section === 'saved-research') {
        const res = await backendClient.listMemories();
        setMemories(res.items);
      }
      if (section === 'reports') {
        const [repRes, taskRes] = await Promise.all([
          backendClient.listReports(),
          backendClient.listTasks(),
        ]);
        setReports(repRes.items);
        setBackendTasks(taskRes.items);
      }
      if (section === 'automation-library') {
        const [aRes, sRes] = await Promise.all([
          backendClient.listAutomations(),
          backendClient.listSchedules(),
        ]);
        setAutomations(aRes.items);
        setSchedules(sRes.items);
      }
    } catch (err) {
      setStatusMessage(
        err instanceof Error
          ? `Service unavailable (${err.message}).`
          : 'Service unavailable.'
      );
    }
  }, [section]);

  useEffect(() => {
    void loadSectionData();
  }, [loadSectionData]);

  // Only jump selection when focusedTaskId explicitly changes from App
  useEffect(() => {
    if (!focusedTaskId) return;
    const matched = backendTasks.find((t) => t.id === focusedTaskId);
    if (matched) {
      setSelectedTask(matched);
    }
  }, [focusedTaskId, backendTasks]);

  // Auto-refresh AI Research while a task is actively planning or running
  useEffect(() => {
    if (section !== 'ai-research') return;
    const hasActive = backendTasks.some(
      (t) => t.status === 'Pending' || t.status === 'Planning' || t.status === 'Running'
    );
    if (!hasActive) return;
    const timer = window.setInterval(() => {
      void loadSectionData();
    }, 2000);
    return () => window.clearInterval(timer);
  }, [section, backendTasks, loadSectionData]);

  // AI Research Studio
  const handleSubmitResearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!researchPrompt.trim()) return;
    setResearchBusy(true);
    setStatusMessage(null);
    try {
      const res = await backendClient.createTask({
        instruction: researchPrompt.trim(),
        engine: preferences.defaultBrowserEngine,
        provider_id: preferences.aiProvider,
        model: preferences.aiModel,
        base_url: preferences.aiBaseUrl,
        save_to_memory: preferences.enableMemory,
      });
      setSelectedTask(res.task);
      onFocusedTaskChange?.(res.task.id);
      setResearchPrompt('');
      setStatusMessage(`Task ${res.task.id} started (${res.task.status}). Live updates active...`);
      await loadSectionData();
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Failed to start research task.');
    } finally {
      setResearchBusy(false);
    }
  };

  const handleExportTaskReport = async (
    task: BackendTask,
    format: 'pdf' | 'xlsx' | 'csv' | 'json' | 'markdown'
  ) => {
    try {
      const res = await backendClient.exportReport({
        task_id: task.id,
        title: task.result?.objective || task.instruction.slice(0, 80),
        objective: task.instruction,
        summary: task.result?.summary || 'Extracted source summary',
        records: task.result?.comparison?.rows || [],
        findings: task.result?.key_findings || [],
        sources: task.result?.sources || task.visited_urls,
        limitations: task.result?.limitations || [],
        conclusion: task.result?.conclusion || 'Complete',
        format,
      });
      setStatusMessage(`Exported ${format.toUpperCase()} report to: ${res.report.file_path}`);
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Export failed.');
    }
  };

  // Multi-Browser Playwright Manager
  const handleLaunchPlaywright = async () => {
    try {
      const res = await backendClient.createPlaywrightSession(pwEngine);
      setStatusMessage(`Opened ${res.session.engine} browser session (${res.session.session_id}).`);
      await loadSectionData();
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Failed to launch browser session.');
    }
  };

  const handleNavigatePlaywright = async (sessionId: string) => {
    try {
      const res = await backendClient.runPlaywrightAction(sessionId, {
        action: 'navigate',
        url: pwUrl,
      });
      setPwActionOutput(JSON.stringify(res.result, null, 2));
      await loadSectionData();
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Action failed.');
    }
  };

  const handleClosePlaywright = async (sessionId: string) => {
    await backendClient.closePlaywrightSession(sessionId);
    await loadSectionData();
  };

  // Render History, Most Searched, Favorites, and Local Cache
  if (section === 'task-history') {
    const q = query.trim().toLowerCase();
    const filteredBrowser = browserHistory.filter(
      (h) => h.title.toLowerCase().includes(q) || h.url.toLowerCase().includes(q)
    );
    const filteredSearches = searchHistory.filter((s) => s.query.toLowerCase().includes(q));
    const filteredBookmarks = bookmarks.filter(
      (b) => b.title.toLowerCase().includes(q) || b.url.toLowerCase().includes(q)
    );
    const filteredCache = cachedPages.filter(
      (c) =>
        c.title.toLowerCase().includes(q) ||
        c.url.toLowerCase().includes(q) ||
        c.snippet.toLowerCase().includes(q)
    );
    const filteredBackend = backendTasks.filter((t) =>
      t.instruction.toLowerCase().includes(q)
    );
    const filteredPreviews = tasks.filter((t) =>
      t.instruction.toLowerCase().includes(q)
    );

    return (
      <div className="workspace-container view-animate">
        <section className="hero-header">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
            <h1 className="hero-title" style={{ fontSize: 22 }}>
              History, Favorites &amp; Local Cache
            </h1>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              <button
                type="button"
                className={`pill-btn ${historyTab === 'browser' ? 'active-tab-pill' : ''}`}
                onClick={() => setHistoryTab('browser')}
              >
                <Globe size={12} strokeWidth={1.7} />
                <span>History ({browserHistory.length})</span>
              </button>
              <button
                type="button"
                className={`pill-btn ${historyTab === 'searches' ? 'active-tab-pill' : ''}`}
                onClick={() => setHistoryTab('searches')}
              >
                <TrendingUp size={12} strokeWidth={1.7} />
                <span>Most Searched ({searchHistory.length})</span>
              </button>
              <button
                type="button"
                className={`pill-btn ${historyTab === 'favorites' ? 'active-tab-pill' : ''}`}
                onClick={() => setHistoryTab('favorites')}
              >
                <Bookmark size={12} strokeWidth={1.7} />
                <span>Favorites ({bookmarks.length})</span>
              </button>
              <button
                type="button"
                className={`pill-btn ${historyTab === 'cache' ? 'active-tab-pill' : ''}`}
                onClick={() => setHistoryTab('cache')}
              >
                <Database size={12} strokeWidth={1.7} />
                <span>
                  Local Cache ({cachedPages.length} • {Math.round(storageStats.cacheSizeBytes / 1024)} KB)
                </span>
              </button>
              <button
                type="button"
                className={`pill-btn ${historyTab === 'backend' ? 'active-tab-pill' : ''}`}
                onClick={() => setHistoryTab('backend')}
              >
                <span>Agent Tasks ({backendTasks.length})</span>
              </button>
              <button
                type="button"
                className={`pill-btn ${historyTab === 'previews' ? 'active-tab-pill' : ''}`}
                onClick={() => setHistoryTab('previews')}
              >
                <span>Local Runs ({tasks.length})</span>
              </button>
            </div>
          </div>
        </section>

        {statusMessage && <div className="alert-banner">{statusMessage}</div>}

        <div className="panel-card">
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
            <div style={{ position: 'relative', flex: 1, minWidth: 200 }}>
              <Search
                size={14}
                strokeWidth={1.65}
                style={{ position: 'absolute', left: 11, top: 11, color: 'var(--text-muted)' }}
              />
              <input
                className="form-input"
                style={{ width: '100%', paddingLeft: 34 }}
                placeholder="Search history, favorites, searches, or cached pages..."
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>

            {historyTab === 'browser' && browserHistory.length > 0 && (
              <button
                type="button"
                className="pill-btn"
                style={{ height: 36 }}
                onClick={async () => {
                  await browserBridge.clearHistory();
                  await onRefreshBrowserStores();
                  await loadSectionData();
                }}
              >
                <Trash2 size={13} />
                <span>Clear History</span>
              </button>
            )}

            {historyTab === 'searches' && searchHistory.length > 0 && (
              <button
                type="button"
                className="pill-btn"
                style={{ height: 36 }}
                onClick={async () => {
                  await browserBridge.clearSearchHistory();
                  await onRefreshBrowserStores();
                  await loadSectionData();
                }}
              >
                <Trash2 size={13} />
                <span>Clear Searches</span>
              </button>
            )}

            {historyTab === 'cache' && cachedPages.length > 0 && (
              <button
                type="button"
                className="pill-btn"
                style={{ height: 36 }}
                onClick={async () => {
                  await browserBridge.clearPageCache();
                  await onRefreshBrowserStores();
                  await loadSectionData();
                }}
              >
                <Trash2 size={13} />
                <span>Clear Cache</span>
              </button>
            )}

            <button type="button" className="pill-btn" style={{ height: 36 }} onClick={() => void loadSectionData()}>
              <RefreshCw size={13} strokeWidth={1.65} />
              <span>Refresh</span>
            </button>
            <button
              type="button"
              className="pill-btn"
              style={{ height: 36 }}
              onClick={() => onNavigate('browser-workspace')}
            >
              <ArrowLeft size={13} strokeWidth={1.65} />
              <span>Browser</span>
            </button>
          </div>

          {historyTab === 'searches' && (
            <div className="list-stack">
              {filteredSearches.length === 0 ? (
                <div className="alert-banner">No searches recorded yet. Search from the Omnibox or New Tab.</div>
              ) : (
                filteredSearches.map((item) => (
                  <div key={item.id} className="task-row">
                    <div className="task-row-top">
                      <span className="task-instruction">{item.query}</span>
                      <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                        <span className="status-badge">{item.count} searches</span>
                        <button
                          type="button"
                          className="pill-btn"
                          style={{ height: 26, fontSize: 11 }}
                          onClick={() => onOpenUrlInBrowser(item.query)}
                        >
                          <Search size={11} />
                          <span>Search Again</span>
                        </button>
                      </div>
                    </div>
                    <div className="task-meta">
                      <span>Last searched: {new Date(item.searchedAt).toLocaleString()}</span>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {historyTab === 'favorites' && (
            <div className="list-stack">
              {filteredBookmarks.length === 0 ? (
                <div className="alert-banner">No bookmarks yet. Click the bookmark icon in the Omnibox on any site.</div>
              ) : (
                filteredBookmarks.map((bm) => (
                  <div key={bm.id} className="task-row">
                    <div className="task-row-top">
                      <span className="task-instruction">{bm.title}</span>
                      <div style={{ display: 'flex', gap: 6 }}>
                        <button
                          type="button"
                          className="pill-btn"
                          style={{ height: 26, fontSize: 11 }}
                          onClick={async () => {
                            await browserBridge.toggleFavoriteBookmark(bm.id);
                            await onRefreshBrowserStores();
                          }}
                          title="Pin/unpin on Start Page"
                        >
                          <Star
                            size={11}
                            fill={bm.isFavorite !== false ? 'currentColor' : 'none'}
                            style={{ color: bm.isFavorite !== false ? 'var(--color-warning)' : undefined }}
                          />
                          <span>{bm.isFavorite !== false ? 'Pinned to Start' : 'Pin to Start'}</span>
                        </button>
                        <button
                          type="button"
                          className="pill-btn"
                          style={{ height: 26, fontSize: 11 }}
                          onClick={() => onOpenUrlInBrowser(bm.url)}
                        >
                          <ExternalLink size={11} />
                          <span>Open</span>
                        </button>
                        <button
                          type="button"
                          className="icon-btn"
                          style={{ width: 26, height: 26 }}
                          onClick={async () => {
                            await browserBridge.removeBookmark(bm.id);
                            await onRefreshBrowserStores();
                          }}
                          title="Remove bookmark"
                        >
                          <Trash2 size={12} />
                        </button>
                      </div>
                    </div>
                    <div className="task-meta">{bm.url}</div>
                  </div>
                ))
              )}
            </div>
          )}

          {historyTab === 'cache' && (
            <div className="list-stack">
              {filteredCache.length === 0 ? (
                <div className="alert-banner">
                  No cached pages yet. Pages you visit in AgentX Browser are cached locally for fast offline lookup.
                </div>
              ) : (
                filteredCache.map((c) => (
                  <div key={c.url} className="task-row">
                    <div className="task-row-top">
                      <span className="task-instruction">{c.title}</span>
                      <div style={{ display: 'flex', gap: 6 }}>
                        <span className="status-badge">{Math.max(1, Math.round(c.sizeBytes / 1024))} KB</span>
                        <button
                          type="button"
                          className="pill-btn"
                          style={{ height: 26, fontSize: 11 }}
                          onClick={() => onOpenUrlInBrowser(c.url)}
                        >
                          <ExternalLink size={11} />
                          <span>Open Live</span>
                        </button>
                      </div>
                    </div>
                    <div className="task-meta">
                      <span>{c.url}</span>
                      <span>•</span>
                      <span>Cached {new Date(c.cachedAt).toLocaleString()}</span>
                    </div>
                    {c.snippet && (
                      <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', lineHeight: 1.45 }}>
                        {c.snippet.slice(0, 260)}...
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          )}

          {historyTab === 'backend' && (
            <div className="list-stack">
              {filteredBackend.length === 0 ? (
                <div className="alert-banner">No backend tasks in SQLite yet. Start one from AI Research.</div>
              ) : (
                filteredBackend.map((t) => (
                  <div key={t.id} className="task-row">
                    <div className="task-row-top">
                      <span className="task-instruction">{t.instruction}</span>
                      <span className="status-badge">{t.status}</span>
                    </div>
                    <div className="task-meta">
                      <span>{t.engine}</span>
                      <span>{t.visited_urls.length} sources</span>
                      <span>{new Date(t.created_at).toLocaleString()}</span>
                      <div style={{ marginLeft: 'auto', display: 'flex', gap: 6 }}>
                        {t.status === 'Running' && (
                          <button
                            type="button"
                            className="pill-btn"
                            style={{ height: 24, fontSize: 11 }}
                            onClick={() => void backendClient.pauseTask(t.id).then(loadSectionData)}
                          >
                            <Pause size={11} />
                            <span>Pause</span>
                          </button>
                        )}
                        {t.status === 'Waiting for User' && (
                          <button
                            type="button"
                            className="pill-btn"
                            style={{ height: 24, fontSize: 11 }}
                            onClick={() => void backendClient.resumeTask(t.id).then(loadSectionData)}
                          >
                            <Play size={11} />
                            <span>Resume</span>
                          </button>
                        )}
                        {(t.status === 'Running' || t.status === 'Planning') && (
                          <button
                            type="button"
                            className="pill-btn"
                            style={{ height: 24, fontSize: 11 }}
                            onClick={() => void backendClient.cancelTask(t.id).then(loadSectionData)}
                          >
                            <Square size={11} />
                            <span>Stop</span>
                          </button>
                        )}
                        {t.status === 'Failed' && (
                          <button
                            type="button"
                            className="pill-btn"
                            style={{ height: 24, fontSize: 11 }}
                            onClick={() => void backendClient.retryTask(t.id).then(loadSectionData)}
                          >
                            <RotateCcw size={11} />
                            <span>Retry</span>
                          </button>
                        )}
                        <button
                          type="button"
                          className="icon-btn"
                          style={{ width: 24, height: 24 }}
                          onClick={() => void backendClient.deleteTask(t.id).then(loadSectionData)}
                          title="Delete task"
                        >
                          <Trash2 size={12} />
                        </button>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {historyTab === 'browser' && (
            <div className="list-stack">
              {filteredBrowser.length === 0 ? (
                <div className="alert-banner">No browser history recorded yet.</div>
              ) : (
                filteredBrowser.map((entry) => (
                  <div key={entry.id} className="task-row">
                    <div className="task-row-top">
                      <span className="task-instruction">{entry.title}</span>
                      <button
                        type="button"
                        className="pill-btn"
                        style={{ height: 26, fontSize: 11 }}
                        onClick={() => onOpenUrlInBrowser(entry.url)}
                      >
                        <ExternalLink size={11} />
                        <span>Open Tab</span>
                      </button>
                    </div>
                    <div className="task-meta">
                      <span>{entry.url}</span>
                      <span>{new Date(entry.visitedAt).toLocaleString()}</span>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {historyTab === 'previews' && (
            <div className="list-stack">
              {filteredPreviews.map((task) => (
                <div key={task.id} className="task-row">
                  <div className="task-row-top">
                    <span className="task-instruction">{task.instruction}</span>
                    <span className="status-badge">{task.status}</span>
                  </div>
                  <div className="task-meta">
                    <span>{task.summary}</span>
                    <div style={{ marginLeft: 'auto', display: 'flex', gap: 6 }}>
                      <button
                        type="button"
                        className="pill-btn"
                        style={{ height: 24, fontSize: 11 }}
                        onClick={() => onInspectTask(task)}
                      >
                        Inspect
                      </button>
                      <button
                        type="button"
                        className="icon-btn"
                        style={{ width: 24, height: 24 }}
                        onClick={() => onDeleteTask(task.id)}
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  // AI Search & Web Answers
  if (section === 'ai-research') {
    return (
      <div className="workspace-container view-animate">
        <section className="hero-header">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-col gap-1">
              <div className="hero-eyebrow">
                <Sparkles size={12} strokeWidth={1.7} />
                <span>AI WEB SEARCH &amp; COMPARISON</span>
              </div>
              <h1 className="hero-title" style={{ fontSize: 22 }}>
                AI Web Search
              </h1>
              <p className="hero-subtitle">
                Search live websites, compare products and specs, and open matching pages right in
                your browser.
              </p>
            </div>
            <div className="flex flex-col items-end gap-1.5">
              <AvatarStack people={TEAM} max={5} size={34} label="Workspace members" />
              <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                Workspace Crew
              </span>
            </div>
          </div>
        </section>

        {statusMessage && <div className="alert-banner">{statusMessage}</div>}

        <form className="prompt-card" onSubmit={(e) => void handleSubmitResearch(e)}>
          <textarea
            className="prompt-textarea"
            value={researchPrompt}
            onChange={(e) => setResearchPrompt(e.target.value)}
            placeholder="e.g. Find the best red shirts for men, compare laptops under ₹60,000, or search any topic..."
          />
          <div className="prompt-toolbar">
            <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
              Model: {preferences.aiModel}
            </span>
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                type="button"
                className="pill-btn"
                onClick={() => void loadSectionData()}
              >
                <RefreshCw size={12} />
                <span>Refresh Results</span>
              </button>
              <button type="submit" className="send-btn" disabled={researchBusy || !researchPrompt.trim()}>
                <Send size={13} />
                <span>{researchBusy ? 'Searching...' : 'Search Web'}</span>
              </button>
            </div>
          </div>
        </form>

        {/* Full-Width Web Result Display (matching Dashboard layout) */}
        <section className="panel-card" aria-label="Full Search Output">
          <div className="panel-header">
            <div className="panel-title-wrap">
              <Sparkles size={15} strokeWidth={1.65} />
              <h2 className="panel-title">
                {selectedTask ? selectedTask.instruction : 'Web Answer & Websites'}
              </h2>
            </div>
            {selectedTask && (
              <span
                className={`status-badge ${
                  selectedTask.status === 'Completed'
                    ? 'completed'
                    : selectedTask.status === 'Failed'
                      ? 'failed'
                      : 'running'
                }`}
              >
                {selectedTask.status}
              </span>
            )}
          </div>

          {researchBusy && (!selectedTask || selectedTask.status !== 'Completed') ? (
            <SearchProgressAnimation
              query={researchPrompt.trim() || selectedTask?.instruction || 'Live search'}
              statusLabel="Searching live websites..."
              progressPercent={30}
              websitesVisited={selectedTask?.visited_urls ?? []}
            />
          ) : !selectedTask ? (
            <div className="alert-banner">
              Enter a search above to view live websites, prices, and formatted comparisons here.
            </div>
          ) : (
            <FormattedResearchResult
              task={selectedTask}
              onOpenUrlInBrowser={onOpenUrlInBrowser}
              onResumeTask={(id) => void backendClient.resumeTask(id).then(() => loadSectionData())}
              onExportReport={(task, fmt) => void handleExportTaskReport(task, fmt)}
            />
          )}
        </section>

        {/* Recent Searches */}
        <section className="panel-card" aria-label="Recent Searches">
          <div className="panel-header">
            <div className="panel-title-wrap">
              <Clock size={15} strokeWidth={1.65} />
              <h2 className="panel-title">Recent Searches ({backendTasks.length})</h2>
            </div>
          </div>
          {backendTasks.length === 0 ? (
            <div className="alert-banner">No searches yet. Enter a query above.</div>
          ) : (
            <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
              {backendTasks.map((t) => {
                const isSelected = selectedTask?.id === t.id;
                return (
                  <div
                    key={t.id}
                    role="button"
                    tabIndex={0}
                    className="task-row text-left transition-colors"
                    style={{
                      cursor: 'pointer',
                      borderColor: isSelected ? 'var(--border-strong)' : undefined,
                      background: isSelected ? 'var(--bg-card-elevated)' : undefined,
                    }}
                    onClick={() => {
                      setSelectedTask(t);
                      onFocusedTaskChange?.(t.id);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setSelectedTask(t);
                        onFocusedTaskChange?.(t.id);
                      }
                    }}
                  >
                    <div className="task-row-top">
                      <span className="task-instruction">{t.instruction}</span>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <span className="status-badge">{t.status}</span>
                        <button
                          type="button"
                          className="icon-btn"
                          style={{ width: 22, height: 22 }}
                          onClick={(e) => {
                            e.stopPropagation();
                            void backendClient.deleteTask(t.id).then(() => {
                              setBackendTasks((prev) => prev.filter((item) => item.id !== t.id));
                              if (selectedTask?.id === t.id) {
                                setSelectedTask(null);
                              }
                              if (focusedTaskId === t.id) {
                                onFocusedTaskChange?.(null);
                              }
                            });
                          }}
                          title="Delete search"
                          aria-label={`Delete search ${t.instruction}`}
                        >
                          <Trash2 size={11} />
                        </button>
                      </div>
                    </div>
                    <div className="task-meta">
                      <span>{t.visited_urls.length} websites</span>
                      <span>{t.result?.products?.length ?? 0} matches</span>
                      <span style={{ marginLeft: 'auto' }}>
                        {new Date(t.created_at).toLocaleTimeString()}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    );
  }

  // Multi-Browser Sessions Manager
  if (section === 'multi-browser') {
    return (
      <div className="workspace-container view-animate">
        <section className="hero-header">
          <div className="hero-eyebrow">
            <Layers size={12} strokeWidth={1.7} />
            <span>ISOLATED BROWSER SESSIONS</span>
          </div>
          <h1 className="hero-title" style={{ fontSize: 22 }}>
            Web Sessions
          </h1>
          <p className="hero-subtitle">
            Launch isolated Chromium, Firefox, or WebKit sessions ({pwMaxConcurrent} max concurrent).
          </p>
        </section>

        {statusMessage && <div className="alert-banner">{statusMessage}</div>}

        <div className="panel-card">
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <select
              className="select-compact"
              value={pwEngine}
              onChange={(e) => setPwEngine(e.target.value as BrowserEngine)}
            >
              <option value="chromium">Chromium</option>
              <option value="firefox">Firefox</option>
              <option value="webkit">WebKit</option>
            </select>
            <button type="button" className="primary-btn" onClick={() => void handleLaunchPlaywright()}>
              <Plus size={13} />
              <span>Launch Isolated Session</span>
            </button>
            <input
              className="form-input"
              style={{ flex: 1, minWidth: 220 }}
              value={pwUrl}
              onChange={(e) => setPwUrl(e.target.value)}
              placeholder="https://example.com"
            />
          </div>

          <div className="list-stack">
            {pwSessions.length === 0 ? (
              <div className="alert-banner">No active browser sessions.</div>
            ) : (
              pwSessions.map((s) => (
                <div key={s.session_id} className="task-row">
                  <div className="task-row-top">
                    <span className="task-instruction">
                      {s.session_id} ({s.engine})
                    </span>
                    <span className="status-badge">{s.status}</span>
                  </div>
                  <div className="task-meta">
                    <span>{s.current_url || 'about:blank'}</span>
                    <div style={{ marginLeft: 'auto', display: 'flex', gap: 6 }}>
                      <button
                        type="button"
                        className="pill-btn"
                        style={{ height: 26, fontSize: 11 }}
                        onClick={() => void handleNavigatePlaywright(s.session_id)}
                      >
                        Navigate &amp; Read
                      </button>
                      <button
                        type="button"
                        className="pill-btn"
                        style={{ height: 26, fontSize: 11 }}
                        onClick={() => void handleClosePlaywright(s.session_id)}
                      >
                        Close
                      </button>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>

          {pwActionOutput && (
            <pre
              style={{
                margin: 0,
                padding: 12,
                borderRadius: 8,
                background: 'var(--bg-input)',
                border: '1px solid var(--border-subtle)',
                fontSize: 11.5,
                overflowX: 'auto',
              }}
            >
              {pwActionOutput}
            </pre>
          )}
        </div>
      </div>
    );
  }

  // Saved Pages & Memory
  if (section === 'saved-research') {
    return (
      <div className="workspace-container view-animate">
        <section className="hero-header">
          <div className="hero-eyebrow">
            <FolderKanban size={12} strokeWidth={1.7} />
            <span>SAVED WEB SUMMARIES</span>
          </div>
          <h1 className="hero-title" style={{ fontSize: 22 }}>
            Saved Pages &amp; Notes
          </h1>
          <p className="hero-subtitle">
            View or remove saved web summaries. Credentials and private tokens are never stored.
          </p>
        </section>

        {statusMessage && <div className="alert-banner">{statusMessage}</div>}

        <div className="panel-card">
          <div className="panel-header">
            <h2 className="panel-title">Stored Memories ({memories.length})</h2>
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="button" className="pill-btn" onClick={() => void loadSectionData()}>
                <RefreshCw size={12} />
                <span>Refresh</span>
              </button>
              {memories.length > 0 && (
                <button
                  type="button"
                  className="pill-btn"
                  onClick={() => void backendClient.clearMemories().then(loadSectionData)}
                >
                  <Trash2 size={12} />
                  <span>Clear All</span>
                </button>
              )}
            </div>
          </div>

          <div className="list-stack">
            {memories.length === 0 ? (
              <div className="alert-banner">No memories saved yet.</div>
            ) : (
              memories.map((mem) => (
                <div key={mem.id} className="task-row">
                  <div className="task-row-top">
                    <span className="task-instruction">{mem.title}</span>
                    <button
                      type="button"
                      className="icon-btn"
                      style={{ width: 24, height: 24 }}
                      onClick={() => void backendClient.deleteMemory(mem.id).then(loadSectionData)}
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                  <div className="task-meta">
                    <span>{mem.category}</span>
                    <span>{new Date(mem.created_at).toLocaleString()}</span>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    );
  }

  // Reports
  if (section === 'reports') {
    return (
      <div className="workspace-container view-animate">
        <section className="hero-header">
          <div className="hero-eyebrow">
            <FileBarChart2 size={12} strokeWidth={1.7} />
            <span>REPORT EXPORTER (PDF / EXCEL / CSV / JSON / MD)</span>
          </div>
          <h1 className="hero-title" style={{ fontSize: 22 }}>
            Reports
          </h1>
          <p className="hero-subtitle">
            Exported comparison and web reports saved locally on your device.
          </p>
        </section>

        {statusMessage && <div className="alert-banner">{statusMessage}</div>}

        <div className="panel-card">
          <div className="panel-header">
            <h2 className="panel-title">Generated Reports ({reports.length})</h2>
            <button type="button" className="pill-btn" onClick={() => void loadSectionData()}>
              <RefreshCw size={12} />
              <span>Refresh</span>
            </button>
          </div>
          <div className="list-stack">
            {reports.length === 0 ? (
              <div className="alert-banner">
                No reports exported yet. Run a search in AI Search and click any Export format.
              </div>
            ) : (
              reports.map((rep) => (
                <div key={rep.id} className="task-row">
                  <div className="task-row-top">
                    <span className="task-instruction">{rep.title}</span>
                    <span className="status-badge">{rep.format.toUpperCase()}</span>
                  </div>
                  <div className="task-meta">
                    <span>{rep.sources_count} sources</span>
                    <span>{rep.file_path}</span>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    );
  }

  // Automation Library & Scheduler
  return (
    <div className="workspace-container view-animate">
      <section className="hero-header">
        <div className="hero-eyebrow">
          <Workflow size={12} strokeWidth={1.7} />
          <span>WORKFLOW TEMPLATES &amp; SCHEDULER</span>
        </div>
        <h1 className="hero-title" style={{ fontSize: 22 }}>
          Automations &amp; Schedules
        </h1>
        <p className="hero-subtitle">
          Save reusable permitted research workflows and recurring schedules.
        </p>
      </section>

      {statusMessage && <div className="alert-banner">{statusMessage}</div>}

      <div className="two-col-grid">
        <div className="panel-card">
          <div className="panel-header">
            <h2 className="panel-title">Automation Templates ({automations.length})</h2>
          </div>

          <div className="form-field">
            <input
              className="form-input"
              placeholder="Template name (e.g. Price Monitor)"
              value={autoName}
              onChange={(e) => setAutoName(e.target.value)}
            />
            <input
              className="form-input"
              placeholder="Instruction template..."
              value={autoTemplate}
              onChange={(e) => setAutoTemplate(e.target.value)}
            />
            <button
              type="button"
              className="primary-btn"
              onClick={async () => {
                if (!autoName.trim() || !autoTemplate.trim()) return;
                await backendClient.saveAutomation({
                  name: autoName,
                  description: 'Saved reusable workflow',
                  instruction_template: autoTemplate,
                  engine: preferences.defaultBrowserEngine,
                });
                setAutoName('');
                setAutoTemplate('');
                await loadSectionData();
              }}
            >
              <Plus size={13} />
              <span>Save Template</span>
            </button>
          </div>

          <div className="list-stack">
            {automations.map((a) => (
              <div key={a.id} className="task-row">
                <div className="task-row-top">
                  <span className="task-instruction">{a.name}</span>
                  <button
                    type="button"
                    className="pill-btn"
                    style={{ height: 24, fontSize: 11 }}
                    onClick={() => {
                      setResearchPrompt(a.instruction_template);
                      onNavigate('ai-research');
                    }}
                  >
                    <Play size={11} />
                    <span>Use</span>
                  </button>
                </div>
                <div className="task-meta">{a.instruction_template}</div>
              </div>
            ))}
          </div>
        </div>

        <div className="panel-card">
          <div className="panel-header">
            <div className="panel-title-wrap">
              <Clock size={15} />
              <h2 className="panel-title">Scheduled Tasks ({schedules.length})</h2>
            </div>
          </div>

          <div className="form-field">
            <input
              className="form-input"
              placeholder="Schedule name"
              value={schedName}
              onChange={(e) => setSchedName(e.target.value)}
            />
            <input
              className="form-input"
              placeholder="Instruction to run periodically"
              value={schedPrompt}
              onChange={(e) => setSchedPrompt(e.target.value)}
            />
            <input
              type="number"
              min={5}
              max={10080}
              className="form-input"
              value={schedInterval}
              onChange={(e) => setSchedInterval(Number(e.target.value) || 60)}
            />
            <button
              type="button"
              className="primary-btn"
              onClick={async () => {
                if (!schedName.trim() || !schedPrompt.trim()) return;
                await backendClient.createSchedule({
                  name: schedName,
                  instruction: schedPrompt,
                  interval_minutes: schedInterval,
                });
                setSchedName('');
                setSchedPrompt('');
                await loadSectionData();
              }}
            >
              <Plus size={13} />
              <span>Add Schedule</span>
            </button>
          </div>

          <div className="list-stack">
            {schedules.map((s) => (
              <div key={s.id} className="task-row">
                <div className="task-row-top">
                  <span className="task-instruction">{s.name}</span>
                  <div className="flex items-center gap-1.5">
                    <span className={`status-badge ${s.enabled ? 'completed' : ''}`}>
                      Every {s.interval_minutes}m • {s.enabled ? 'Active' : 'Paused'}
                    </span>
                    <button
                      type="button"
                      className="pill-btn"
                      style={{ height: 24, fontSize: 11 }}
                      onClick={() =>
                        void backendClient.runScheduleNow(s.id).then((res) => {
                          onFocusedTaskChange?.(res.task.id);
                          setStatusMessage(`Triggered scheduled run: ${s.name}`);
                          onNavigate('ai-research');
                        })
                      }
                    >
                      <Play size={10} />
                      <span>Run</span>
                    </button>
                    <button
                      type="button"
                      className="pill-btn"
                      style={{ height: 24, fontSize: 11 }}
                      onClick={() => void backendClient.toggleSchedule(s.id).then(loadSectionData)}
                    >
                      {s.enabled ? <Pause size={10} /> : <Play size={10} />}
                      <span>{s.enabled ? 'Pause' : 'Resume'}</span>
                    </button>
                    <button
                      type="button"
                      className="icon-btn"
                      style={{ width: 24, height: 24 }}
                      onClick={() => void backendClient.deleteSchedule(s.id).then(loadSectionData)}
                      title="Delete schedule"
                    >
                      <Trash2 size={11} />
                    </button>
                  </div>
                </div>
                <div className="task-meta">
                  <span>{s.instruction}</span>
                  {s.next_run_at && (
                    <span style={{ marginLeft: 'auto' }}>
                      Next: {new Date(s.next_run_at).toLocaleTimeString()}
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
