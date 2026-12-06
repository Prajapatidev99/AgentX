import type {
  AgentActivityState,
  PreviewBrowserSession,
  PreviewReport,
  PreviewTask,
} from '@shared/types/agentx';

export const SUGGESTED_TASKS: string[] = [
  'Find the top five affordable laptops under ₹60,000, compare their specifications from multiple websites, and prepare a comparison report.',
  'Open these websites, find their contact information, and collect their publicly available pricing.',
  'Research the best five mobile phones under ₹25,000 and compare camera, battery, processor, and price.',
];

export const SAMPLE_RECENT_TASKS: PreviewTask[] = [
  {
    id: 'preview-task-1',
    instruction:
      'Compare top 5 laptops under ₹60,000 across specs, battery life, and warranty coverage.',
    status: 'Completed',
    engine: 'chromium',
    createdAt: 'Sample Preview • Today, 14:20',
    durationLabel: '1m 42s',
    sitesVisited: 4,
    summary: '5 verified models extracted; 1 conflicting RAM listing flagged.',
    isSamplePreview: true,
  },
  {
    id: 'preview-task-2',
    instruction:
      'Collect public pricing tiers and support contacts from 3 cloud hosting providers.',
    status: 'Completed',
    engine: 'chromium',
    createdAt: 'Sample Preview • Yesterday',
    durationLabel: '58s',
    sitesVisited: 3,
    summary: 'Pricing table exported to Markdown & CSV preview.',
    isSamplePreview: true,
  },
  {
    id: 'preview-task-3',
    instruction:
      'Verify latest developer documentation changes on release notes portal.',
    status: 'Waiting for User',
    engine: 'firefox',
    createdAt: 'Sample Preview • 2 days ago',
    durationLabel: '31s',
    sitesVisited: 2,
    summary: 'Paused for manual verification check (no bypass attempted).',
    isSamplePreview: true,
  },
];

export const SAMPLE_BROWSER_SESSIONS: PreviewBrowserSession[] = [
  {
    id: 'session-chromium-1',
    engine: 'chromium',
    label: 'Chromium Primary Adapter',
    activeTabs: 0,
    currentUrl: 'Standby — Launches in Phase 2 / Phase 5',
    status: 'standby',
    memoryMb: 0,
    isSamplePreview: true,
  },
  {
    id: 'session-firefox-1',
    engine: 'firefox',
    label: 'Firefox Secondary Adapter',
    activeTabs: 0,
    currentUrl: 'Optional modular engine (Phase 7)',
    status: 'idle',
    memoryMb: 0,
    isSamplePreview: true,
  },
  {
    id: 'session-webkit-1',
    engine: 'webkit',
    label: 'WebKit Adapter',
    activeTabs: 0,
    currentUrl: 'Optional modular engine (Phase 7)',
    status: 'idle',
    memoryMb: 0,
    isSamplePreview: true,
  },
];

export const SAMPLE_RECENT_REPORTS: PreviewReport[] = [
  {
    id: 'report-1',
    title: 'Laptop Comparison Under ₹60,000 (Preview)',
    format: 'PDF',
    createdAt: 'Sample Preview',
    sourcesCount: 4,
    isSamplePreview: true,
  },
  {
    id: 'report-2',
    title: 'SaaS Public Pricing Matrix (Preview)',
    format: 'Excel',
    createdAt: 'Sample Preview',
    sourcesCount: 3,
    isSamplePreview: true,
  },
];

export const INITIAL_ACTIVITY_STATE: AgentActivityState = {
  taskId: null,
  taskTitle: 'No active agent run',
  statusLabel: 'Idle — Phase 1 UI Foundation',
  isRunning: false,
  isPreviewSimulation: false,
  currentBrowser: 'Chromium (Adapter standby)',
  websitesVisited: [],
  steps: [
    {
      id: 'init-1',
      label: 'Desktop shell & secure IPC initialized',
      status: 'completed',
    },
    {
      id: 'init-2',
      label: 'Awaiting Phase 3 FastAPI backend & Phase 4 NVIDIA NIM',
      status: 'pending',
    },
    {
      id: 'init-3',
      label: 'Awaiting Phase 5 Playwright browser automation',
      status: 'pending',
    },
  ],
  extractedItems: [],
  progressPercent: 0,
};
