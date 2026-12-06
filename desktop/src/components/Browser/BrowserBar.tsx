import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  Clock,
  Globe,
  Home,
  Lock,
  Maximize2,
  Moon,
  PanelRightClose,
  PanelRightOpen,
  Plus,
  RotateCw,
  Search,
  Sparkles,
  Sun,
  TrendingUp,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type {
  BookmarkItem,
  BrowserHistoryEntry,
  BrowserTabState,
  SearchEngineId,
  SearchHistoryEntry,
  ThemeMode,
} from '@shared/types/agentx';
import { NEWTAB_URL } from '@/services/desktopBridge';
import { SpinnerSvg } from '@/components/Common/Icons';

interface BrowserBarProps {
  tabs: BrowserTabState[];
  activeTab: BrowserTabState | null;
  isBrowserViewActive: boolean;
  bookmarks: BookmarkItem[];
  searchHistory: SearchHistoryEntry[];
  browserHistory: BrowserHistoryEntry[];
  searchEngine: SearchEngineId;
  theme: ThemeMode;
  showActivityPanel: boolean;
  addressInputRef: React.RefObject<HTMLInputElement | null>;
  onOmniboxDropdownChange: (open: boolean) => void;
  onSelectTab: (tabId: string) => void;
  onCreateTab: (url?: string) => void;
  onCloseTab: (tabId: string) => void;
  onNavigate: (rawInput: string) => void;
  onBack: () => void;
  onForward: () => void;
  onReloadOrStop: () => void;
  onHome: () => void;
  onToggleBookmark: () => void;
  onAdjustZoom: (delta: number) => void;
  onResetZoom: () => void;
  onToggleFullscreen: () => void;
  onToggleTheme: () => void;
  onToggleActivityPanel: () => void;
}

interface OmniboxSuggestion {
  key: string;
  kind: 'bookmark' | 'search' | 'history';
  label: string;
  sublabel: string;
  target: string;
}

export const BrowserBar: React.FC<BrowserBarProps> = ({
  tabs,
  activeTab,
  isBrowserViewActive,
  bookmarks,
  searchHistory,
  browserHistory,
  searchEngine,
  theme,
  showActivityPanel,
  addressInputRef,
  onOmniboxDropdownChange,
  onSelectTab,
  onCreateTab,
  onCloseTab,
  onNavigate,
  onBack,
  onForward,
  onReloadOrStop,
  onHome,
  onToggleBookmark,
  onAdjustZoom,
  onResetZoom,
  onToggleFullscreen,
  onToggleTheme,
  onToggleActivityPanel,
}) => {
  const [addressDraft, setAddressDraft] = useState('');
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!activeTab) return;
    if (document.activeElement === addressInputRef.current) return;
    setAddressDraft(activeTab.isNewTab ? '' : activeTab.url);
  }, [activeTab?.id, activeTab?.url, activeTab?.isNewTab, addressInputRef]);

  const suggestions = useMemo<OmniboxSuggestion[]>(() => {
    const q = addressDraft.trim().toLowerCase();
    const list: OmniboxSuggestion[] = [];
    const seen = new Set<string>();

    for (const bm of bookmarks) {
      if (!q || bm.title.toLowerCase().includes(q) || bm.url.toLowerCase().includes(q)) {
        if (!seen.has(bm.url)) {
          seen.add(bm.url);
          list.push({
            key: `bm-${bm.id}`,
            kind: 'bookmark',
            label: bm.title,
            sublabel: bm.url,
            target: bm.url,
          });
        }
      }
      if (list.length >= 3) break;
    }

    for (const sh of searchHistory) {
      if (!q || sh.query.toLowerCase().includes(q)) {
        if (!seen.has(sh.query.toLowerCase())) {
          seen.add(sh.query.toLowerCase());
          list.push({
            key: `sh-${sh.id}`,
            kind: 'search',
            label: sh.query,
            sublabel: `Searched ${sh.count}x`,
            target: sh.query,
          });
        }
      }
      if (list.length >= 6) break;
    }

    for (const h of browserHistory) {
      if (!q || h.title.toLowerCase().includes(q) || h.url.toLowerCase().includes(q)) {
        if (!seen.has(h.url)) {
          seen.add(h.url);
          list.push({
            key: `hist-${h.id}`,
            kind: 'history',
            label: h.title || h.url,
            sublabel: h.url,
            target: h.url,
          });
        }
      }
      if (list.length >= 8) break;
    }

    return list;
  }, [addressDraft, bookmarks, searchHistory, browserHistory]);

  const dropdownOpen = focused && suggestions.length > 0;

  useEffect(() => {
    onOmniboxDropdownChange(dropdownOpen);
  }, [dropdownOpen, onOmniboxDropdownChange]);

  const handleAddressSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const target = addressDraft.trim() || NEWTAB_URL;
    setFocused(false);
    addressInputRef.current?.blur();
    onNavigate(target);
  };

  const handlePickSuggestion = (target: string) => {
    setFocused(false);
    addressInputRef.current?.blur();
    onNavigate(target);
  };

  const searchLabel =
    searchEngine === 'bing' ? 'Bing' : searchEngine === 'google' ? 'Google' : 'DuckDuckGo';

  const isBookmarked = Boolean(
    activeTab && !activeTab.isNewTab && bookmarks.some((b) => b.url === activeTab.url)
  );
  const isHttps = Boolean(activeTab && activeTab.url.startsWith('https://'));
  const zoomPercent = Math.round((activeTab?.zoomFactor ?? 1) * 100);

  return (
    <header className="chrome-header">
      {/* Row 1: Chrome-style Tab Strip */}
      <div className="chrome-tabstrip">
        <div className="chrome-tabs-scroll" role="tablist" aria-label="Browser Tabs">
          {tabs.map((tab) => {
            const isActive = isBrowserViewActive && activeTab?.id === tab.id;
            return (
              <div
                key={tab.id}
                role="tab"
                aria-selected={isActive}
                tabIndex={0}
                className={`chrome-tab ${isActive ? 'active' : ''}`}
                onClick={() => onSelectTab(tab.id)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectTab(tab.id);
                  }
                }}
                title={tab.title || tab.url}
              >
                <span className="chrome-tab-icon">
                  {tab.isLoading ? (
                    <SpinnerSvg size={13} />
                  ) : tab.faviconUrl ? (
                    <img
                      src={tab.faviconUrl}
                      alt=""
                      width={14}
                      height={14}
                      style={{ borderRadius: 3, objectFit: 'contain' }}
                    />
                  ) : tab.isNewTab ? (
                    <Sparkles size={13} strokeWidth={1.65} />
                  ) : (
                    <Globe size={13} strokeWidth={1.65} />
                  )}
                </span>

                <span className="chrome-tab-title">{tab.title || 'New Tab'}</span>

                <button
                  type="button"
                  className="chrome-tab-close"
                  onClick={(e) => {
                    e.stopPropagation();
                    onCloseTab(tab.id);
                  }}
                  title="Close tab (Ctrl+W)"
                  aria-label={`Close ${tab.title}`}
                >
                  <X size={12} strokeWidth={1.75} />
                </button>
              </div>
            );
          })}

          <button
            type="button"
            className="icon-btn"
            style={{ width: 28, height: 28, marginLeft: 2 }}
            onClick={() => onCreateTab(NEWTAB_URL)}
            title="New Tab (Ctrl+T)"
            aria-label="New Tab"
          >
            <Plus size={14} strokeWidth={1.75} />
          </button>
        </div>

        <div className="chrome-window-actions">
          <button
            type="button"
            className="icon-btn"
            onClick={onToggleTheme}
            title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
            aria-label="Toggle theme"
          >
            {theme === 'dark' ? (
              <Sun size={14} strokeWidth={1.65} />
            ) : (
              <Moon size={14} strokeWidth={1.65} />
            )}
          </button>

          <button
            type="button"
            className="icon-btn"
            onClick={onToggleFullscreen}
            title="Toggle fullscreen"
            aria-label="Toggle fullscreen"
          >
            <Maximize2 size={13} strokeWidth={1.65} />
          </button>

          <button
            type="button"
            className="pill-btn"
            onClick={onToggleActivityPanel}
            title={showActivityPanel ? 'Hide AI Side Panel' : 'Show AI Side Panel'}
          >
            {showActivityPanel ? (
              <PanelRightClose size={13} strokeWidth={1.65} />
            ) : (
              <PanelRightOpen size={13} strokeWidth={1.65} />
            )}
            <span>AI Panel</span>
          </button>
        </div>
      </div>

      {/* Row 2: Navigation Controls + Omnibox with Autocomplete */}
      <div className="chrome-navrow">
        <div className="chrome-nav-buttons">
          <button
            type="button"
            className="icon-btn"
            disabled={!activeTab?.canGoBack}
            onClick={onBack}
            title="Back"
            aria-label="Back"
          >
            <ArrowLeft size={15} strokeWidth={1.7} />
          </button>

          <button
            type="button"
            className="icon-btn"
            disabled={!activeTab?.canGoForward}
            onClick={onForward}
            title="Forward"
            aria-label="Forward"
          >
            <ArrowRight size={15} strokeWidth={1.7} />
          </button>

          <button
            type="button"
            className="icon-btn"
            disabled={!activeTab || activeTab.isNewTab}
            onClick={onReloadOrStop}
            title={activeTab?.isLoading ? 'Stop loading' : 'Reload (Ctrl+R)'}
            aria-label={activeTab?.isLoading ? 'Stop loading' : 'Reload'}
          >
            {activeTab?.isLoading ? (
              <X size={14} strokeWidth={1.75} />
            ) : (
              <RotateCw size={14} strokeWidth={1.7} />
            )}
          </button>

          <button
            type="button"
            className="icon-btn"
            onClick={onHome}
            title="Home / New Tab"
            aria-label="Home"
          >
            <Home size={14} strokeWidth={1.7} />
          </button>
        </div>

        <div className="omnibox-wrap">
          <form className="chrome-omnibox" onSubmit={handleAddressSubmit}>
            <span className="omnibox-leading-icon" aria-hidden="true">
              {activeTab?.isNewTab || !activeTab ? (
                <Search size={13} strokeWidth={1.7} />
              ) : isHttps ? (
                <Lock size={13} strokeWidth={1.7} style={{ color: 'var(--color-success)' }} />
              ) : (
                <Globe size={13} strokeWidth={1.7} />
              )}
            </span>

            <input
              ref={addressInputRef}
              className="omnibox-input"
              value={addressDraft}
              onChange={(e) => setAddressDraft(e.target.value)}
              onFocus={(e) => {
                setFocused(true);
                e.currentTarget.select();
              }}
              onBlur={() => {
                window.setTimeout(() => setFocused(false), 140);
              }}
              placeholder={`Search ${searchLabel} or enter URL (e.g. google.com, github.com)...`}
              aria-label="Address and search bar"
            />

            <div className="omnibox-trailing">
              {activeTab && !activeTab.isNewTab && (
                <>
                  <div className="zoom-pill" title="Page zoom">
                    <button
                      type="button"
                      className="zoom-step-btn"
                      onClick={() => onAdjustZoom(-0.1)}
                      aria-label="Zoom out"
                      title="Zoom out"
                    >
                      <ZoomOut size={12} strokeWidth={1.7} />
                    </button>
                    <button
                      type="button"
                      className="zoom-value-btn"
                      onClick={onResetZoom}
                      title="Reset zoom to 100%"
                    >
                      {zoomPercent}%
                    </button>
                    <button
                      type="button"
                      className="zoom-step-btn"
                      onClick={() => onAdjustZoom(0.1)}
                      aria-label="Zoom in"
                      title="Zoom in"
                    >
                      <ZoomIn size={12} strokeWidth={1.7} />
                    </button>
                  </div>

                  <button
                    type="button"
                    className={`omnibox-star-btn ${isBookmarked ? 'active' : ''}`}
                    onClick={onToggleBookmark}
                    title={isBookmarked ? 'Remove bookmark' : 'Bookmark & favorite this page'}
                    aria-label={isBookmarked ? 'Remove bookmark' : 'Bookmark this page'}
                  >
                    <Bookmark
                      size={13}
                      strokeWidth={1.7}
                      fill={isBookmarked ? 'currentColor' : 'none'}
                    />
                  </button>
                </>
              )}
            </div>
          </form>

          {dropdownOpen && (
            <div className="omnibox-dropdown" role="listbox" aria-label="Omnibox suggestions">
              {suggestions.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  className="omnibox-suggestion-row"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    handlePickSuggestion(item.target);
                  }}
                >
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                    {item.kind === 'bookmark' ? (
                      <Bookmark size={12} style={{ color: 'var(--color-warning)', flexShrink: 0 }} />
                    ) : item.kind === 'search' ? (
                      <TrendingUp size={12} style={{ flexShrink: 0 }} />
                    ) : (
                      <Clock size={12} style={{ flexShrink: 0 }} />
                    )}
                    <span
                      style={{
                        color: 'var(--text-main)',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {item.label}
                    </span>
                  </span>
                  <span
                    style={{
                      fontSize: 11,
                      color: 'var(--text-muted)',
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      maxWidth: 260,
                    }}
                  >
                    {item.sublabel}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Row 3: Minimal Bookmarks Bar */}
      {bookmarks.length > 0 && (
        <div className="chrome-bookmarks-bar" aria-label="Bookmarks">
          {bookmarks.map((bm) => (
            <button
              key={bm.id}
              type="button"
              className="bookmark-pill"
              onClick={() => onNavigate(bm.url)}
              title={bm.url}
            >
              {bm.faviconUrl ? (
                <img src={bm.faviconUrl} alt="" width={11} height={11} style={{ borderRadius: 2 }} />
              ) : (
                <Globe size={11} strokeWidth={1.65} />
              )}
              <span>{bm.title}</span>
            </button>
          ))}
        </div>
      )}
    </header>
  );
};
