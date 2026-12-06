import { contextBridge, ipcRenderer } from 'electron';
import type {
  AppRuntimeInfo,
  AttachmentItem,
  BookmarkItem,
  BrowserHistoryEntry,
  BrowserStorageStats,
  BrowserTabState,
  CachedPageEntry,
  PageInspectionResult,
  SearchHistoryEntry,
  TopSiteItem,
  UserPreferences,
  ViewportBounds,
} from '../../shared/types/agentx';

export interface BrowserStatePayload {
  tabs: BrowserTabState[];
  activeTabId: string | null;
}

export interface BackendConnectionPayload {
  baseUrl: string;
  token: string;
  managedByElectron: boolean;
  running: boolean;
  error: string | null;
}

export interface AgentXBridge {
  getRuntimeInfo: () => Promise<AppRuntimeInfo>;
  getBackendConnection: () => Promise<BackendConnectionPayload>;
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
  toggleBookmark: (title: string, url: string, faviconUrl?: string | null) => Promise<BookmarkItem[]>;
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
}

const bridge: AgentXBridge = {
  getRuntimeInfo: () => ipcRenderer.invoke('agentx:get-runtime-info'),
  getBackendConnection: () => ipcRenderer.invoke('agentx:get-backend-connection'),
  getPreferences: () => ipcRenderer.invoke('agentx:get-preferences'),
  savePreferences: (prefs) => ipcRenderer.invoke('agentx:save-preferences', prefs),
  pickAttachments: () => ipcRenderer.invoke('agentx:pick-attachments'),
  getBrowserState: () => ipcRenderer.invoke('agentx:browser-get-state'),
  onBrowserState: (listener) => {
    const handler = (_event: Electron.IpcRendererEvent, payload: BrowserStatePayload) => {
      listener(payload);
    };
    ipcRenderer.on('agentx:browser-state', handler);
    return () => ipcRenderer.removeListener('agentx:browser-state', handler);
  },
  createTab: (url, activate = true) => ipcRenderer.invoke('agentx:browser-create-tab', url, activate),
  activateTab: (tabId) => ipcRenderer.invoke('agentx:browser-activate-tab', tabId),
  closeTab: (tabId) => ipcRenderer.invoke('agentx:browser-close-tab', tabId),
  navigateTab: (tabId, rawInput) => ipcRenderer.invoke('agentx:browser-navigate', tabId, rawInput),
  goBack: (tabId) => ipcRenderer.invoke('agentx:browser-back', tabId),
  goForward: (tabId) => ipcRenderer.invoke('agentx:browser-forward', tabId),
  reloadOrStop: (tabId) => ipcRenderer.invoke('agentx:browser-reload-or-stop', tabId),
  setZoom: (tabId, factor) => ipcRenderer.invoke('agentx:browser-set-zoom', tabId, factor),
  setViewportBounds: (bounds) => ipcRenderer.invoke('agentx:browser-set-bounds', bounds),
  inspectActivePage: () => ipcRenderer.invoke('agentx:browser-inspect-page'),
  captureActiveScreenshot: () => ipcRenderer.invoke('agentx:browser-capture-screenshot'),
  getBookmarks: () => ipcRenderer.invoke('agentx:browser-get-bookmarks'),
  toggleBookmark: (title, url, faviconUrl) =>
    ipcRenderer.invoke('agentx:browser-toggle-bookmark', title, url, faviconUrl),
  toggleFavoriteBookmark: (bookmarkId) =>
    ipcRenderer.invoke('agentx:browser-toggle-favorite-bookmark', bookmarkId),
  removeBookmark: (bookmarkId) => ipcRenderer.invoke('agentx:browser-remove-bookmark', bookmarkId),
  getHistory: () => ipcRenderer.invoke('agentx:browser-get-history'),
  clearHistory: () => ipcRenderer.invoke('agentx:browser-clear-history'),
  getTopSites: () => ipcRenderer.invoke('agentx:browser-get-top-sites'),
  getSearchHistory: () => ipcRenderer.invoke('agentx:browser-get-search-history'),
  clearSearchHistory: () => ipcRenderer.invoke('agentx:browser-clear-search-history'),
  getCachedPages: () => ipcRenderer.invoke('agentx:browser-get-cached-pages'),
  clearPageCache: () => ipcRenderer.invoke('agentx:browser-clear-page-cache'),
  getStorageStats: () => ipcRenderer.invoke('agentx:browser-get-storage-stats'),
  reopenClosedTab: () => ipcRenderer.invoke('agentx:browser-reopen-closed-tab'),
  toggleFullscreen: () => ipcRenderer.invoke('agentx:toggle-fullscreen'),
};

contextBridge.exposeInMainWorld('agentx', bridge);
