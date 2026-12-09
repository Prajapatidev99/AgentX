import { app, BrowserWindow, dialog, ipcMain } from 'electron';
import fs from 'node:fs/promises';
import path from 'node:path';
import type {
  AIProviderId,
  AppRuntimeInfo,
  AttachmentItem,
  BookmarkItem,
  BrowserEngine,
  BrowserHistoryEntry,
  BrowserStorageStats,
  BrowserTabState,
  CachedPageEntry,
  PageInspectionResult,
  SearchEngineId,
  SearchHistoryEntry,
  ThemeMode,
  TopSiteItem,
  UserPreferences,
  ViewportBounds,
} from '../../../shared/types/agentx';
import type { BackendConnectionInfo, BackendSidecarManager } from '../backend/sidecar';
import type { BrowserTabManager } from '../browser/tabManager';

const DEFAULT_PREFERENCES: UserPreferences = {
  theme: 'dark',
  sidebarCollapsed: false,
  aiProvider: 'nvidia-nim',
  aiModel: 'nvidia/nemotron-3.5-lightning-30b-a3b',
  visionModel: 'nvidia/nemotron-3.5-super-vl-120b-a12b',
  aiBaseUrl: 'https://integrate.api.nvidia.com/v1',
  defaultBrowserEngine: 'chromium',
  searchEngine: 'duckduckgo',
  maxConcurrentBrowsers: 2,
  enableMemory: true,
  requireConfirmationForSensitiveActions: true,
  profileName: 'Dev',
  profileAvatar:
    'https://cdn.21st.dev/assets/mirror/21/21f93f62c6259f38aab8cbbb4dde803609ce3a2df8a02cfe0d216733dad96d5d.svg',
};

const VALID_THEMES: ReadonlySet<ThemeMode> = new Set(['dark', 'light']);
const VALID_PROVIDERS: ReadonlySet<AIProviderId> = new Set([
  'nvidia-nim',
  'gemini',
  'groq',
  'custom-openai',
]);
const VALID_ENGINES: ReadonlySet<BrowserEngine> = new Set(['chromium', 'firefox', 'webkit']);
const VALID_SEARCH_ENGINES: ReadonlySet<SearchEngineId> = new Set([
  'duckduckgo',
  'bing',
  'google',
]);

function getPreferencesPath(): string {
  return path.join(app.getPath('userData'), 'agentx-preferences.json');
}

function sanitizePreferences(raw: unknown): UserPreferences {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_PREFERENCES };
  }

  const input = raw as Record<string, unknown>;
  const theme = VALID_THEMES.has(input.theme as ThemeMode)
    ? (input.theme as ThemeMode)
    : DEFAULT_PREFERENCES.theme;

  const aiProvider = VALID_PROVIDERS.has(input.aiProvider as AIProviderId)
    ? (input.aiProvider as AIProviderId)
    : DEFAULT_PREFERENCES.aiProvider;

  const defaultBrowserEngine = VALID_ENGINES.has(input.defaultBrowserEngine as BrowserEngine)
    ? (input.defaultBrowserEngine as BrowserEngine)
    : DEFAULT_PREFERENCES.defaultBrowserEngine;

  const searchEngine = VALID_SEARCH_ENGINES.has(input.searchEngine as SearchEngineId)
    ? (input.searchEngine as SearchEngineId)
    : DEFAULT_PREFERENCES.searchEngine;

  const concurrencyRaw = Number(input.maxConcurrentBrowsers);
  const maxConcurrentBrowsers = Number.isFinite(concurrencyRaw)
    ? Math.min(8, Math.max(1, Math.round(concurrencyRaw)))
    : DEFAULT_PREFERENCES.maxConcurrentBrowsers;

  const LEGACY_MODELS = new Set(['qwen/qwen2.5-72b-instruct']);
  const rawAiModel =
    typeof input.aiModel === 'string' && input.aiModel.trim().length > 0
      ? input.aiModel.trim().slice(0, 120)
      : DEFAULT_PREFERENCES.aiModel;
  const aiModel = LEGACY_MODELS.has(rawAiModel) ? DEFAULT_PREFERENCES.aiModel : rawAiModel;

  const visionModel =
    typeof input.visionModel === 'string' && input.visionModel.trim().length > 0
      ? input.visionModel.trim().slice(0, 120)
      : DEFAULT_PREFERENCES.visionModel;

  const aiBaseUrl =
    typeof input.aiBaseUrl === 'string' && input.aiBaseUrl.trim().length > 0
      ? input.aiBaseUrl.trim().slice(0, 240)
      : DEFAULT_PREFERENCES.aiBaseUrl;

  const rawProfileName =
    typeof input.profileName === 'string' && input.profileName.trim().length > 0
      ? input.profileName.trim().slice(0, 60)
      : DEFAULT_PREFERENCES.profileName;
  const profileName =
    rawProfileName === 'Local Researcher' ? DEFAULT_PREFERENCES.profileName : rawProfileName;

  const profileAvatar =
    typeof input.profileAvatar === 'string' &&
    (input.profileAvatar === '' || /^https:\/\//i.test(input.profileAvatar))
      ? input.profileAvatar.slice(0, 320)
      : DEFAULT_PREFERENCES.profileAvatar;

  return {
    theme,
    sidebarCollapsed: Boolean(input.sidebarCollapsed),
    aiProvider,
    aiModel,
    visionModel,
    aiBaseUrl,
    defaultBrowserEngine,
    searchEngine,
    maxConcurrentBrowsers,
    enableMemory:
      typeof input.enableMemory === 'boolean'
        ? input.enableMemory
        : DEFAULT_PREFERENCES.enableMemory,
    requireConfirmationForSensitiveActions:
      typeof input.requireConfirmationForSensitiveActions === 'boolean'
        ? input.requireConfirmationForSensitiveActions
        : DEFAULT_PREFERENCES.requireConfirmationForSensitiveActions,
    profileName,
    profileAvatar,
  };
}

async function readPreferences(): Promise<UserPreferences> {
  try {
    const content = await fs.readFile(getPreferencesPath(), 'utf-8');
    return sanitizePreferences(JSON.parse(content));
  } catch {
    return { ...DEFAULT_PREFERENCES };
  }
}

async function writePreferences(prefs: unknown): Promise<UserPreferences> {
  const sanitized = sanitizePreferences(prefs);
  const targetPath = getPreferencesPath();
  await fs.mkdir(path.dirname(targetPath), { recursive: true });
  await fs.writeFile(targetPath, JSON.stringify(sanitized, null, 2), 'utf-8');
  return sanitized;
}

export function registerIpcHandlers(
  mainWindow: BrowserWindow,
  tabManager: BrowserTabManager,
  backendSidecar: BackendSidecarManager
): void {
  ipcMain.handle('agentx:get-runtime-info', async (): Promise<AppRuntimeInfo> => {
    const connected = await backendSidecar.checkHealth(800);
    const info = backendSidecar.getConnectionInfo();
    return {
      appVersion: app.getVersion(),
      electronVersion: process.versions.electron,
      platform: process.platform,
      backendConnected: connected,
      backendPhaseNote: connected
        ? `Connected (${info.baseUrl})`
        : info.error || 'Starting AgentX service...',
    };
  });

  ipcMain.handle('agentx:get-backend-connection', async (): Promise<BackendConnectionInfo> => {
    await backendSidecar.checkHealth(800);
    return backendSidecar.getConnectionInfo();
  });

  ipcMain.handle('agentx:get-preferences', async (): Promise<UserPreferences> => {
    const prefs = await readPreferences();
    tabManager.setSearchEngine(prefs.searchEngine);
    return prefs;
  });

  ipcMain.handle(
    'agentx:save-preferences',
    async (_event, prefs: unknown): Promise<UserPreferences> => {
      const saved = await writePreferences(prefs);
      tabManager.setSearchEngine(saved.searchEngine);
      return saved;
    }
  );

  ipcMain.handle('agentx:pick-attachments', async (event): Promise<AttachmentItem[]> => {
    const ownerWindow = BrowserWindow.fromWebContents(event.sender);
    const dialogOptions: Electron.OpenDialogOptions = {
      title: 'Attach context files for AgentX task',
      properties: ['openFile', 'multiSelections'],
      filters: [
        { name: 'Documents & Data', extensions: ['txt', 'md', 'csv', 'json', 'pdf', 'xlsx'] },
        { name: 'All Files', extensions: ['*'] },
      ],
    };
    const result = ownerWindow
      ? await dialog.showOpenDialog(ownerWindow, dialogOptions)
      : await dialog.showOpenDialog(dialogOptions);

    if (result.canceled || result.filePaths.length === 0) {
      return [];
    }

    const attachments: AttachmentItem[] = [];
    for (const filePath of result.filePaths) {
      try {
        const stats = await fs.stat(filePath);
        attachments.push({
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          name: path.basename(filePath),
          path: filePath,
          sizeBytes: stats.size,
        });
      } catch {
        // Skip unreadable entries safely
      }
    }
    return attachments;
  });

  // Browser Workspace IPC (Phase 2)
  ipcMain.handle(
    'agentx:browser-get-state',
    (): { tabs: BrowserTabState[]; activeTabId: string | null } => {
      return {
        tabs: tabManager.getTabs(),
        activeTabId: tabManager.getActiveTabId(),
      };
    }
  );

  ipcMain.handle(
    'agentx:browser-create-tab',
    (_event, url?: string, activate = true): BrowserTabState => {
      return tabManager.createTab(typeof url === 'string' ? url : undefined, Boolean(activate));
    }
  );

  ipcMain.handle('agentx:browser-activate-tab', (_event, tabId: string): void => {
    if (typeof tabId === 'string') tabManager.activateTab(tabId);
  });

  ipcMain.handle('agentx:browser-close-tab', (_event, tabId: string): void => {
    if (typeof tabId === 'string') tabManager.closeTab(tabId);
  });

  ipcMain.handle(
    'agentx:browser-navigate',
    (_event, tabId: string, rawInput: string): BrowserTabState | null => {
      if (typeof tabId !== 'string' || typeof rawInput !== 'string') return null;
      return tabManager.navigate(tabId, rawInput);
    }
  );

  ipcMain.handle('agentx:browser-back', (_event, tabId: string): void => {
    if (typeof tabId === 'string') tabManager.goBack(tabId);
  });

  ipcMain.handle('agentx:browser-forward', (_event, tabId: string): void => {
    if (typeof tabId === 'string') tabManager.goForward(tabId);
  });

  ipcMain.handle('agentx:browser-reload-or-stop', (_event, tabId: string): void => {
    if (typeof tabId === 'string') tabManager.reloadOrStop(tabId);
  });

  ipcMain.handle('agentx:browser-set-zoom', (_event, tabId: string, factor: number): number => {
    if (typeof tabId !== 'string') return 1;
    return tabManager.setZoom(tabId, Number(factor));
  });

  ipcMain.handle('agentx:browser-set-bounds', (_event, bounds: ViewportBounds): void => {
    if (bounds && typeof bounds === 'object') {
      tabManager.setViewportBounds(bounds);
    }
  });

  ipcMain.handle(
    'agentx:browser-inspect-page',
    async (): Promise<PageInspectionResult | null> => {
      return tabManager.inspectActivePage();
    }
  );

  ipcMain.handle('agentx:browser-capture-screenshot', async (): Promise<string | null> => {
    return tabManager.captureActiveTabScreenshot();
  });

  ipcMain.handle('agentx:browser-get-bookmarks', async (): Promise<BookmarkItem[]> => {
    return tabManager.getBookmarks();
  });

  ipcMain.handle(
    'agentx:browser-toggle-bookmark',
    async (_event, title: string, url: string, faviconUrl?: string | null): Promise<BookmarkItem[]> => {
      if (typeof title !== 'string' || typeof url !== 'string') {
        return tabManager.getBookmarks();
      }
      return tabManager.toggleBookmark(title, url, faviconUrl ?? null);
    }
  );

  ipcMain.handle(
    'agentx:browser-toggle-favorite-bookmark',
    async (_event, bookmarkId: string): Promise<BookmarkItem[]> => {
      if (typeof bookmarkId !== 'string') return tabManager.getBookmarks();
      return tabManager.toggleFavoriteBookmark(bookmarkId);
    }
  );

  ipcMain.handle(
    'agentx:browser-remove-bookmark',
    async (_event, bookmarkId: string): Promise<BookmarkItem[]> => {
      if (typeof bookmarkId !== 'string') return tabManager.getBookmarks();
      return tabManager.removeBookmark(bookmarkId);
    }
  );

  ipcMain.handle('agentx:browser-get-history', async (): Promise<BrowserHistoryEntry[]> => {
    return tabManager.getHistory();
  });

  ipcMain.handle('agentx:browser-clear-history', async (): Promise<void> => {
    await tabManager.clearHistory();
  });

  ipcMain.handle('agentx:browser-get-top-sites', async (): Promise<TopSiteItem[]> => {
    return tabManager.getTopSites();
  });

  ipcMain.handle('agentx:browser-get-search-history', async (): Promise<SearchHistoryEntry[]> => {
    return tabManager.getSearchHistory();
  });

  ipcMain.handle('agentx:browser-clear-search-history', async (): Promise<void> => {
    await tabManager.clearSearchHistory();
  });

  ipcMain.handle('agentx:browser-get-cached-pages', async (): Promise<CachedPageEntry[]> => {
    return tabManager.getCachedPages();
  });

  ipcMain.handle('agentx:browser-clear-page-cache', async (): Promise<void> => {
    await tabManager.clearPageCache();
  });

  ipcMain.handle('agentx:browser-get-storage-stats', async (): Promise<BrowserStorageStats> => {
    return tabManager.getStorageStats();
  });

  ipcMain.handle('agentx:browser-reopen-closed-tab', (): BrowserTabState | null => {
    return tabManager.reopenClosedTab();
  });

  ipcMain.handle('agentx:toggle-fullscreen', (): boolean => {
    if (mainWindow.isDestroyed()) return false;
    const next = !mainWindow.isFullScreen();
    mainWindow.setFullScreen(next);
    return next;
  });
}
