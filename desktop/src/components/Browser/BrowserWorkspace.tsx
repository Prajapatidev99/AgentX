import React, { useEffect, useRef } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  Bookmark,
  Compass,
  Database,
  Globe,
  Paperclip,
  RotateCw,
  Search,
  Send,
  Sparkles,
  TrendingUp,
  X,
} from 'lucide-react';
import type {
  AttachmentItem,
  BookmarkItem,
  BrowserEngine,
  BrowserStorageStats,
  BrowserTabState,
  SearchHistoryEntry,
  TopSiteItem,
  ViewportBounds,
} from '@shared/types/agentx';
import { isElectronRuntime } from '@/services/desktopBridge';
import { SUGGESTED_TASKS } from '@/services/samplePreviewData';
import { AgentXLogoSvg, SpinnerSvg } from '@/components/Common/Icons';
import { SearchProgressAnimation } from '@/components/Common/SearchProgressAnimation';

interface BrowserWorkspaceProps {
  activeTab: BrowserTabState | null;
  isVisible: boolean;
  omniboxDropdownOpen: boolean;
  bookmarks: BookmarkItem[];
  topSites: TopSiteItem[];
  searchHistory: SearchHistoryEntry[];
  storageStats: BrowserStorageStats;
  promptText: string;
  onPromptChange: (value: string) => void;
  selectedEngine: BrowserEngine;
  onSelectEngine: (engine: BrowserEngine) => void;
  attachments: AttachmentItem[];
  onPickAttachments: () => void;
  onRemoveAttachment: (id: string) => void;
  onRunTaskPreview: () => void;
  isSimulating: boolean;
  onNavigateUrl: (rawInput: string) => void;
  onOpenHistoryManager: () => void;
  onReload: () => void;
  onUpdateViewportBounds: (bounds: ViewportBounds) => void;
  promptInputRef: React.RefObject<HTMLTextAreaElement | null>;
}

export const BrowserWorkspace: React.FC<BrowserWorkspaceProps> = ({
  activeTab,
  isVisible,
  omniboxDropdownOpen,
  bookmarks,
  topSites,
  searchHistory,
  storageStats,
  promptText,
  onPromptChange,
  selectedEngine,
  onSelectEngine,
  attachments,
  onPickAttachments,
  onRemoveAttachment,
  onRunTaskPreview,
  isSimulating,
  onNavigateUrl,
  onOpenHistoryManager,
  onReload,
  onUpdateViewportBounds,
  promptInputRef,
}) => {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const hasElectron = isElectronRuntime();

  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;

    const syncBounds = () => {
      const rect = el.getBoundingClientRect();
      const shouldShowWebView = Boolean(
        isVisible &&
          !omniboxDropdownOpen &&
          activeTab &&
          !activeTab.isNewTab &&
          !activeTab.loadError
      );
      onUpdateViewportBounds({
        x: rect.left,
        y: rect.top,
        width: rect.width,
        height: rect.height,
        visible: shouldShowWebView,
      });
    };

    syncBounds();
    const observer = new ResizeObserver(syncBounds);
    observer.observe(el);
    window.addEventListener('resize', syncBounds);

    return () => {
      observer.disconnect();
      window.removeEventListener('resize', syncBounds);
      onUpdateViewportBounds({ x: 0, y: 0, width: 0, height: 0, visible: false });
    };
  }, [
    isVisible,
    omniboxDropdownOpen,
    activeTab?.id,
    activeTab?.isNewTab,
    activeTab?.loadError,
    onUpdateViewportBounds,
  ]);

  const handleComposerKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      const trimmed = promptText.trim();
      if (!trimmed) return;
      if (e.ctrlKey || e.metaKey) {
        if (!isSimulating) onRunTaskPreview();
      } else {
        onNavigateUrl(trimmed);
      }
    }
  };

  const handleQuickBrowse = () => {
    const trimmed = promptText.trim();
    if (!trimmed) return;
    onNavigateUrl(trimmed);
  };

  if (activeTab && !activeTab.isNewTab && activeTab.loadError) {
    return (
      <div ref={viewportRef} className="browser-viewport">
        <div className="browser-state-card view-animate">
          <AlertTriangle size={22} strokeWidth={1.65} style={{ color: 'var(--color-warning)' }} />
          <h2 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>Unable to load page</h2>
          <p style={{ margin: 0, fontSize: 12.5, color: 'var(--text-secondary)', textAlign: 'center' }}>
            {activeTab.loadError}
          </p>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="primary-btn" onClick={onReload}>
              <RotateCw size={13} strokeWidth={1.7} />
              <span>Retry</span>
            </button>
            <button
              type="button"
              className="pill-btn"
              style={{ height: 36 }}
              onClick={() => onNavigateUrl('agentx://newtab')}
            >
              <span>Return to New Tab</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (activeTab && !activeTab.isNewTab) {
    return (
      <div ref={viewportRef} className="browser-viewport">
        {!hasElectron && (
          <div className="browser-state-card view-animate">
            <Globe size={22} strokeWidth={1.65} />
            <h2 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>
              Opened in Web Browser Preview
            </h2>
            <p
              style={{
                margin: 0,
                fontSize: 12.5,
                color: 'var(--text-secondary)',
                textAlign: 'center',
                lineHeight: 1.5,
              }}
            >
              Embedded Chromium tabs require the Electron desktop window. Run{' '}
              <code>npm run dev</code> inside <code>d:\AgentX\desktop</code> to browse{' '}
              <code>{activeTab.url}</code> directly inside AgentX.
            </p>
            <div style={{ display: 'flex', gap: 8 }}>
              <a
                href={activeTab.url}
                target="_blank"
                rel="noopener noreferrer"
                className="primary-btn"
                style={{ textDecoration: 'none' }}
              >
                <span>Open Externally</span>
                <ArrowUpRight size={13} strokeWidth={1.7} />
              </a>
              <button
                type="button"
                className="pill-btn"
                style={{ height: 36 }}
                onClick={() => onNavigateUrl('agentx://newtab')}
              >
                <span>Back to New Tab</span>
              </button>
            </div>
          </div>
        )}
        {hasElectron && activeTab.isLoading && (
          <div className="browser-loading-pill">
            <SpinnerSvg size={13} />
            <span>Loading {activeTab.url}</span>
          </div>
        )}
      </div>
    );
  }

  const favoriteBookmarks = bookmarks.filter((b) => b.isFavorite !== false);

  return (
    <div ref={viewportRef} className="browser-viewport browser-newtab-scroll">
      <div className="newtab-shell view-animate">
        <div className="newtab-brand">
          <div className="newtab-logo">
            <AgentXLogoSvg size={22} />
          </div>
          <h1 className="newtab-title">AgentX Browser</h1>
          <p className="newtab-subtitle">
            Browse any website directly, jump to favorites &amp; top searches, or get instant AI answers.
          </p>
        </div>

        {/* Unified Browser Search + AI Task Composer */}
        <section className="prompt-card" style={{ width: '100%' }} aria-label="Browser and AI Prompt">
          <textarea
            ref={promptInputRef}
            className="prompt-textarea"
            value={promptText}
            onChange={(e) => onPromptChange(e.target.value)}
            onKeyDown={handleComposerKeyDown}
            placeholder="Search the web, enter a website URL, or ask AgentX to find & compare products..."
            aria-label="Search or AI task instruction"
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
              <button type="button" className="pill-btn" onClick={onPickAttachments}>
                <Paperclip size={13} strokeWidth={1.65} />
                <span>Attach</span>
              </button>

              <select
                className="select-compact"
                value={selectedEngine}
                onChange={(e) => onSelectEngine(e.target.value as BrowserEngine)}
                aria-label="Select browser engine"
              >
                <option value="chromium">Chromium</option>
                <option value="firefox">Firefox</option>
                <option value="webkit">WebKit</option>
              </select>

              <span style={{ fontSize: 11, color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
                Enter to browse • Ctrl+Enter for AI
              </span>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <button
                type="button"
                className="pill-btn"
                style={{ height: 32 }}
                disabled={!promptText.trim()}
                onClick={handleQuickBrowse}
              >
                <Search size={13} strokeWidth={1.7} />
                <span>Browse / Search</span>
              </button>

              <button
                type="button"
                className="send-btn"
                onClick={onRunTaskPreview}
                disabled={!promptText.trim() || isSimulating}
              >
                {isSimulating ? <SpinnerSvg size={13} /> : <Send size={13} strokeWidth={1.8} />}
                <span>{isSimulating ? 'Searching...' : 'AI Search'}</span>
              </button>
            </div>
          </div>
        </section>

        {isSimulating && (
          <div style={{ width: '100%' }}>
            <SearchProgressAnimation
              compact
              query={promptText.trim() || 'Live search'}
              statusLabel="Searching websites and gathering results..."
              progressPercent={48}
            />
          </div>
        )}

        {/* Favorites & Start Bookmarks */}
        {favoriteBookmarks.length > 0 && (
          <section style={{ width: '100%' }} aria-label="Favorite Sites">
            <div className="newtab-section-label">
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <Bookmark size={12} strokeWidth={1.7} />
                <span>Favorites &amp; Start Sites</span>
              </span>
              <button
                type="button"
                className="pill-btn"
                style={{ height: 24, fontSize: 11 }}
                onClick={onOpenHistoryManager}
              >
                Manage All
              </button>
            </div>
            <div className="newtab-shortcuts">
              {favoriteBookmarks.slice(0, 8).map((bm) => (
                <button
                  key={bm.id}
                  type="button"
                  className="shortcut-tile"
                  onClick={() => onNavigateUrl(bm.url)}
                  title={bm.url}
                >
                  <div className="shortcut-icon">
                    {bm.faviconUrl ? (
                      <img src={bm.faviconUrl} alt="" width={16} height={16} style={{ borderRadius: 3 }} />
                    ) : (
                      <Compass size={15} strokeWidth={1.65} />
                    )}
                  </div>
                  <span className="shortcut-label">{bm.title}</span>
                </button>
              ))}
            </div>
          </section>
        )}

        {/* Most Searched & Most Visited */}
        {(searchHistory.length > 0 || topSites.length > 0) && (
          <section style={{ width: '100%' }} aria-label="Most Searched and Most Visited">
            <div className="newtab-section-label">
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <TrendingUp size={12} strokeWidth={1.7} />
                <span>Most Searched &amp; Frequently Visited</span>
              </span>
              <span style={{ fontFamily: 'var(--font-mono)', fontSize: 10.5 }}>saved locally</span>
            </div>
            <div className="most-searched-row">
              {searchHistory.slice(0, 6).map((sh) => (
                <button
                  key={sh.id}
                  type="button"
                  className="search-pill-chip"
                  onClick={() => onNavigateUrl(sh.query)}
                >
                  <Search size={11} strokeWidth={1.7} />
                  <span>{sh.query}</span>
                  <span style={{ color: 'var(--text-muted)', fontFamily: 'var(--font-mono)', fontSize: 10 }}>
                    {sh.count}×
                  </span>
                </button>
              ))}
              {topSites.slice(0, 4).map((site) => (
                <button
                  key={site.url}
                  type="button"
                  className="search-pill-chip"
                  onClick={() => onNavigateUrl(site.url)}
                  title={site.url}
                >
                  <Globe size={11} strokeWidth={1.7} />
                  <span>{site.title}</span>
                  <span style={{ color: 'var(--text-muted)', fontFamily: 'var(--font-mono)', fontSize: 10 }}>
                    {site.visitCount}×
                  </span>
                </button>
              ))}
            </div>
          </section>
        )}

        {/* Suggested AI Prompts */}
        <section style={{ width: '100%' }} aria-label="Suggested AI Tasks">
          <div className="newtab-section-label">
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <Sparkles size={12} strokeWidth={1.7} />
              <span>Autonomous Research Starters</span>
            </span>
            <button
              type="button"
              className="pill-btn"
              style={{ height: 24, fontSize: 11 }}
              onClick={onOpenHistoryManager}
              title="View local history, favorites, and offline cache"
            >
              <Database size={11} strokeWidth={1.7} />
              <span>
                {storageStats.historyCount} history • {storageStats.cachedPagesCount} cached (
                {Math.round(storageStats.cacheSizeBytes / 1024)} KB)
              </span>
            </button>
          </div>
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

        {isSimulating && (
          <div style={{ width: '100%' }}>
            <SearchProgressAnimation
              compact
              query={promptText.trim() || 'Live search'}
              statusLabel="Searching websites and gathering results..."
              progressPercent={48}
            />
          </div>
        )}
      </div>
    </div>
  );
};
