export type NavSectionId =
  | 'dashboard'
  | 'ai-research'
  | 'browser-workspace'
  | 'multi-browser'
  | 'task-history'
  | 'saved-research'
  | 'reports'
  | 'automation-library'
  | 'settings';

export type ThemeMode = 'dark' | 'light';

export type TaskStatus =
  | 'Pending'
  | 'Planning'
  | 'Running'
  | 'Waiting for User'
  | 'Completed'
  | 'Failed'
  | 'Cancelled';

export type BrowserEngine = 'chromium' | 'firefox' | 'webkit';

export type AIProviderId = 'nvidia-nim' | 'hosted-proxy' | 'gemini' | 'groq' | 'custom-openai';

export type SearchEngineId = 'duckduckgo' | 'bing' | 'google';

export interface PreviewTask {
  id: string;
  instruction: string;
  status: TaskStatus;
  engine: BrowserEngine;
  createdAt: string;
  durationLabel: string;
  sitesVisited: number;
  summary: string;
  isSamplePreview: true;
}

export interface PreviewBrowserSession {
  id: string;
  engine: BrowserEngine;
  label: string;
  activeTabs: number;
  currentUrl: string;
  status: 'idle' | 'active' | 'standby';
  memoryMb: number;
  isSamplePreview: true;
}

export interface PreviewReport {
  id: string;
  title: string;
  format: 'PDF' | 'Excel' | 'CSV' | 'Markdown' | 'JSON';
  createdAt: string;
  sourcesCount: number;
  isSamplePreview: true;
}

export interface ActivityStep {
  id: string;
  label: string;
  status: 'completed' | 'in_progress' | 'pending';
  detail?: string;
}

export interface AgentActivityState {
  taskId: string | null;
  taskTitle: string;
  statusLabel: string;
  isRunning: boolean;
  isPreviewSimulation: boolean;
  currentBrowser: string;
  websitesVisited: string[];
  steps: ActivityStep[];
  extractedItems: Array<{ label: string; value: string; source?: string }>;
  progressPercent: number;
}

export interface UserPreferences {
  theme: ThemeMode;
  sidebarCollapsed: boolean;
  aiProvider: AIProviderId;
  aiModel: string;
  visionModel: string;
  aiBaseUrl: string;
  defaultBrowserEngine: BrowserEngine;
  searchEngine: SearchEngineId;
  maxConcurrentBrowsers: number;
  enableMemory: boolean;
  requireConfirmationForSensitiveActions: boolean;
  profileName: string;
  profileAvatar?: string;
}

export interface AttachmentItem {
  id: string;
  name: string;
  path: string;
  sizeBytes: number;
}

export interface AppRuntimeInfo {
  appVersion: string;
  electronVersion: string;
  platform: string;
  backendConnected: boolean;
  backendPhaseNote: string;
}

export interface BrowserTabState {
  id: string;
  title: string;
  url: string;
  faviconUrl: string | null;
  isLoading: boolean;
  canGoBack: boolean;
  canGoForward: boolean;
  zoomFactor: number;
  engine: BrowserEngine;
  isNewTab: boolean;
  loadError: string | null;
}

export interface ViewportBounds {
  x: number;
  y: number;
  width: number;
  height: number;
  visible: boolean;
}

export interface BookmarkItem {
  id: string;
  title: string;
  url: string;
  isFavorite?: boolean;
  faviconUrl?: string | null;
  createdAt: string;
}

export interface BrowserHistoryEntry {
  id: string;
  title: string;
  url: string;
  visitCount?: number;
  searchQuery?: string | null;
  visitedAt: string;
}

export interface TopSiteItem {
  url: string;
  title: string;
  visitCount: number;
  lastVisitedAt: string;
  faviconUrl?: string | null;
}

export interface SearchHistoryEntry {
  id: string;
  query: string;
  url: string;
  count: number;
  searchedAt: string;
}

export interface CachedPageEntry {
  url: string;
  title: string;
  snippet: string;
  headings: string[];
  cachedAt: string;
  sizeBytes: number;
}

export interface BrowserStorageStats {
  historyCount: number;
  bookmarksCount: number;
  searchCount: number;
  cachedPagesCount: number;
  cacheSizeBytes: number;
}

export interface PageInspectionResult {
  url: string;
  title: string;
  headings: string[];
  linksCount: number;
  wordCount: number;
  snippet: string;
  emailsFound: string[];
  phonesFound: string[];
  priceMentions: string[];
}
