import type {
  AgentActivityState,
  PreviewBrowserSession,
  PreviewReport,
  PreviewTask,
} from '@shared/types/agentx';

export const SUGGESTED_TASKS: string[] = [
  'Find the top five affordable laptops under ₹60,000, compare their specifications from multiple websites, and summarize the best options.',
  'Find the best red color shirts for men with prices and direct store website links.',
  'Compare the best five mobile phones under ₹25,000 across camera, battery, processor, and price.',
];

export const SAMPLE_RECENT_TASKS: PreviewTask[] = [
  {
    id: 'preview-task-1',
    instruction:
      'Compare top 5 laptops under ₹60,000 across specs, battery life, and warranty coverage.',
    status: 'Completed',
    engine: 'chromium',
    createdAt: 'Sample • Today, 14:20',
    durationLabel: '1m 42s',
    sitesVisited: 4,
    summary: '5 verified models compared across live store pages.',
    isSamplePreview: true,
  },
  {
    id: 'preview-task-2',
    instruction:
      'Collect public pricing tiers and support contacts from 3 cloud hosting websites.',
    status: 'Completed',
    engine: 'chromium',
    createdAt: 'Sample • Yesterday',
    durationLabel: '58s',
    sitesVisited: 3,
    summary: 'Pricing table saved for Markdown & CSV export.',
    isSamplePreview: true,
  },
  {
    id: 'preview-task-3',
    instruction:
      'Check latest developer documentation updates on the release notes website.',
    status: 'Waiting for User',
    engine: 'firefox',
    createdAt: 'Sample • 2 days ago',
    durationLabel: '31s',
    sitesVisited: 2,
    summary: 'Paused for user verification check.',
    isSamplePreview: true,
  },
];

export const SAMPLE_BROWSER_SESSIONS: PreviewBrowserSession[] = [
  {
    id: 'session-chromium-1',
    engine: 'chromium',
    label: 'Chromium Browser',
    activeTabs: 0,
    currentUrl: 'Standby — Ready for browsing',
    status: 'standby',
    memoryMb: 0,
    isSamplePreview: true,
  },
  {
    id: 'session-firefox-1',
    engine: 'firefox',
    label: 'Firefox Engine',
    activeTabs: 0,
    currentUrl: 'Available on demand',
    status: 'idle',
    memoryMb: 0,
    isSamplePreview: true,
  },
  {
    id: 'session-webkit-1',
    engine: 'webkit',
    label: 'WebKit Engine',
    activeTabs: 0,
    currentUrl: 'Available on demand',
    status: 'idle',
    memoryMb: 0,
    isSamplePreview: true,
  },
];

export const SAMPLE_RECENT_REPORTS: PreviewReport[] = [
  {
    id: 'report-1',
    title: 'Laptop Comparison Under ₹60,000',
    format: 'PDF',
    createdAt: 'Sample',
    sourcesCount: 4,
    isSamplePreview: true,
  },
  {
    id: 'report-2',
    title: 'SaaS Pricing Comparison',
    format: 'Excel',
    createdAt: 'Sample',
    sourcesCount: 3,
    isSamplePreview: true,
  },
];

export const INITIAL_ACTIVITY_STATE: AgentActivityState = {
  taskId: null,
  taskTitle: 'Ready to search the web',
  statusLabel: 'Idle — Ready',
  isRunning: false,
  isPreviewSimulation: false,
  currentBrowser: 'Chromium Browser',
  websitesVisited: [],
  steps: [
    {
      id: 'init-1',
      label: 'Browser workspace ready',
      status: 'completed',
    },
    {
      id: 'init-2',
      label: 'Search websites and extract live results',
      status: 'pending',
    },
    {
      id: 'init-3',
      label: 'Format answer, links, and comparison',
      status: 'pending',
    },
  ],
  extractedItems: [],
  progressPercent: 0,
};
