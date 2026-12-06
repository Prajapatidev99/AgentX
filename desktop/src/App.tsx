import React, { useCallback, useEffect, useRef, useState } from 'react';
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
  INITIAL_ACTIVITY_STATE,
  SAMPLE_RECENT_TASKS,
} from '@/services/samplePreviewData';
import { Sidebar } from '@/components/Sidebar/Sidebar';
import { BrowserBar } from '@/components/Browser/BrowserBar';
import { BrowserWorkspace } from '@/components/Browser/BrowserWorkspace';
import { DashboardView } from '@/components/Dashboard/DashboardView';
import { ActivityPanel } from '@/components/Agent/ActivityPanel';
import { SettingsView } from '@/components/Settings/SettingsView';
import { PhasedModuleView } from '@/components/Common/PhasedModuleView';

export const App: React.FC = () => {
  const [activeSection, setActiveSection] = useState<NavSectionId>('browser-workspace');
  const [preferences, setPreferences] = useState<UserPreferences>(DEFAULT_PREFERENCES);
  const [runtimeInfo, setRuntimeInfo] = useState<AppRuntimeInfo>({
    appVersion: '0.1.0',
    electronVersion: 'Loading...',
    platform: 'windows',
    backendConnected: false,
    backendPhaseNote: 'Phase 2 Browser Workspace (FastAPI backend connects in Phase 3)',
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
  const [showActivityPanel, setShowActivityPanel] = useState(true);
  const [promptText, setPromptText] = useState('');
  const [selectedEngine, setSelectedEngine] = useState<BrowserEngine>('chromium');
  const [attachments, setAttachments] = useState<AttachmentItem[]>([]);
  const [tasks, setTasks] = useState<PreviewTask[]>(SAMPLE_RECENT_TASKS);
  const [activity, setActivity] = useState<AgentActivityState>(INITIAL_ACTIVITY_STATE);

  const promptInputRef = useRef<HTMLTextAreaElement | null>(null);
  const addressInputRef = useRef<HTMLInputElement | null>(null);
  const simulationTimersRef = useRef<number[]>([]);
  const tabsRef = useRef<BrowserTabState[]>([]);
  const activeRunCancelledRef = useRef(false);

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

    // Re-check FastAPI sidecar readiness shortly after startup
    const backendRefreshTimer = window.setTimeout(() => {
      void fetchRuntimeInfo().then(setRuntimeInfo);
    }, 2500);

    return () => {
      unsubscribe();
      window.clearTimeout(backendRefreshTimer);
    };
  }, [refreshBrowserStores]);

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
    clearSimulationTimers();
    const taskId = `task-${Date.now()}`;
    const hasElectron = isElectronRuntime();

    const newTask: PreviewTask = {
      id: taskId,
      instruction: trimmed,
      status: 'Running',
      engine: selectedEngine,
      createdAt: 'Just now',
      durationLabel: 'Running',
      sitesVisited: 0,
      summary: hasElectron
        ? 'Searching in Chromium and extracting visible page data...'
        : 'Web preview only — launch Electron desktop for live Chromium extraction.',
      isSamplePreview: true,
    };

    setTasks((prev) => [newTask, ...prev]);
    setShowActivityPanel(true);

    if (!hasElectron) {
      setActivity({
        taskId,
        taskTitle: trimmed,
        statusLabel: 'Web Preview Mode — Electron Desktop required for live Chromium',
        isRunning: false,
        isPreviewSimulation: true,
        currentBrowser: 'External Web Browser (No WebContentsView)',
        websitesVisited: [],
        steps: [
          { id: 'w1', label: 'Opened in external browser preview', status: 'completed' },
          {
            id: 'w2',
            label: 'Run "npm run dev" in d:\\AgentX\\desktop to launch Electron Chromium',
            status: 'pending',
          },
        ],
        extractedItems: [
          {
            label: 'Action Required',
            value: 'Stop vite-only server and start AgentX with "npm run dev" so Chromium tabs can load.',
          },
        ],
        progressPercent: 100,
      });
      return;
    }

    // Real Phase 2 live browser flow: open query/URL in Chromium tab and inspect loaded DOM
    setActiveSection('browser-workspace');
    setActivity({
      taskId,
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
    const startedAt = Date.now();
    while (Date.now() - startedAt < 10000) {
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
      statusLabel: 'Loaded page and extracted visible data (LLM synthesis connects in Phase 4)',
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
        item.id === taskId
          ? {
              ...item,
              status: 'Completed',
              durationLabel: `${Math.max(1, Math.round((Date.now() - startedAt) / 1000))}s`,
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
                tasks={tasks}
                onInspectTask={handleInspectTask}
                onDeleteTask={handleDeleteTask}
                preferences={preferences}
                runtimeInfo={runtimeInfo}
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
                onRefreshBrowserStores={refreshBrowserStores}
                onInspectTask={handleInspectTask}
                onDeleteTask={handleDeleteTask}
                onOpenUrlInBrowser={handleOpenUrlInNewTab}
                onNavigate={setActiveSection}
              />
            )}
          </div>
        )}
      </main>

      {showActivityPanel && (
        <ActivityPanel
          activity={activity}
          activeTab={activeTab}
          preferences={preferences}
          onInspectActivePage={browserBridge.inspectActivePage}
          onCaptureActiveScreenshot={browserBridge.captureActiveScreenshot}
          onStopTask={handleStopTask}
        />
      )}
    </div>
  );
};

export default App;
