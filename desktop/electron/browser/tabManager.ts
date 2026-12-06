import { app, BrowserWindow, session, WebContentsView } from 'electron';
import fs from 'node:fs/promises';
import path from 'node:path';
import type {
  BookmarkItem,
  BrowserHistoryEntry,
  BrowserStorageStats,
  BrowserTabState,
  CachedPageEntry,
  PageInspectionResult,
  SearchEngineId,
  SearchHistoryEntry,
  TopSiteItem,
  ViewportBounds,
} from '../../../shared/types/agentx';

export const NEWTAB_URL = 'agentx://newtab';
const BROWSER_PARTITION = 'persist:agentx-browser';

interface ManagedTab {
  state: BrowserTabState;
  view: WebContentsView | null;
}

const DEFAULT_BOOKMARKS: BookmarkItem[] = [
  {
    id: 'bm-default-1',
    title: 'Wikipedia',
    url: 'https://www.wikipedia.org',
    isFavorite: true,
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'bm-default-2',
    title: 'GitHub',
    url: 'https://github.com',
    isFavorite: true,
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'bm-default-3',
    title: 'NVIDIA NIM Docs',
    url: 'https://docs.nvidia.com/nim/',
    isFavorite: true,
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'bm-default-4',
    title: 'Google',
    url: 'https://www.google.com',
    isFavorite: true,
    createdAt: '2026-01-01T00:00:00.000Z',
  },
];

export class BrowserTabManager {
  private readonly win: BrowserWindow;
  private readonly tabs = new Map<string, ManagedTab>();
  private tabOrder: string[] = [];
  private activeTabId: string | null = null;
  private closedTabUrls: string[] = [];
  private searchEngine: SearchEngineId = 'duckduckgo';
  private viewportBounds: ViewportBounds = { x: 0, y: 0, width: 0, height: 0, visible: false };
  private emitTimer: NodeJS.Timeout | null = null;

  constructor(win: BrowserWindow) {
    this.win = win;
    this.configureBrowserSession();
    this.createTab(NEWTAB_URL, true);
    void this.restoreSavedSessionTabs();
  }

  private configureBrowserSession(): void {
    const browserSession = session.fromPartition(BROWSER_PARTITION);
    browserSession.setPermissionRequestHandler((_webContents, permission, callback) => {
      const allowed = new Set(['fullscreen', 'clipboard-sanitized-write']);
      callback(allowed.has(permission));
    });
  }

  private getStorePath(filename: string): string {
    return path.join(app.getPath('userData'), filename);
  }

  private async readJsonFile<T>(filename: string, fallback: T): Promise<T> {
    try {
      const raw = await fs.readFile(this.getStorePath(filename), 'utf-8');
      return JSON.parse(raw) as T;
    } catch {
      return fallback;
    }
  }

  private async writeJsonFile(filename: string, data: unknown): Promise<void> {
    const target = this.getStorePath(filename);
    await fs.mkdir(path.dirname(target), { recursive: true });
    await fs.writeFile(target, JSON.stringify(data, null, 2), 'utf-8');
  }

  private async restoreSavedSessionTabs(): Promise<void> {
    const saved = await this.readJsonFile<{ urls?: string[] }>('agentx-session-tabs.json', {});
    const urls = Array.isArray(saved.urls)
      ? saved.urls.filter((u) => typeof u === 'string' && /^https?:\/\//i.test(u)).slice(0, 6)
      : [];
    if (urls.length === 0) return;

    // Keep New Tab open as the first tab and restore prior web tabs in background
    for (const url of urls) {
      this.createTab(url, false);
    }
  }

  private async persistSessionTabs(): Promise<void> {
    const urls = this.getTabs()
      .filter((t) => !t.isNewTab && /^https?:\/\//i.test(t.url))
      .map((t) => t.url)
      .slice(0, 10);
    await this.writeJsonFile('agentx-session-tabs.json', { urls });
  }

  public setSearchEngine(engine: SearchEngineId): void {
    this.searchEngine = engine;
  }

  public isSearchQueryInput(rawInput: string): boolean {
    const trimmed = rawInput.trim();
    if (!trimmed || trimmed === NEWTAB_URL || /^https?:\/\//i.test(trimmed)) return false;
    if (!/\s/.test(trimmed)) {
      if (/^(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/i.test(trimmed)) return false;
      if (/^[a-zA-Z0-9-]+(\.[a-zA-Z0-9-]+)+([:/?#].*)?$/.test(trimmed)) return false;
    }
    return true;
  }

  public normalizeAddressInput(rawInput: string): string {
    const trimmed = rawInput.trim();
    if (!trimmed || trimmed === NEWTAB_URL) {
      return NEWTAB_URL;
    }

    if (/^https?:\/\//i.test(trimmed)) {
      return trimmed;
    }

    if (!/\s/.test(trimmed)) {
      if (/^(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/i.test(trimmed)) {
        return `http://${trimmed}`;
      }
      if (/^[a-zA-Z0-9-]+(\.[a-zA-Z0-9-]+)+([:/?#].*)?$/.test(trimmed)) {
        return `https://${trimmed}`;
      }
    }

    const encoded = encodeURIComponent(trimmed);
    switch (this.searchEngine) {
      case 'bing':
        return `https://www.bing.com/search?q=${encoded}`;
      case 'google':
        return `https://www.google.com/search?q=${encoded}`;
      case 'duckduckgo':
      default:
        return `https://duckduckgo.com/?q=${encoded}`;
    }
  }

  private scheduleEmit(): void {
    if (this.emitTimer) return;
    this.emitTimer = setTimeout(() => {
      this.emitTimer = null;
      this.emitState();
    }, 30);
  }

  public emitState(): void {
    if (this.win.isDestroyed()) return;
    this.win.webContents.send('agentx:browser-state', {
      tabs: this.getTabs(),
      activeTabId: this.activeTabId,
    });
  }

  public getTabs(): BrowserTabState[] {
    return this.tabOrder
      .map((id) => this.tabs.get(id)?.state)
      .filter((item): item is BrowserTabState => Boolean(item));
  }

  public getActiveTabId(): string | null {
    return this.activeTabId;
  }

  public createTab(rawUrl: string = NEWTAB_URL, activate = true): BrowserTabState {
    const id = `tab-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const isQuery = this.isSearchQueryInput(rawUrl);
    const normalized = this.normalizeAddressInput(rawUrl);
    const isNewTab = normalized === NEWTAB_URL;

    if (isQuery && !isNewTab) {
      void this.recordSearchQuery(rawUrl.trim(), normalized);
    }

    const state: BrowserTabState = {
      id,
      title: isNewTab ? 'New Tab' : normalized,
      url: normalized,
      faviconUrl: null,
      isLoading: !isNewTab,
      canGoBack: false,
      canGoForward: false,
      zoomFactor: 1,
      engine: 'chromium',
      isNewTab,
      loadError: null,
    };

    const managed: ManagedTab = { state, view: null };
    this.tabs.set(id, managed);
    this.tabOrder.push(id);

    if (!isNewTab) {
      this.attachWebView(managed, normalized);
      void this.persistSessionTabs();
    }

    if (activate) {
      this.activateTab(id);
    } else {
      this.emitState();
    }

    return state;
  }

  private attachWebView(managed: ManagedTab, targetUrl: string): void {
    if (managed.view) return;

    const view = new WebContentsView({
      webPreferences: {
        partition: BROWSER_PARTITION,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        webSecurity: true,
        allowRunningInsecureContent: false,
      },
    });

    managed.view = view;
    this.win.contentView.addChildView(view);
    view.setVisible(false);

    const wc = view.webContents;

    wc.setWindowOpenHandler(({ url }) => {
      if (url.startsWith('https://') || url.startsWith('http://')) {
        this.createTab(url, true);
      }
      return { action: 'deny' };
    });

    wc.on('will-navigate', (event, url) => {
      if (!url.startsWith('https://') && !url.startsWith('http://')) {
        event.preventDefault();
      }
    });

    wc.on('did-start-loading', () => {
      managed.state.isLoading = true;
      managed.state.loadError = null;
      this.scheduleEmit();
    });

    wc.on('did-stop-loading', () => {
      managed.state.isLoading = false;
      this.syncNavigationFlags(managed);
      this.scheduleEmit();
      void this.cacheTabPageSnapshot(managed);
    });

    wc.on('did-fail-load', (_event, errorCode, errorDescription, validatedURL, isMainFrame) => {
      if (!isMainFrame || errorCode === -3) return;
      managed.state.isLoading = false;
      managed.state.loadError = `${errorDescription} (${errorCode}) — ${validatedURL}`;
      this.syncNavigationFlags(managed);
      this.scheduleEmit();
    });

    wc.on('page-title-updated', (_event, title) => {
      managed.state.title = title || managed.state.url;
      this.scheduleEmit();
    });

    wc.on('page-favicon-updated', (_event, favicons) => {
      managed.state.faviconUrl = favicons[0] ?? null;
      this.scheduleEmit();
    });

    const onNavigated = (url: string) => {
      managed.state.url = url;
      managed.state.isNewTab = false;
      this.syncNavigationFlags(managed);
      void this.recordHistory(managed.state.title || url, url, managed.state.faviconUrl);
      void this.persistSessionTabs();
      this.scheduleEmit();
    };

    wc.on('did-navigate', (_event, url) => onNavigated(url));
    wc.on('did-navigate-in-page', (_event, url, isMainFrame) => {
      if (isMainFrame) onNavigated(url);
    });

    void wc.loadURL(targetUrl).catch(() => {
      // Handled via did-fail-load
    });
  }

  private syncNavigationFlags(managed: ManagedTab): void {
    const wc = managed.view?.webContents;
    if (!wc || wc.isDestroyed()) return;
    managed.state.canGoBack = wc.navigationHistory.canGoBack();
    managed.state.canGoForward = wc.navigationHistory.canGoForward();
    managed.state.zoomFactor = Number(wc.getZoomFactor().toFixed(2));
  }

  public activateTab(tabId: string): void {
    if (!this.tabs.has(tabId)) return;
    this.activeTabId = tabId;
    this.applyViewportBounds();
    this.emitState();
  }

  public closeTab(tabId: string): void {
    const managed = this.tabs.get(tabId);
    if (!managed) return;

    if (!managed.state.isNewTab && /^https?:\/\//i.test(managed.state.url)) {
      this.closedTabUrls.unshift(managed.state.url);
      this.closedTabUrls = this.closedTabUrls.slice(0, 15);
    }

    if (managed.view) {
      try {
        this.win.contentView.removeChildView(managed.view);
        managed.view.webContents.close();
      } catch {
        // Ignore teardown errors
      }
    }

    const idx = this.tabOrder.indexOf(tabId);
    this.tabs.delete(tabId);
    this.tabOrder = this.tabOrder.filter((id) => id !== tabId);

    if (this.tabOrder.length === 0) {
      this.createTab(NEWTAB_URL, true);
      void this.persistSessionTabs();
      return;
    }

    if (this.activeTabId === tabId) {
      const nextIdx = Math.min(idx, this.tabOrder.length - 1);
      this.activeTabId = this.tabOrder[Math.max(0, nextIdx)];
    }

    void this.persistSessionTabs();
    this.applyViewportBounds();
    this.emitState();
  }

  public reopenClosedTab(): BrowserTabState | null {
    const lastUrl = this.closedTabUrls.shift();
    if (!lastUrl) return null;
    return this.createTab(lastUrl, true);
  }

  public navigate(tabId: string, rawInput: string): BrowserTabState | null {
    const managed = this.tabs.get(tabId);
    if (!managed) return null;

    const isQuery = this.isSearchQueryInput(rawInput);
    const targetUrl = this.normalizeAddressInput(rawInput);

    if (isQuery && targetUrl !== NEWTAB_URL) {
      void this.recordSearchQuery(rawInput.trim(), targetUrl);
    }

    if (targetUrl === NEWTAB_URL) {
      if (managed.view) {
        try {
          this.win.contentView.removeChildView(managed.view);
          managed.view.webContents.close();
        } catch {
          // Ignore
        }
        managed.view = null;
      }
      managed.state = {
        ...managed.state,
        title: 'New Tab',
        url: NEWTAB_URL,
        faviconUrl: null,
        isLoading: false,
        canGoBack: false,
        canGoForward: false,
        isNewTab: true,
        loadError: null,
      };
      void this.persistSessionTabs();
      this.applyViewportBounds();
      this.emitState();
      return managed.state;
    }

    managed.state.url = targetUrl;
    managed.state.isNewTab = false;
    managed.state.loadError = null;
    managed.state.isLoading = true;

    if (!managed.view) {
      this.attachWebView(managed, targetUrl);
    } else {
      void managed.view.webContents.loadURL(targetUrl).catch(() => {
        // Handled via did-fail-load
      });
    }

    void this.persistSessionTabs();
    this.applyViewportBounds();
    this.emitState();
    return managed.state;
  }

  public goBack(tabId: string): void {
    const wc = this.tabs.get(tabId)?.view?.webContents;
    if (wc && !wc.isDestroyed() && wc.navigationHistory.canGoBack()) {
      wc.navigationHistory.goBack();
    }
  }

  public goForward(tabId: string): void {
    const wc = this.tabs.get(tabId)?.view?.webContents;
    if (wc && !wc.isDestroyed() && wc.navigationHistory.canGoForward()) {
      wc.navigationHistory.goForward();
    }
  }

  public reloadOrStop(tabId: string): void {
    const managed = this.tabs.get(tabId);
    const wc = managed?.view?.webContents;
    if (!managed || !wc || wc.isDestroyed()) return;

    if (managed.state.isLoading) {
      wc.stop();
      managed.state.isLoading = false;
      this.emitState();
    } else {
      wc.reload();
    }
  }

  public setZoom(tabId: string, factor: number): number {
    const managed = this.tabs.get(tabId);
    if (!managed) return 1;
    const clamped = Math.min(2.5, Math.max(0.5, Number(factor.toFixed(2))));
    managed.state.zoomFactor = clamped;
    if (managed.view && !managed.view.webContents.isDestroyed()) {
      managed.view.webContents.setZoomFactor(clamped);
    }
    this.emitState();
    return clamped;
  }

  public setViewportBounds(bounds: ViewportBounds): void {
    this.viewportBounds = bounds;
    this.applyViewportBounds();
  }

  private applyViewportBounds(): void {
    if (this.win.isDestroyed()) return;
    const { x, y, width, height, visible } = this.viewportBounds;
    const safeWidth = Math.max(0, Math.round(width));
    const safeHeight = Math.max(0, Math.round(height));

    for (const [id, managed] of this.tabs.entries()) {
      if (!managed.view) continue;
      const shouldShow =
        visible &&
        id === this.activeTabId &&
        !managed.state.isNewTab &&
        !managed.state.loadError &&
        safeWidth > 10 &&
        safeHeight > 10;

      if (shouldShow) {
        managed.view.setBounds({
          x: Math.round(x),
          y: Math.round(y),
          width: safeWidth,
          height: safeHeight,
        });
        managed.view.setVisible(true);
      } else {
        managed.view.setVisible(false);
      }
    }
  }

  public async inspectActivePage(): Promise<PageInspectionResult | null> {
    if (!this.activeTabId) return null;
    const managed = this.tabs.get(this.activeTabId);
    const wc = managed?.view?.webContents;
    if (!managed || !wc || wc.isDestroyed() || managed.state.isNewTab) {
      return null;
    }

    const result = await wc.executeJavaScript(`(() => {
      const title = document.title || '';
      const url = location.href;
      const headings = Array.from(document.querySelectorAll('h1, h2, h3'))
        .map(el => (el.innerText || '').trim())
        .filter(Boolean)
        .slice(0, 8);
      const linksCount = document.querySelectorAll('a[href]').length;
      const bodyText = (document.body && document.body.innerText ? document.body.innerText : '').replace(/\\s+/g, ' ').trim();
      const words = bodyText ? bodyText.split(' ') : [];
      const emails = Array.from(new Set(bodyText.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\\.[a-zA-Z]{2,}/g) || [])).slice(0, 6);
      const phones = Array.from(new Set(bodyText.match(/(?:\\+\\d{1,3}[\\s.-]|\\(\\d{2,4}\\)[\\s.-]?)\\d{3,5}[\\s.-]?\\d{3,5}/g) || [])).slice(0, 5);
      const prices = Array.from(new Set(bodyText.match(/(?:₹|\\$|€|£)\\s?[0-9][0-9,]*(?:\\.\\d{1,2})?/g) || [])).slice(0, 8);
      return {
        url,
        title,
        headings,
        linksCount,
        wordCount: words.length,
        snippet: bodyText.slice(0, 420),
        emailsFound: emails,
        phonesFound: phones,
        priceMentions: prices
      };
    })()`);

    return result as PageInspectionResult;
  }

  public async captureActiveTabScreenshot(): Promise<string | null> {
    if (!this.activeTabId) return null;
    const managed = this.tabs.get(this.activeTabId);
    const wc = managed?.view?.webContents;
    if (!managed || !wc || wc.isDestroyed() || managed.state.isNewTab) {
      return null;
    }
    try {
      const image = await wc.capturePage();
      if (image.isEmpty()) return null;
      return image.toDataURL();
    } catch {
      return null;
    }
  }

  // Bookmarks & Favorites
  public async getBookmarks(): Promise<BookmarkItem[]> {
    const parsed = await this.readJsonFile<BookmarkItem[] | null>('agentx-bookmarks.json', null);
    if (Array.isArray(parsed)) return parsed;
    return DEFAULT_BOOKMARKS;
  }

  public async toggleBookmark(
    title: string,
    url: string,
    faviconUrl: string | null = null
  ): Promise<BookmarkItem[]> {
    const current = await this.getBookmarks();
    const exists = current.some((b) => b.url === url);
    const next = exists
      ? current.filter((b) => b.url !== url)
      : [
          {
            id: `bm-${Date.now()}`,
            title: title || url,
            url,
            isFavorite: true,
            faviconUrl,
            createdAt: new Date().toISOString(),
          },
          ...current,
        ];
    await this.writeJsonFile('agentx-bookmarks.json', next);
    return next;
  }

  public async toggleFavoriteBookmark(bookmarkId: string): Promise<BookmarkItem[]> {
    const current = await this.getBookmarks();
    const next = current.map((b) =>
      b.id === bookmarkId ? { ...b, isFavorite: !(b.isFavorite ?? true) } : b
    );
    await this.writeJsonFile('agentx-bookmarks.json', next);
    return next;
  }

  public async removeBookmark(bookmarkId: string): Promise<BookmarkItem[]> {
    const current = await this.getBookmarks();
    const next = current.filter((b) => b.id !== bookmarkId);
    await this.writeJsonFile('agentx-bookmarks.json', next);
    return next;
  }

  // History & Top Sites (Most Visited)
  public async getHistory(): Promise<BrowserHistoryEntry[]> {
    const parsed = await this.readJsonFile<BrowserHistoryEntry[]>('agentx-history.json', []);
    return Array.isArray(parsed) ? parsed : [];
  }

  private async recordHistory(
    title: string,
    url: string,
    faviconUrl: string | null = null
  ): Promise<void> {
    if (!url.startsWith('http://') && !url.startsWith('https://')) return;
    try {
      const current = await this.getHistory();
      const prevCount =
        current.find((item) => item.url === url)?.visitCount ?? 0;
      const filtered = current.filter((item, idx) => !(idx === 0 && item.url === url));
      const next: BrowserHistoryEntry[] = [
        {
          id: `hist-${Date.now()}`,
          title: title || url,
          url,
          visitCount: prevCount + 1,
          visitedAt: new Date().toISOString(),
        },
        ...filtered.slice(0, 499),
      ];
      await this.writeJsonFile('agentx-history.json', next);
      await this.updateTopSite(url, title || url, faviconUrl);
    } catch {
      // Non-fatal history write failure
    }
  }

  public async clearHistory(): Promise<void> {
    await this.writeJsonFile('agentx-history.json', []);
    await this.writeJsonFile('agentx-top-sites.json', []);
  }

  public async getTopSites(): Promise<TopSiteItem[]> {
    const parsed = await this.readJsonFile<TopSiteItem[]>('agentx-top-sites.json', []);
    return Array.isArray(parsed)
      ? [...parsed].sort((a, b) => b.visitCount - a.visitCount).slice(0, 12)
      : [];
  }

  private async updateTopSite(
    url: string,
    title: string,
    faviconUrl: string | null
  ): Promise<void> {
    const sites = await this.readJsonFile<TopSiteItem[]>('agentx-top-sites.json', []);
    const existingIdx = sites.findIndex((s) => s.url === url);
    if (existingIdx >= 0) {
      const prev = sites[existingIdx];
      sites[existingIdx] = {
        ...prev,
        title: title || prev.title,
        visitCount: prev.visitCount + 1,
        lastVisitedAt: new Date().toISOString(),
        faviconUrl: faviconUrl || prev.faviconUrl,
      };
    } else {
      sites.push({
        url,
        title: title || url,
        visitCount: 1,
        lastVisitedAt: new Date().toISOString(),
        faviconUrl,
      });
    }
    sites.sort((a, b) => b.visitCount - a.visitCount);
    await this.writeJsonFile('agentx-top-sites.json', sites.slice(0, 40));
  }

  // Search History (Most Searched)
  public async getSearchHistory(): Promise<SearchHistoryEntry[]> {
    const parsed = await this.readJsonFile<SearchHistoryEntry[]>(
      'agentx-search-history.json',
      []
    );
    return Array.isArray(parsed)
      ? [...parsed].sort((a, b) => b.count - a.count || b.searchedAt.localeCompare(a.searchedAt))
      : [];
  }

  private async recordSearchQuery(query: string, resolvedUrl: string): Promise<void> {
    if (!query) return;
    try {
      const current = await this.readJsonFile<SearchHistoryEntry[]>(
        'agentx-search-history.json',
        []
      );
      const lowered = query.toLowerCase();
      const idx = current.findIndex((item) => item.query.toLowerCase() === lowered);
      if (idx >= 0) {
        current[idx] = {
          ...current[idx],
          url: resolvedUrl,
          count: current[idx].count + 1,
          searchedAt: new Date().toISOString(),
        };
      } else {
        current.unshift({
          id: `srch-${Date.now()}`,
          query,
          url: resolvedUrl,
          count: 1,
          searchedAt: new Date().toISOString(),
        });
      }
      await this.writeJsonFile('agentx-search-history.json', current.slice(0, 120));
    } catch {
      // Non-fatal
    }
  }

  public async clearSearchHistory(): Promise<void> {
    await this.writeJsonFile('agentx-search-history.json', []);
  }

  // Local Lightweight Page Cache
  private async cacheTabPageSnapshot(managed: ManagedTab): Promise<void> {
    const wc = managed.view?.webContents;
    if (!wc || wc.isDestroyed() || managed.state.isNewTab || managed.state.loadError) return;
    const url = managed.state.url;
    if (!url.startsWith('http://') && !url.startsWith('https://')) return;

    try {
      const snapshot = await wc.executeJavaScript(`(() => {
        const title = document.title || '';
        const headings = Array.from(document.querySelectorAll('h1, h2'))
          .map(e => (e.innerText || '').trim())
          .filter(Boolean)
          .slice(0, 6);
        const text = (document.body && document.body.innerText ? document.body.innerText : '')
          .replace(/\\s+/g, ' ')
          .trim()
          .slice(0, 1400);
        return { title, headings, snippet: text };
      })()`);

      const current = await this.getCachedPages();
      const filtered = current.filter((item) => item.url !== url);
      const entry: CachedPageEntry = {
        url,
        title: String(snapshot?.title || managed.state.title || url),
        snippet: String(snapshot?.snippet || ''),
        headings: Array.isArray(snapshot?.headings) ? snapshot.headings : [],
        cachedAt: new Date().toISOString(),
        sizeBytes: Buffer.byteLength(JSON.stringify(snapshot), 'utf-8'),
      };
      await this.writeJsonFile('agentx-page-cache.json', [entry, ...filtered].slice(0, 60));
    } catch {
      // Ignore cache failure on restricted/navigating frames
    }
  }

  public async getCachedPages(): Promise<CachedPageEntry[]> {
    const parsed = await this.readJsonFile<CachedPageEntry[]>('agentx-page-cache.json', []);
    return Array.isArray(parsed) ? parsed : [];
  }

  public async clearPageCache(): Promise<void> {
    await this.writeJsonFile('agentx-page-cache.json', []);
    try {
      await session.fromPartition(BROWSER_PARTITION).clearCache();
    } catch {
      // Ignore
    }
  }

  public async getStorageStats(): Promise<BrowserStorageStats> {
    const [history, bookmarks, searches, cached] = await Promise.all([
      this.getHistory(),
      this.getBookmarks(),
      this.getSearchHistory(),
      this.getCachedPages(),
    ]);
    return {
      historyCount: history.length,
      bookmarksCount: bookmarks.length,
      searchCount: searches.length,
      cachedPagesCount: cached.length,
      cacheSizeBytes: cached.reduce((acc, item) => acc + (item.sizeBytes || 0), 0),
    };
  }

  public destroyAll(): void {
    if (this.emitTimer) {
      clearTimeout(this.emitTimer);
      this.emitTimer = null;
    }
    for (const managed of this.tabs.values()) {
      if (managed.view) {
        try {
          managed.view.webContents.close();
        } catch {
          // Ignore
        }
      }
    }
    this.tabs.clear();
    this.tabOrder = [];
  }
}
