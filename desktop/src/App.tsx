import React, { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence } from 'motion/react';
import type {
  AgentActivityState,
  AppRuntimeInfo,
  AttachmentItem,
  BookmarkItem,
  BrowserEngine,
  BrowserHistoryEntry,
  BrowserStorageStats,
  BrowserTabState,
  NavSectionId,
  PreviewTask,
  SearchHistoryEntry,
  TopSiteItem,
  UserPreferences,
  ViewportBounds,
} from '@shared/types/agentx';
import {
  browserBridge,
  DEFAULT_PREFERENCES,
  fetchRuntimeInfo,
  isElectronRuntime,
  loadPreferences,
  NEWTAB_URL,
  persistPreferences,
  pickTaskAttachments,
} from '@/services/desktopBridge';
import {
  backendClient,
  BackendOfflineError,
  connectTaskEventsWebSocket,
  type BackendTask,
} from '@/services/backendClient';
import {
  INITIAL_ACTIVITY_STATE,
} from '@/services/samplePreviewData';
import { Sidebar } from '@/components/Sidebar/Sidebar';
import { BrowserBar } from '@/components/Browser/BrowserBar';
import { BrowserWorkspace } from '@/components/Browser/BrowserWorkspace';

const DashboardView = lazy(() =>
  import('@/components/Dashboard/DashboardView').then((m) => ({ default: m.DashboardView }))
);
const ActivityPanel = lazy(() =>
  import('@/components/Agent/ActivityPanel').then((m) => ({ default: m.ActivityPanel }))
);
const SettingsView = lazy(() =>
  import('@/components/Settings/SettingsView').then((m) => ({ default: m.SettingsView }))
);
const PhasedModuleView = lazy(() =>
  import('@/components/Common/PhasedModuleView').then((m) => ({ default: m.PhasedModuleView }))
);

export const App: React.FC = () => {
  const [activeSection, setActiveSection] = useState<NavSectionId>('browser-workspace');
  const [preferences, setPreferences] = useState<UserPreferences>(DEFAULT_PREFERENCES);
  const [runtimeInfo, setRuntimeInfo] = useState<AppRuntimeInfo>({
    appVersion: '0.1.0',
    electronVersion: 'Loading...',
    platform: 'windows',
    backendConnected: false,
    backendPhaseNote: 'Ready',
  });

  // Browser Workspace State
  const [tabs, setTabs] = useState<BrowserTabState[]>([]);
  const [activeTabId, setActiveTabId] = useState<string | null>(null);
  const [bookmarks, setBookmarks] = useState<BookmarkItem[]>([]);
  const [topSites, setTopSites] = useState<TopSiteItem[]>([]);
  const [searchHistory, setSearchHistory] = useState<SearchHistoryEntry[]>([]);
  const [browserHistory, setBrowserHistory] = useState<BrowserHistoryEntry[]>([]);
  const [storageStats, setStorageStats] = useState<BrowserStorageStats>({
    historyCount: 0,
    bookmarksCount: 0,
    searchCount: 0,
    cachedPagesCount: 0,
    cacheSizeBytes: 0,
  });
  const [omniboxDropdownOpen, setOmniboxDropdownOpen] = useState(false);

  // Agent & Task Preview State
  const [showActivityPanel, setShowActivityPanel] = useState(false);
  const [promptText, setPromptText] = useState('');
  const [selectedEngine, setSelectedEngine] = useState<BrowserEngine>('chromium');
  const [attachments, setAttachments] = useState<AttachmentItem[]>([]);
  const [tasks, setTasks] = useState<PreviewTask[]>([]);
  const [backendTasks, setBackendTasks] = useState<BackendTask[]>([]);
  const [activity, setActivity] = useState<AgentActivityState>(INITIAL_ACTIVITY_STATE);

  const promptInputRef = useRef<HTMLTextAreaElement | null>(null);
  const addressInputRef = useRef<HTMLInputElement | null>(null);
  const simulationTimersRef = useRef<number[]>([]);
  const tabsRef = useRef<BrowserTabState[]>([]);
  const activeRunCancelledRef = useRef(false);
  const activeBackendTaskIdRef = useRef<string | null>(null);
  const [focusedBackendTaskId, setFocusedBackendTaskId] = useState<string | null>(null);

  useEffect(() => {
    tabsRef.current = tabs;
  }, [tabs]);

  const refreshBrowserStores = useCallback(async () => {
    const [savedBookmarks, top, searches, hist, stats] = await Promise.all([
      browserBridge.getBookmarks(),
      browserBridge.getTopSites(),
      browserBridge.getSearchHistory(),
      browserBridge.getHistory(),
      browserBridge.getStorageStats(),
    ]);
    setBookmarks(savedBookmarks);
    setTopSites(top);
    setSearchHistory(searches);
    setBrowserHistory(hist);
    setStorageStats(stats);
  }, []);

  useEffect(() => {
    void (async () => {
      const [loadedPrefs, info, browserState] = await Promise.all([
        loadPreferences(),
        fetchRuntimeInfo(),
        browserBridge.getState(),
      ]);
      setPreferences(loadedPrefs);
      setSelectedEngine(loadedPrefs.defaultBrowserEngine);
      setRuntimeInfo(info);
      setTabs(browserState.tabs);
      setActiveTabId(browserState.activeTabId);
      await refreshBrowserStores();
    })();

    const unsubscribe = browserBridge.subscribe((payload) => {
      setTabs(payload.tabs);
      setActiveTabId(payload.activeTabId);
      void refreshBrowserStores();
    });

    // Load backend tasks & runtime status shortly after sidecar startup
    const refreshBackendState = async () => {
      try {
        const [info, list] = await Promise.all([
          fetchRuntimeInfo(),
          backendClient.listTasks().catch(() => ({ items: [] as BackendTask[] })),
        ]);
        setRuntimeInfo(info);
        if (list.items.length > 0) {
          setBackendTasks(list.items);
        }
      } catch {
        // ignore startup race
      }
    };

    const backendRefreshTimer = window.setTimeout(() => {
      void refreshBackendState();
    }, 1800);

    return () => {
      unsubscribe();
      window.clearTimeout(backendRefreshTimer);
    };
  }, [refreshBrowserStores]);

  const applyTaskToActivity = useCallback((task: BackendTask, statusLabelOverride?: string) => {
    const planSteps =
      task.plan?.steps && task.plan.steps.length > 0
        ? task.plan.steps.map((st, idx) => ({
            id: `plan-${idx}`,
            label: st.step,
            status:
              task.status === 'Completed'
                ? ('completed' as const)
                : idx === 0 && task.status === 'Running'
                  ? ('completed' as const)
                  : task.status === 'Running'
                    ? ('in_progress' as const)
                    : ('pending' as const),
            detail: st.detail,
          }))
        : [
            {
              id: 'p1',
              label: 'Create structured task plan',
              status: task.status === 'Planning' ? ('in_progress' as const) : ('completed' as const),
            },
            {
              id: 'p2',
              label: 'Search and visit multiple web sources',
              status:
                task.status === 'Completed'
                  ? ('completed' as const)
                  : task.visited_urls.length > 0
                    ? ('in_progress' as const)
                    : ('pending' as const),
            },
            {
              id: 'p3',
              label: 'Extract, compare, and verify findings',
              status: task.status === 'Completed' ? ('completed' as const) : ('pending' as const),
            },
          ];

    const progress =
      task.status === 'Completed' || task.status === 'Failed' || task.status === 'Cancelled'
        ? 100
        : task.status === 'Planning'
          ? 25
          : task.visited_urls.length > 0
            ? 75
            : 50;

    const isTerminal =
      task.status === 'Completed' ||
      task.status === 'Failed' ||
      task.status === 'Cancelled' ||
      task.status === 'Waiting for User';

    const extractedPreview: Array<{ label: string; value: string }> = [];
    if (task.result?.summary) {
      extractedPreview.push({ label: 'Answer Summary', value: task.result.summary });
    }
    if (task.result?.products && task.result.products.length > 0) {
      for (const prod of task.result.products.slice(0, 4)) {
        extractedPreview.push({
          label: prod.name,
          value: `${prod.price || 'See page'} • ${prod.source || prod.url}`,
        });
      }
    }
    if (task.result?.comparison?.rows && task.result.comparison.rows.length > 0) {
      extractedPreview.push({
        label: 'Comparison Ready',
        value: `${task.result.comparison.rows.length} item(s) compared across ${task.result.sources.length} verified source(s).`,
      });
    }
    if (task.result?.key_findings && task.result.key_findings.length > 0) {
      extractedPreview.push({
        label: 'Key Takeaways',
        value: task.result.key_findings
          .slice(0, 3)
          .map((f, i) => `${i + 1}. ${f}`)
          .join('\n'),
      });
    }
    if (task.result?.conclusion) {
      extractedPreview.push({ label: 'Recommendation', value: task.result.conclusion });
    }
    if (task.error_message) {
      extractedPreview.push({ label: 'Error', value: task.error_message });
    }

    setActivity({
      taskId: task.id,
      taskTitle: task.instruction,
      statusLabel: statusLabelOverride || task.status,
      isRunning: !isTerminal,
      isPreviewSimulation: false,
      currentBrowser: `${task.engine.toUpperCase()} • Live Browser`,
      websitesVisited: task.visited_urls,
      steps: planSteps,
      extractedItems: extractedPreview,
      progressPercent: progress,
    });

    return isTerminal;
  }, []);

  useEffect(() => {
    if (!isElectronRuntime()) return;

    return connectTaskEventsWebSocket((evt) => {
      if (evt.type === 'task_plan') {
        setBackendTasks((prev) =>
          prev.map((t) => (t.id === evt.task_id ? { ...t, plan: evt.plan, status: evt.status } : t))
        );
      } else if (evt.type === 'task_status') {
        setBackendTasks((prev) =>
          prev.map((t) => (t.id === evt.task_id ? { ...t, status: evt.status } : t))
        );
      } else if (evt.type === 'task_visit') {
        setBackendTasks((prev) =>
          prev.map((t) =>
            t.id === evt.task_id && !t.visited_urls.includes(evt.url)
              ? { ...t, visited_urls: [...t.visited_urls, evt.url] }
              : t
          )
        );
      } else if (evt.type === 'task_completed') {
        setBackendTasks((prev) =>
          prev.map((t) =>
            t.id === evt.task_id ? { ...t, status: evt.status, result: evt.result } : t
          )
        );
      } else if (evt.type === 'task_failed') {
        setBackendTasks((prev) =>
          prev.map((t) =>
            t.id === evt.task_id ? { ...t, status: evt.status, error_message: evt.error } : t
          )
        );
      }

      if (evt.task_id !== activeBackendTaskIdRef.current) return;

      if (evt.type === 'task_log') {
        setActivity((prev) => ({ ...prev, statusLabel: evt.message }));
      } else if (evt.type === 'task_visit') {
        setActivity((prev) => ({
          ...prev,
          websitesVisited: prev.websitesVisited.includes(evt.url)
            ? prev.websitesVisited
            : [...prev.websitesVisited, evt.url],
          progressPercent: Math.max(prev.progressPercent, 65),
        }));
      } else if (evt.type === 'task_plan' && evt.plan?.steps?.length) {
        setActivity((prev) => ({
          ...prev,
          progressPercent: Math.max(prev.progressPercent, 35),
          steps: evt.plan!.steps.map((st, idx) => ({
            id: `plan-${idx}`,
            label: st.step,
            status: idx === 0 ? 'in_progress' : 'pending',
            detail: st.detail,
          })),
        }));
      } else if (evt.type === 'task_completed' || evt.type === 'task_failed') {
        void backendClient.getTask(evt.task_id).then(({ task, logs }) => {
          setBackendTasks((prev) =>
            prev.some((t) => t.id === task.id)
              ? prev.map((t) => (t.id === task.id ? task : t))
              : [task, ...prev]
          );
          const latestLog = logs.length > 0 ? logs[logs.length - 1].message : task.status;
          applyTaskToActivity(task, latestLog);
        });
      }
    });
  }, [applyTaskToActivity]);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', preferences.theme);
  }, [preferences.theme]);

  const clearSimulationTimers = () => {
    for (const timer of simulationTimersRef.current) {
      window.clearTimeout(timer);
    }
    simulationTimersRef.current = [];
  };

  useEffect(() => {
    return () => clearSimulationTimers();
  }, []);

  const activeTab = tabs.find((t) => t.id === activeTabId) ?? tabs[0] ?? null;
  const isBrowserViewActive = activeSection === 'browser-workspace';

  // Ensure WebContentsView hides immediately when switching away from Browser Workspace
  useEffect(() => {
    if (!isBrowserViewActive) {
      void browserBridge.setViewportBounds({ x: 0, y: 0, width: 0, height: 0, visible: false });
    }
  }, [isBrowserViewActive]);

  // Global Chrome keyboard shortcuts (Ctrl+T, Ctrl+W, Ctrl+L, Ctrl+R)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      const key = e.key.toLowerCase();
      if (key === 't' && e.shiftKey) {
        e.preventDefault();
        setActiveSection('browser-workspace');
        void browserBridge.reopenClosedTab();
      } else if (key === 't') {
        e.preventDefault();
        setActiveSection('browser-workspace');
        void browserBridge.createTab(NEWTAB_URL, true);
      } else if (key === 'w' && activeTab) {
        e.preventDefault();
        void browserBridge.closeTab(activeTab.id);
      } else if (key === 'l') {
        e.preventDefault();
        setActiveSection('browser-workspace');
        addressInputRef.current?.focus();
        addressInputRef.current?.select();
      } else if (key === 'r' && activeTab && !activeTab.isNewTab) {
        e.preventDefault();
        void browserBridge.reloadOrStop(activeTab.id);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeTab]);

  const updatePreferences = async (next: UserPreferences) => {
    const saved = await persistPreferences(next);
    setPreferences(saved);
    setSelectedEngine(saved.defaultBrowserEngine);
  };

  const handleToggleTheme = () => {
    const nextTheme = preferences.theme === 'dark' ? 'light' : 'dark';
    void updatePreferences({ ...preferences, theme: nextTheme });
  };

  const handleToggleSidebar = () => {
    void updatePreferences({
      ...preferences,
      sidebarCollapsed: !preferences.sidebarCollapsed,
    });
  };

  const handleNewTab = () => {
    setActiveSection('browser-workspace');
    void browserBridge.createTab(NEWTAB_URL, true);
    window.setTimeout(() => promptInputRef.current?.focus(), 60);
  };

  const handleSelectTab = (tabId: string) => {
    setActiveSection('browser-workspace');
    void browserBridge.activateTab(tabId);
  };

  const handleCloseTab = (tabId: string) => {
    void browserBridge.closeTab(tabId);
  };

  const handleNavigate = (rawInput: string) => {
    setActiveSection('browser-workspace');
    if (activeTab) {
      void browserBridge.navigate(activeTab.id, rawInput);
    } else {
      void browserBridge.createTab(rawInput, true);
    }
  };

  const handleOpenUrlInNewTab = (url: string) => {
    setActiveSection('browser-workspace');
    void browserBridge.createTab(url, true);
  };

  const handleToggleBookmark = async () => {
    if (!activeTab || activeTab.isNewTab) return;
    const updated = await browserBridge.toggleBookmark(
      activeTab.title,
      activeTab.url,
      activeTab.faviconUrl
    );
    setBookmarks(updated);
    await refreshBrowserStores();
  };

  const handleAdjustZoom = (delta: number) => {
    if (!activeTab) return;
    void browserBridge.setZoom(activeTab.id, (activeTab.zoomFactor || 1) + delta);
  };

  const handleResetZoom = () => {
    if (!activeTab) return;
    void browserBridge.setZoom(activeTab.id, 1);
  };

  const handleUpdateViewportBounds = useCallback((bounds: ViewportBounds) => {
    void browserBridge.setViewportBounds(bounds);
  }, []);

  const handlePickAttachments = async () => {
    const picked = await pickTaskAttachments();
    if (picked.length > 0) {
      setAttachments((prev) => [...prev, ...picked]);
    }
  };

  const handleAddFallbackAttachments = (files: AttachmentItem[]) => {
    setAttachments((prev) => [...prev, ...files]);
  };

  const handleRemoveAttachment = (id: string) => {
    setAttachments((prev) => prev.filter((item) => item.id !== id));
  };

  const handleStopTask = () => {
    activeRunCancelledRef.current = true;
    clearSimulationTimers();
    if (activeBackendTaskIdRef.current) {
      void backendClient.cancelTask(activeBackendTaskIdRef.current);
      activeBackendTaskIdRef.current = null;
    }
    setActivity((prev) => ({
      ...prev,
      isRunning: false,
      statusLabel: 'Stopped by user',
    }));
  };

  const handleRunPreviewTask = async () => {
    const trimmed = promptText.trim();
    if (!trimmed) return;

    activeRunCancelledRef.current = false;
    activeBackendTaskIdRef.current = null;
    clearSimulationTimers();
    const localTaskId = `task-${Date.now()}`;
    const hasElectron = isElectronRuntime();

    const newTask: PreviewTask = {
      id: localTaskId,
      instruction: trimmed,
      status: 'Running',
      engine: selectedEngine,
      createdAt: 'Just now',
      durationLabel: 'Running',
      sitesVisited: 0,
      summary: hasElectron
        ? 'Searching websites and gathering results...'
        : 'Web preview only — launch Electron desktop for live browsing.',
      isSamplePreview: true,
    };

    setTasks((prev) => [newTask, ...prev]);

    if (!hasElectron) {
      setActivity({
        taskId: localTaskId,
        taskTitle: trimmed,
        statusLabel: 'Desktop App required for live multi-site browsing',
        isRunning: false,
        isPreviewSimulation: true,
        currentBrowser: 'External Web Browser',
        websitesVisited: [],
        steps: [
          { id: 'w1', label: 'Opened in external browser preview', status: 'completed' },
          {
            id: 'w2',
            label: 'Launch AgentX Desktop for integrated web browsing',
            status: 'pending',
          },
        ],
        extractedItems: [
          {
            label: 'Desktop Required',
            value: 'Launch AgentX Desktop to run live multi-website searches.',
          },
        ],
        progressPercent: 100,
      });
      return;
    }

    const startedAt = Date.now();
    try {
      setActivity({
        taskId: localTaskId,
        taskTitle: trimmed,
        statusLabel: 'Searching websites...',
        isRunning: true,
        isPreviewSimulation: false,
        currentBrowser: `${selectedEngine.toUpperCase()} • Live Browser`,
        websitesVisited: [],
        steps: [
          { id: 'p1', label: 'Create structured task plan via AI Planner', status: 'in_progress' },
          { id: 'p2', label: 'Search and visit multiple web sources', status: 'pending' },
          { id: 'p3', label: 'Extract, compare, and verify findings', status: 'pending' },
        ],
        extractedItems: [],
        progressPercent: 15,
      });

      const created = await backendClient.createTask({
        instruction: trimmed,
        engine: selectedEngine,
        provider_id: preferences.aiProvider,
        model: preferences.aiModel,
        base_url: preferences.aiBaseUrl,
        save_to_memory: preferences.enableMemory,
      });

      const backendTaskId = created.task.id;
      activeBackendTaskIdRef.current = backendTaskId;
      setFocusedBackendTaskId(backendTaskId);
      setBackendTasks((prev) => [created.task, ...prev.filter((t) => t.id !== backendTaskId)]);

      // Poll real backend task progress as resilient backup alongside WebSocket events
      while (!activeRunCancelledRef.current) {
        await new Promise((r) => setTimeout(r, 1500));
        if (activeRunCancelledRef.current) return;

        const { task, logs } = await backendClient.getTask(backendTaskId);
        setBackendTasks((prev) =>
          prev.some((t) => t.id === task.id)
            ? prev.map((t) => (t.id === task.id ? task : t))
            : [task, ...prev]
        );
        const latestLog = logs.length > 0 ? logs[logs.length - 1].message : task.status;
        const isTerminal = applyTaskToActivity(task, latestLog);

        if (isTerminal) {
          activeBackendTaskIdRef.current = null;
          setTasks((prev) =>
            prev.map((item) =>
              item.id === localTaskId
                ? {
                    ...item,
                    status: task.status as PreviewTask['status'],
                    durationLabel: `${Math.max(1, Math.round((Date.now() - startedAt) / 1000))}s`,
                    sitesVisited: task.visited_urls.length,
                    summary:
                      task.result?.summary ||
                      task.error_message ||
                      `Finished with status: ${task.status}`,
                  }
                : item
            )
          );
          if (task.status === 'Completed' && activeSection === 'browser-workspace') {
            setActiveSection('ai-research');
          }
          return;
        }
      }
      return;
    } catch (err) {
      if (!(err instanceof BackendOfflineError)) {
        const message = err instanceof Error ? err.message : 'Backend task request failed.';
        setActivity((prev) => ({
          ...prev,
          isRunning: false,
          statusLabel: `Error: ${message}`,
          extractedItems: [{ label: 'Backend Error', value: message }],
          progressPercent: 100,
        }));
        setTasks((prev) =>
          prev.map((item) =>
            item.id === localTaskId
              ? { ...item, status: 'Failed', summary: message }
              : item
          )
        );
        return;
      }
      // Only fall back to Phase 2 single-tab Chromium search when FastAPI backend is offline
    }

    // Fallback: Phase 2 live browser tab flow when FastAPI backend is unavailable
    setActiveSection('browser-workspace');
    setActivity({
      taskId: localTaskId,
      taskTitle: trimmed,
      statusLabel: 'Opening search / URL in Chromium tab...',
      isRunning: true,
      isPreviewSimulation: false,
      currentBrowser: 'Chromium (WebContentsView)',
      websitesVisited: [],
      steps: [
        { id: 's1', label: 'Navigate Chromium tab to search / target URL', status: 'in_progress' },
        { id: 's2', label: 'Wait for page load completion', status: 'pending' },
        { id: 's3', label: 'Extract visible headings, links, prices, and contacts', status: 'pending' },
      ],
      extractedItems: [],
      progressPercent: 25,
    });

    const targetTab = activeTab
      ? await browserBridge.navigate(activeTab.id, trimmed)
      : await browserBridge.createTab(trimmed, true);

    const watchTabId = targetTab?.id ?? activeTab?.id;

    // Poll local Electron tab state briefly until page stops loading (up to 10s)
    const fallbackStartedAt = Date.now();
    while (Date.now() - fallbackStartedAt < 10000) {
      if (activeRunCancelledRef.current) return;
      await new Promise((r) => setTimeout(r, 350));
      const latest = tabsRef.current.find((t) => t.id === watchTabId);
      if (latest && !latest.isLoading && !latest.isNewTab) {
        break;
      }
    }

    if (activeRunCancelledRef.current) return;

    const loadedTab = tabsRef.current.find((t) => t.id === watchTabId);
    if (loadedTab?.loadError) {
      setActivity((prev) => ({
        ...prev,
        isRunning: false,
        statusLabel: `Failed to load page: ${loadedTab.loadError}`,
        websitesVisited: loadedTab.url ? [loadedTab.url] : [],
        progressPercent: 100,
      }));
      return;
    }

    setActivity((prev) => ({
      ...prev,
      statusLabel: 'Extracting visible DOM content...',
      websitesVisited: loadedTab?.url ? [loadedTab.url] : [],
      steps: [
        { id: 's1', label: 'Navigate Chromium tab to search / target URL', status: 'completed' },
        { id: 's2', label: 'Wait for page load completion', status: 'completed' },
        { id: 's3', label: 'Extract visible headings, links, prices, and contacts', status: 'in_progress' },
      ],
      progressPercent: 75,
    }));

    const inspected = await browserBridge.inspectActivePage();
    if (activeRunCancelledRef.current) return;

    const extracted: Array<{ label: string; value: string }> = inspected
      ? [
          { label: 'Page Title', value: inspected.title || 'Untitled' },
          {
            label: 'Page Metrics',
            value: `${inspected.wordCount} visible words • ${inspected.linksCount} links`,
          },
          ...(inspected.headings.length > 0
            ? [{ label: 'Top Headings', value: inspected.headings.slice(0, 4).join(' | ') }]
            : []),
          ...(inspected.priceMentions.length > 0
            ? [{ label: 'Prices Detected', value: inspected.priceMentions.join(', ') }]
            : []),
          ...(inspected.emailsFound.length > 0 || inspected.phonesFound.length > 0
            ? [
                {
                  label: 'Contacts Detected',
                  value: [...inspected.emailsFound, ...inspected.phonesFound].join(', '),
                },
              ]
            : []),
          {
            label: 'Visible Text Snippet',
            value: inspected.snippet || 'No visible text extracted.',
          },
        ]
      : [
          {
            label: 'Extraction Status',
            value: 'Page loaded, but no visible text could be inspected yet.',
          },
        ];

    const finalUrl = inspected?.url || loadedTab?.url || '';

    setActivity((prev) => ({
      ...prev,
      statusLabel: 'Loaded webpage and extracted visible highlights',
      isRunning: false,
      websitesVisited: finalUrl ? [finalUrl] : prev.websitesVisited,
      steps: [
        { id: 's1', label: 'Navigate Chromium tab to search / target URL', status: 'completed' },
        { id: 's2', label: 'Wait for page load completion', status: 'completed' },
        { id: 's3', label: 'Extract visible headings, links, prices, and contacts', status: 'completed' },
      ],
      extractedItems: extracted,
      progressPercent: 100,
    }));

    setTasks((prev) =>
      prev.map((item) =>
        item.id === localTaskId
          ? {
              ...item,
              status: 'Completed',
              durationLabel: `${Math.max(1, Math.round((Date.now() - fallbackStartedAt) / 1000))}s`,
              sitesVisited: finalUrl ? 1 : 0,
              summary: inspected?.title
                ? `Loaded "${inspected.title}" (${inspected.wordCount} words extracted).`
                : 'Page loaded in Chromium.',
            }
          : item
      )
    );
  };

  const handleInspectTask = (task: PreviewTask) => {
    clearSimulationTimers();
    setShowActivityPanel(true);
    setActivity({
      taskId: task.id,
      taskTitle: task.instruction,
      statusLabel: `${task.status} • ${task.createdAt}`,
      isRunning: false,
      isPreviewSimulation: true,
      currentBrowser: `${task.engine.toUpperCase()} (Preview record)`,
      websitesVisited:
        task.sitesVisited > 0
          ? Array.from({ length: task.sitesVisited }, (_, idx) => `preview-source-${idx + 1}.example`)
          : [],
      steps: [
        { id: 'i1', label: 'Instruction validated', status: 'completed' },
        { id: 'i2', label: `Executed preview plan (${task.engine})`, status: 'completed' },
        { id: 'i3', label: task.summary, status: 'completed' },
      ],
      extractedItems: [{ label: 'Preview Summary', value: task.summary }],
      progressPercent: task.status === 'Completed' ? 100 : 60,
    });
  };

  const handleDeleteTask = (taskId: string) => {
    setTasks((prev) => prev.filter((item) => item.id !== taskId));
  };

  const handleDeleteBackendTask = (taskId: string) => {
    void backendClient.deleteTask(taskId).then(() => {
      setBackendTasks((prev) => prev.filter((item) => item.id !== taskId));
      setFocusedBackendTaskId((prev) => (prev === taskId ? null : prev));
    });
  };

  const handleResumeBackendTask = (taskId: string) => {
    void backendClient.resumeTask(taskId).then(async () => {
      const { task } = await backendClient.getTask(taskId);
      setBackendTasks((prev) => prev.map((item) => (item.id === taskId ? task : item)));
    });
  };

  const shellClasses = [
    'app-shell',
    preferences.sidebarCollapsed ? 'sidebar-collapsed' : '',
    showActivityPanel ? '' : 'activity-hidden',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div className={shellClasses}>
      <Sidebar
        activeSection={activeSection}
        onSelectSection={setActiveSection}
        onNewTask={handleNewTab}
        preferences={preferences}
        onToggleCollapse={handleToggleSidebar}
        backendConnected={runtimeInfo.backendConnected}
      />

      <main className="workspace-pane">
        <BrowserBar
          tabs={tabs}
          activeTab={activeTab}
          isBrowserViewActive={isBrowserViewActive}
          bookmarks={bookmarks}
          searchHistory={searchHistory}
          browserHistory={browserHistory}
          searchEngine={preferences.searchEngine}
          theme={preferences.theme}
          showActivityPanel={showActivityPanel}
          addressInputRef={addressInputRef}
          onOmniboxDropdownChange={setOmniboxDropdownOpen}
          onSelectTab={handleSelectTab}
          onCreateTab={(url) => void browserBridge.createTab(url ?? NEWTAB_URL, true)}
          onCloseTab={handleCloseTab}
          onNavigate={handleNavigate}
          onBack={() => activeTab && void browserBridge.goBack(activeTab.id)}
          onForward={() => activeTab && void browserBridge.goForward(activeTab.id)}
          onReloadOrStop={() => activeTab && void browserBridge.reloadOrStop(activeTab.id)}
          onHome={() => handleNavigate(NEWTAB_URL)}
          onToggleBookmark={() => void handleToggleBookmark()}
          onAdjustZoom={handleAdjustZoom}
          onResetZoom={handleResetZoom}
          onToggleFullscreen={() => void browserBridge.toggleFullscreen()}
          onToggleTheme={handleToggleTheme}
          onToggleActivityPanel={() => setShowActivityPanel((prev) => !prev)}
        />

        {isBrowserViewActive ? (
          <BrowserWorkspace
            activeTab={activeTab}
            isVisible={isBrowserViewActive}
            omniboxDropdownOpen={omniboxDropdownOpen}
            bookmarks={bookmarks}
            topSites={topSites}
            searchHistory={searchHistory}
            storageStats={storageStats}
            promptText={promptText}
            onPromptChange={setPromptText}
            selectedEngine={selectedEngine}
            onSelectEngine={setSelectedEngine}
            attachments={attachments}
            onPickAttachments={handlePickAttachments}
            onRemoveAttachment={handleRemoveAttachment}
            onRunTaskPreview={handleRunPreviewTask}
            isSimulating={activity.isRunning}
            onNavigateUrl={handleNavigate}
            onOpenHistoryManager={() => setActiveSection('task-history')}
            onReload={() => activeTab && void browserBridge.reloadOrStop(activeTab.id)}
            onUpdateViewportBounds={handleUpdateViewportBounds}
            promptInputRef={promptInputRef}
          />
        ) : (
          <div className="workspace-scroll" key={activeSection}>
            <Suspense
              fallback={
                <div className="workspace-container">
                  <div className="alert-banner">Loading workspace...</div>
                </div>
              }
            >
              {activeSection === 'dashboard' && (
                <DashboardView
                  promptText={promptText}
                  onPromptChange={setPromptText}
                  selectedEngine={selectedEngine}
                  onSelectEngine={setSelectedEngine}
                  attachments={attachments}
                  onPickAttachments={handlePickAttachments}
                  onAddFallbackAttachments={handleAddFallbackAttachments}
                  onRemoveAttachment={handleRemoveAttachment}
                  onSubmitTask={handleRunPreviewTask}
                  isSimulating={activity.isRunning}
                  activity={activity}
                  backendTasks={backendTasks}
                  focusedBackendTaskId={focusedBackendTaskId}
                  onSelectBackendTask={setFocusedBackendTaskId}
                  onDeleteBackendTask={handleDeleteBackendTask}
                  onResumeBackendTask={handleResumeBackendTask}
                  onOpenUrlInBrowser={handleOpenUrlInNewTab}
                  preferences={preferences}
                  promptInputRef={promptInputRef}
                />
              )}

              {activeSection === 'settings' && (
                <SettingsView preferences={preferences} onSavePreferences={updatePreferences} />
              )}

              {activeSection !== 'dashboard' && activeSection !== 'settings' && (
                <PhasedModuleView
                  section={activeSection}
                  preferences={preferences}
                  tasks={tasks}
                  bookmarks={bookmarks}
                  focusedTaskId={focusedBackendTaskId}
                  onFocusedTaskChange={setFocusedBackendTaskId}
                  onRefreshBrowserStores={refreshBrowserStores}
                  onInspectTask={handleInspectTask}
                  onDeleteTask={handleDeleteTask}
                  onOpenUrlInBrowser={handleOpenUrlInNewTab}
                  onNavigate={setActiveSection}
                />
              )}
            </Suspense>
          </div>
        )}
      </main>

      <AnimatePresence initial={false}>
        {showActivityPanel && (
          <Suspense fallback={null}>
            <ActivityPanel
              key="ai-activity-panel"
              activity={activity}
              activeTab={activeTab}
              preferences={preferences}
              onInspectActivePage={browserBridge.inspectActivePage}
              onCaptureActiveScreenshot={browserBridge.captureActiveScreenshot}
              onOpenUrlInBrowser={handleOpenUrlInNewTab}
              onOpenFullReport={() => setActiveSection('ai-research')}
              onStopTask={handleStopTask}
            />
          </Suspense>
        )}
      </AnimatePresence>
    </div>
  );
};

export default App;
