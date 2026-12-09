import type {
  AppRuntimeInfo,
  AttachmentItem,
  BookmarkItem,
  BrowserHistoryEntry,
  BrowserStorageStats,
  BrowserTabState,
  CachedPageEntry,
  PageInspectionResult,
  SearchEngineId,
  SearchHistoryEntry,
  TopSiteItem,
  UserPreferences,
  ViewportBounds,
} from '@shared/types/agentx';

export const NEWTAB_URL = 'agentx://newtab';

export const DEFAULT_PREFERENCES: UserPreferences = {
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

const LOCAL_PREFS_KEY = 'agentx.ui.preferences.v1';

export interface BrowserStatePayload {
  tabs: BrowserTabState[];
  activeTabId: string | null;
}

interface ElectronBridgeWindow extends Window {
  agentx?: {
    getRuntimeInfo: () => Promise<AppRuntimeInfo>;
    getPreferences: () => Promise<UserPreferences>;
    savePreferences: (prefs: UserPreferences) => Promise<UserPreferences>;
    pickAttachments: () => Promise<AttachmentItem[]>;
    getBrowserState: () => Promise<BrowserStatePayload>;
    onBrowserState: (listener: (payload: BrowserStatePayload) => void) => () => void;
    createTab: (url?: string, activate?: boolean) => Promise<BrowserTabState>;
    activateTab: (tabId: string) => Promise<void>;
    closeTab: (tabId: string) => Promise<void>;
    navigateTab: (tabId: string, rawInput: string) => Promise<BrowserTabState | null>;
    goBack: (tabId: string) => Promise<void>;
    goForward: (tabId: string) => Promise<void>;
    reloadOrStop: (tabId: string) => Promise<void>;
    setZoom: (tabId: string, factor: number) => Promise<number>;
    setViewportBounds: (bounds: ViewportBounds) => Promise<void>;
    inspectActivePage: () => Promise<PageInspectionResult | null>;
    captureActiveScreenshot: () => Promise<string | null>;
    getBookmarks: () => Promise<BookmarkItem[]>;
    toggleBookmark: (
      title: string,
      url: string,
      faviconUrl?: string | null
    ) => Promise<BookmarkItem[]>;
    toggleFavoriteBookmark: (bookmarkId: string) => Promise<BookmarkItem[]>;
    removeBookmark: (bookmarkId: string) => Promise<BookmarkItem[]>;
    getHistory: () => Promise<BrowserHistoryEntry[]>;
    clearHistory: () => Promise<void>;
    getTopSites: () => Promise<TopSiteItem[]>;
    getSearchHistory: () => Promise<SearchHistoryEntry[]>;
    clearSearchHistory: () => Promise<void>;
    getCachedPages: () => Promise<CachedPageEntry[]>;
    clearPageCache: () => Promise<void>;
    getStorageStats: () => Promise<BrowserStorageStats>;
    reopenClosedTab: () => Promise<BrowserTabState | null>;
    toggleFullscreen: () => Promise<boolean>;
  };
}

function getBridge() {
  return (window as ElectronBridgeWindow).agentx;
}

export function isElectronRuntime(): boolean {
  return Boolean(getBridge());
}

export async function fetchRuntimeInfo(): Promise<AppRuntimeInfo> {
  const bridge = getBridge();
  if (bridge) {
    return bridge.getRuntimeInfo();
  }
  return {
    appVersion: '0.1.0',
    electronVersion: 'Web Preview (Not Electron)',
    platform: navigator.platform,
    backendConnected: false,
    backendPhaseNote: 'Opened in external browser — run "npm run dev" for Electron Chromium',
  };
}

export async function loadPreferences(): Promise<UserPreferences> {
  const bridge = getBridge();
  if (bridge) {
    return bridge.getPreferences();
  }
  try {
    const raw = localStorage.getItem(LOCAL_PREFS_KEY);
    if (!raw) return { ...DEFAULT_PREFERENCES };
    const merged = { ...DEFAULT_PREFERENCES, ...JSON.parse(raw) };
    if (merged.profileName === 'Local Researcher') {
      merged.profileName = DEFAULT_PREFERENCES.profileName;
    }
    if (merged.aiModel === 'qwen/qwen2.5-72b-instruct') {
      merged.aiModel = DEFAULT_PREFERENCES.aiModel;
    }
    return merged;
  } catch {
    return { ...DEFAULT_PREFERENCES };
  }
}

export async function persistPreferences(prefs: UserPreferences): Promise<UserPreferences> {
  const bridge = getBridge();
  if (bridge) {
    return bridge.savePreferences(prefs);
  }
  localStorage.setItem(LOCAL_PREFS_KEY, JSON.stringify(prefs));
  return prefs;
}

export async function pickTaskAttachments(): Promise<AttachmentItem[]> {
  const bridge = getBridge();
  if (bridge) {
    return bridge.pickAttachments();
  }
  return [];
}

// Web-preview fallback store so UI controls still respond when opened outside Electron
function normalizeUrlForFallback(rawInput: string, searchEngine: SearchEngineId = 'duckduckgo'): string {
  const trimmed = rawInput.trim();
  if (!trimmed || trimmed === NEWTAB_URL) return NEWTAB_URL;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (!/\s/.test(trimmed)) {
    if (/^(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/i.test(trimmed)) return `http://${trimmed}`;
    if (/^[a-zA-Z0-9-]+(\.[a-zA-Z0-9-]+)+([:/?#].*)?$/.test(trimmed)) return `https://${trimmed}`;
  }
  const encoded = encodeURIComponent(trimmed);
  if (searchEngine === 'bing') return `https://www.bing.com/search?q=${encoded}`;
  if (searchEngine === 'google') return `https://www.google.com/search?q=${encoded}`;
  return `https://duckduckgo.com/?q=${encoded}`;
}

const webFallbackState: BrowserStatePayload = {
  tabs: [
    {
      id: 'web-preview-1',
      title: 'New Tab',
      url: NEWTAB_URL,
      faviconUrl: null,
      isLoading: false,
      canGoBack: false,
      canGoForward: false,
      zoomFactor: 1,
      engine: 'chromium',
      isNewTab: true,
      loadError: null,
    },
  ],
  activeTabId: 'web-preview-1',
};

let webBookmarks: BookmarkItem[] = [
  { id: 'bm-1', title: 'Wikipedia', url: 'https://www.wikipedia.org', createdAt: '' },
  { id: 'bm-2', title: 'GitHub', url: 'https://github.com', createdAt: '' },
  { id: 'bm-3', title: 'NVIDIA Docs', url: 'https://docs.nvidia.com/nim/', createdAt: '' },
];

const webListeners = new Set<(payload: BrowserStatePayload) => void>();

function emitWebFallback() {
  const snapshot: BrowserStatePayload = {
    tabs: webFallbackState.tabs.map((t) => ({ ...t })),
    activeTabId: webFallbackState.activeTabId,
  };
  for (const listener of webListeners) {
    listener(snapshot);
  }
}

export const browserBridge = {
  getState: async (): Promise<BrowserStatePayload> => {
    const bridge = getBridge();
    if (bridge) return bridge.getBrowserState();
    return {
      tabs: webFallbackState.tabs.map((t) => ({ ...t })),
      activeTabId: webFallbackState.activeTabId,
    };
  },
  subscribe: (listener: (payload: BrowserStatePayload) => void): (() => void) => {
    const bridge = getBridge();
    if (bridge) return bridge.onBrowserState(listener);
    webListeners.add(listener);
    return () => webListeners.delete(listener);
  },
  createTab: async (url = NEWTAB_URL, activate = true) => {
    const bridge = getBridge();
    if (bridge) return bridge.createTab(url, activate);
    const normalized = normalizeUrlForFallback(url);
    const isNewTab = normalized === NEWTAB_URL;
    const newTab: BrowserTabState = {
      id: `web-preview-${Date.now()}`,
      title: isNewTab ? 'New Tab' : normalized,
      url: normalized,
      faviconUrl: null,
      isLoading: false,
      canGoBack: false,
      canGoForward: false,
      zoomFactor: 1,
      engine: 'chromium',
      isNewTab,
      loadError: null,
    };
    webFallbackState.tabs.push(newTab);
    if (activate) webFallbackState.activeTabId = newTab.id;
    emitWebFallback();
    return newTab;
  },
  activateTab: async (tabId: string) => {
    const bridge = getBridge();
    if (bridge) {
      await bridge.activateTab(tabId);
      return;
    }
    webFallbackState.activeTabId = tabId;
    emitWebFallback();
  },
  closeTab: async (tabId: string) => {
    const bridge = getBridge();
    if (bridge) {
      await bridge.closeTab(tabId);
      return;
    }
    webFallbackState.tabs = webFallbackState.tabs.filter((t) => t.id !== tabId);
    if (webFallbackState.tabs.length === 0) {
      await browserBridge.createTab(NEWTAB_URL, true);
      return;
    }
    if (webFallbackState.activeTabId === tabId) {
      webFallbackState.activeTabId = webFallbackState.tabs[0].id;
    }
    emitWebFallback();
  },
  navigate: async (tabId: string, rawInput: string) => {
    const bridge = getBridge();
    if (bridge) return bridge.navigateTab(tabId, rawInput);
    const prefs = await loadPreferences();
    const targetUrl = normalizeUrlForFallback(rawInput, prefs.searchEngine);
    const isNewTab = targetUrl === NEWTAB_URL;
    webFallbackState.tabs = webFallbackState.tabs.map((t) =>
      t.id === tabId
        ? {
            ...t,
            url: targetUrl,
            title: isNewTab ? 'New Tab' : targetUrl,
            isNewTab,
            canGoBack: !isNewTab,
          }
        : t
    );
    emitWebFallback();
    return webFallbackState.tabs.find((t) => t.id === tabId) ?? null;
  },
  goBack: async (tabId: string) => {
    const bridge = getBridge();
    if (bridge) {
      await bridge.goBack(tabId);
      return;
    }
    await browserBridge.navigate(tabId, NEWTAB_URL);
  },
  goForward: async (tabId: string) => {
    const bridge = getBridge();
    if (bridge) await bridge.goForward(tabId);
  },
  reloadOrStop: async (tabId: string) => {
    const bridge = getBridge();
    if (bridge) await bridge.reloadOrStop(tabId);
  },
  setZoom: async (tabId: string, factor: number) => {
    const bridge = getBridge();
    if (bridge) return bridge.setZoom(tabId, factor);
    return factor;
  },
  setViewportBounds: async (bounds: ViewportBounds) => {
    const bridge = getBridge();
    if (bridge) await bridge.setViewportBounds(bounds);
  },
  inspectActivePage: async (): Promise<PageInspectionResult | null> => {
    const bridge = getBridge();
    if (bridge) return bridge.inspectActivePage();
    return null;
  },
  captureActiveScreenshot: async (): Promise<string | null> => {
    const bridge = getBridge();
    if (bridge) return bridge.captureActiveScreenshot();
    return null;
  },
  getBookmarks: async (): Promise<BookmarkItem[]> => {
    const bridge = getBridge();
    if (bridge) return bridge.getBookmarks();
    return webBookmarks;
  },
  toggleBookmark: async (
    title: string,
    url: string,
    faviconUrl: string | null = null
  ): Promise<BookmarkItem[]> => {
    const bridge = getBridge();
    if (bridge) return bridge.toggleBookmark(title, url, faviconUrl);
    const exists = webBookmarks.some((b) => b.url === url);
    webBookmarks = exists
      ? webBookmarks.filter((b) => b.url !== url)
      : [{ id: `bm-${Date.now()}`, title, url, isFavorite: true, createdAt: '' }, ...webBookmarks];
    return webBookmarks;
  },
  toggleFavoriteBookmark: async (bookmarkId: string): Promise<BookmarkItem[]> => {
    const bridge = getBridge();
    if (bridge) return bridge.toggleFavoriteBookmark(bookmarkId);
    webBookmarks = webBookmarks.map((b) =>
      b.id === bookmarkId ? { ...b, isFavorite: !(b.isFavorite ?? true) } : b
    );
    return webBookmarks;
  },
  removeBookmark: async (bookmarkId: string): Promise<BookmarkItem[]> => {
    const bridge = getBridge();
    if (bridge) return bridge.removeBookmark(bookmarkId);
    webBookmarks = webBookmarks.filter((b) => b.id !== bookmarkId);
    return webBookmarks;
  },
  getHistory: async (): Promise<BrowserHistoryEntry[]> => {
    const bridge = getBridge();
    if (bridge) return bridge.getHistory();
    return [];
  },
  clearHistory: async () => {
    const bridge = getBridge();
    if (bridge) await bridge.clearHistory();
  },
  getTopSites: async (): Promise<TopSiteItem[]> => {
    const bridge = getBridge();
    if (bridge) return bridge.getTopSites();
    return [];
  },
  getSearchHistory: async (): Promise<SearchHistoryEntry[]> => {
    const bridge = getBridge();
    if (bridge) return bridge.getSearchHistory();
    return [];
  },
  clearSearchHistory: async () => {
    const bridge = getBridge();
    if (bridge) await bridge.clearSearchHistory();
  },
  getCachedPages: async (): Promise<CachedPageEntry[]> => {
    const bridge = getBridge();
    if (bridge) return bridge.getCachedPages();
    return [];
  },
  clearPageCache: async () => {
    const bridge = getBridge();
    if (bridge) await bridge.clearPageCache();
  },
  getStorageStats: async (): Promise<BrowserStorageStats> => {
    const bridge = getBridge();
    if (bridge) return bridge.getStorageStats();
    return {
      historyCount: 0,
      bookmarksCount: webBookmarks.length,
      searchCount: 0,
      cachedPagesCount: 0,
      cacheSizeBytes: 0,
    };
  },
  reopenClosedTab: async () => {
    const bridge = getBridge();
    if (bridge) return bridge.reopenClosedTab();
    return null;
  },
  toggleFullscreen: async () => {
    const bridge = getBridge();
    if (bridge) return bridge.toggleFullscreen();
    return false;
  },
};
