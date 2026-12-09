import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import {
  Activity,
  Camera,
  CheckCircle2,
  Circle,
  Compass,
  ExternalLink,
  FileSearch,
  Sparkles,
  Square,
} from 'lucide-react';
import type {
  AgentActivityState,
  BrowserTabState,
  PageInspectionResult,
  UserPreferences,
} from '@shared/types/agentx';
import { backendClient } from '@/services/backendClient';
import { SpinnerSvg } from '@/components/Common/Icons';
import { SearchProgressAnimation } from '@/components/Common/SearchProgressAnimation';

interface ActivityPanelProps {
  activity: AgentActivityState;
  activeTab: BrowserTabState | null;
  preferences: UserPreferences;
  onInspectActivePage: () => Promise<PageInspectionResult | null>;
  onCaptureActiveScreenshot: () => Promise<string | null>;
  onOpenUrlInBrowser?: (url: string) => void;
  onOpenFullReport?: () => void;
  onStopTask: () => void;
}

export const ActivityPanel: React.FC<ActivityPanelProps> = ({
  activity,
  activeTab,
  preferences,
  onInspectActivePage,
  onCaptureActiveScreenshot,
  onOpenUrlInBrowser,
  onOpenFullReport,
  onStopTask,
}) => {
  const [inspecting, setInspecting] = useState(false);
  const [inspectionMode, setInspectionMode] = useState<'summary' | 'contacts' | 'prices'>('summary');
  const [pageData, setPageData] = useState<PageInspectionResult | null>(null);
  const [inspectError, setInspectError] = useState<string | null>(null);
  const [visionResult, setVisionResult] = useState<{
    model: string;
    content: string;
    reasoning?: string | null;
  } | null>(null);

  useEffect(() => {
    setPageData(null);
    setVisionResult(null);
    setInspectError(null);
  }, [activeTab?.id]);

  const completedSteps = activity.steps.filter((s) => s.status === 'completed').length;
  const pendingSteps = activity.steps.filter((s) => s.status !== 'completed').length;

  const handleRunPageInspection = async (mode: 'summary' | 'contacts' | 'prices') => {
    setInspectionMode(mode);
    setInspecting(true);
    setInspectError(null);
    setVisionResult(null);
    try {
      const result = await onInspectActivePage();
      if (!result) {
        setInspectError('Open a webpage tab first to extract page content.');
        setPageData(null);
      } else {
        setPageData(result);
      }
    } catch {
      setInspectError('Unable to inspect the active page.');
    } finally {
      setInspecting(false);
    }
  };

  const handleAnalyzeScreenshot = async () => {
    setInspecting(true);
    setInspectError(null);
    setPageData(null);
    setVisionResult(null);
    try {
      const dataUrl = await onCaptureActiveScreenshot();
      if (!dataUrl) {
        setInspectError('Open a live webpage tab in Electron to capture a screenshot.');
        return;
      }
      const res = await backendClient.analyzeVision({
        prompt:
          'Analyze this webpage screenshot. Summarize the main visible sections, products, prices, or calls-to-action accurately without inventing unseen text.',
        image_data_url: dataUrl,
        provider_id: preferences.aiProvider,
        model: preferences.visionModel,
        base_url: preferences.aiBaseUrl,
        enable_thinking: true,
      });
      setVisionResult({
        model: res.model,
        content: res.content,
        reasoning: res.reasoning_content,
      });
    } catch (err) {
      setInspectError(
        err instanceof Error
          ? err.message
          : 'Screenshot analysis failed (ensure NVIDIA_API_KEY is set in backend/.env).'
      );
    } finally {
      setInspecting(false);
    }
  };

  return (
    <motion.aside
      initial={{ width: 0, opacity: 0, x: 24 }}
      animate={{ width: 336, opacity: 1, x: 0 }}
      exit={{ width: 0, opacity: 0, x: 24 }}
      transition={{ duration: 0.26, ease: [0.16, 1, 0.3, 1] }}
      className="activity-panel"
      aria-label="AI Assistant and Activity Panel"
    >
      <div className="activity-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <Activity size={14} strokeWidth={1.7} />
          <span style={{ fontSize: 13, fontWeight: 500 }}>AI Assistant</span>
        </div>
        <span className={`status-badge ${activity.isRunning ? 'running' : ''}`}>
          <span className={`status-dot ${activity.isRunning ? 'pulsing' : 'neutral'}`} />
          {activity.isRunning ? 'Running' : 'Ready'}
        </span>
      </div>

      <div className="activity-body">
        {/* Live Page Assistant Controls (Phase 2 DOM Inspection) */}
        {activeTab && !activeTab.isNewTab && (
          <div className="activity-section">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span className="activity-section-label">Active Tab Copilot</span>
              <Sparkles size={12} strokeWidth={1.7} style={{ color: 'var(--text-muted)' }} />
            </div>
            <div
              style={{
                fontSize: 11.5,
                color: 'var(--text-secondary)',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
              title={activeTab.url}
            >
              {activeTab.title || activeTab.url}
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              <button
                type="button"
                className="pill-btn"
                style={{ height: 27, fontSize: 11 }}
                disabled={inspecting}
                onClick={() => void handleRunPageInspection('summary')}
              >
                <FileSearch size={11} strokeWidth={1.7} />
                <span>Inspect Page</span>
              </button>
              <button
                type="button"
                className="pill-btn"
                style={{ height: 27, fontSize: 11 }}
                disabled={inspecting}
                onClick={() => void handleRunPageInspection('contacts')}
              >
                <span>Find Contacts</span>
              </button>
              <button
                type="button"
                className="pill-btn"
                style={{ height: 27, fontSize: 11 }}
                disabled={inspecting}
                onClick={() => void handleRunPageInspection('prices')}
              >
                <span>Extract Prices</span>
              </button>
              <button
                type="button"
                className="pill-btn"
                style={{ height: 27, fontSize: 11 }}
                disabled={inspecting}
                onClick={() => void handleAnalyzeScreenshot()}
                title={`Analyze visual screenshot using ${preferences.visionModel}`}
              >
                <Camera size={11} strokeWidth={1.7} />
                <span>Analyze Screenshot</span>
              </button>
            </div>

            {visionResult && !inspecting && (
              <div
                style={{
                  padding: '8px 10px',
                  borderRadius: 8,
                  background: 'var(--bg-input)',
                  border: '1px solid var(--border-subtle)',
                  fontSize: 11.5,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 6,
                }}
              >
                <div style={{ fontWeight: 500, color: 'var(--text-main)' }}>
                  Visual Agent ({visionResult.model})
                </div>
                <div style={{ color: 'var(--text-secondary)', lineHeight: 1.45, whiteSpace: 'pre-wrap' }}>
                  {visionResult.content}
                </div>
              </div>
            )}

            {inspecting && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11.5 }}>
                <SpinnerSvg size={12} />
                <span>Reading DOM content...</span>
              </div>
            )}

            {inspectError && (
              <div style={{ fontSize: 11.5, color: 'var(--color-warning)' }}>{inspectError}</div>
            )}

            {pageData && !inspecting && (
              <div
                style={{
                  padding: '8px 10px',
                  borderRadius: 8,
                  background: 'var(--bg-input)',
                  border: '1px solid var(--border-subtle)',
                  fontSize: 11.5,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 6,
                }}
              >
                <div style={{ fontWeight: 500, color: 'var(--text-main)' }}>{pageData.title}</div>
                <div style={{ color: 'var(--text-muted)', fontFamily: 'var(--font-mono)', fontSize: 10.5 }}>
                  {pageData.wordCount} words • {pageData.linksCount} links
                </div>

                {inspectionMode === 'summary' && (
                  <>
                    {pageData.headings.length > 0 && (
                      <div style={{ color: 'var(--text-secondary)' }}>
                        <strong>Headings:</strong> {pageData.headings.slice(0, 4).join(' • ')}
                      </div>
                    )}
                    <div style={{ color: 'var(--text-secondary)', lineHeight: 1.45 }}>
                      {pageData.snippet || 'No visible text extracted.'}
                    </div>
                  </>
                )}

                {inspectionMode === 'contacts' && (
                  <div style={{ color: 'var(--text-secondary)' }}>
                    <div>
                      <strong>Emails:</strong>{' '}
                      {pageData.emailsFound.length > 0
                        ? pageData.emailsFound.join(', ')
                        : 'Not available'}
                    </div>
                    <div style={{ marginTop: 4 }}>
                      <strong>Phones:</strong>{' '}
                      {pageData.phonesFound.length > 0
                        ? pageData.phonesFound.join(', ')
                        : 'Not available'}
                    </div>
                  </div>
                )}

                {inspectionMode === 'prices' && (
                  <div style={{ color: 'var(--text-secondary)' }}>
                    <strong>Detected Prices:</strong>{' '}
                    {pageData.priceMentions.length > 0
                      ? pageData.priceMentions.join(', ')
                      : 'No currency prices detected on visible page'}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {activity.isRunning ? (
          <SearchProgressAnimation
            compact
            query={activity.taskTitle}
            statusLabel={activity.statusLabel}
            progressPercent={activity.progressPercent}
            websitesVisited={activity.websitesVisited}
          />
        ) : activity.taskId === null ? (
          <motion.div
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.25, delay: 0.08 }}
            className="activity-section"
          >
            <div className="flex items-center gap-3">
              <div className="relative flex h-9 w-9 shrink-0 items-center justify-center">
                <motion.span
                  animate={{ scale: [1, 1.35, 1], opacity: [0.35, 0.06, 0.35] }}
                  transition={{ duration: 2.4, repeat: Infinity, ease: 'easeInOut' }}
                  className="absolute inset-0 rounded-full"
                  style={{ background: 'var(--primary)' }}
                />
                <span
                  className="relative flex h-8 w-8 items-center justify-center rounded-full"
                  style={{
                    background: 'var(--bg-input)',
                    border: '1px solid var(--border-strong)',
                    color: 'var(--text-main)',
                  }}
                >
                  <Sparkles size={14} strokeWidth={1.7} />
                </span>
              </div>
              <div className="min-w-0">
                <div className="text-xs font-semibold" style={{ color: 'var(--text-main)' }}>
                  AI Assistant Ready
                </div>
                <div className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                  Search from the bar or open any webpage to inspect prices &amp; screenshots.
                </div>
              </div>
            </div>
          </motion.div>
        ) : (
          <div className="activity-section">
            <div className="activity-section-label">Current Task</div>
            <div style={{ fontSize: 12.5, fontWeight: 500, lineHeight: 1.45 }}>
              {activity.taskTitle}
            </div>
            <div style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
              {activity.statusLabel}
            </div>

            <div className="progress-track" aria-label="Task progress">
              <div
                className={`progress-fill ${activity.isRunning ? 'running' : ''}`}
                style={{ width: `${activity.progressPercent}%` }}
              />
            </div>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                fontSize: 11,
                color: 'var(--text-muted)',
                fontFamily: 'var(--font-mono)',
              }}
            >
              <span>Progress</span>
              <span>{activity.progressPercent}%</span>
            </div>
          </div>
        )}

        <div className="activity-section">
          <div className="activity-section-label">Browser Adapter</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12 }}>
            <Compass size={14} strokeWidth={1.65} style={{ flexShrink: 0 }} />
            <span>{activity.currentBrowser}</span>
          </div>
        </div>

        <div className="activity-section">
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
            }}
          >
            <span className="activity-section-label">Execution Steps</span>
            <span style={{ fontSize: 11, color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
              {completedSteps}/{completedSteps + pendingSteps}
            </span>
          </div>

          <div className="list-stack" style={{ gap: 8 }}>
            {activity.steps.map((step) => (
              <div key={step.id} className={`step-item ${step.status}`}>
                {step.status === 'completed' ? (
                  <CheckCircle2
                    size={14}
                    strokeWidth={1.7}
                    style={{ color: 'var(--color-success)', marginTop: 2, flexShrink: 0 }}
                  />
                ) : step.status === 'in_progress' ? (
                  <SpinnerSvg size={14} />
                ) : (
                  <Circle
                    size={14}
                    strokeWidth={1.65}
                    style={{ color: 'var(--text-muted)', marginTop: 2, flexShrink: 0 }}
                  />
                )}
                <div>
                  <div>{step.label}</div>
                  {step.detail && (
                    <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{step.detail}</div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="activity-section">
          <div className="activity-section-label">
            Websites Visited ({activity.websitesVisited.length})
          </div>
          {activity.websitesVisited.length === 0 ? (
            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>No websites opened yet.</div>
          ) : (
            <div className="list-stack" style={{ gap: 6 }}>
              {activity.websitesVisited.map((site) => {
                let host = site;
                try {
                  host = new URL(site).hostname.replace(/^www\./i, '');
                } catch {
                  // fallback
                }
                return (
                  <button
                    key={site}
                    type="button"
                    onClick={() => onOpenUrlInBrowser?.(site)}
                    title={site}
                    className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-[11.5px] transition-colors"
                    style={{
                      background: 'var(--bg-input)',
                      border: '1px solid var(--border-subtle)',
                      color: 'var(--text-secondary)',
                    }}
                  >
                    <span className="truncate">{host}</span>
                    <ExternalLink size={11} strokeWidth={1.65} style={{ flexShrink: 0 }} />
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="activity-section">
          <div className="activity-section-label">
            Extracted Output ({activity.extractedItems.length})
          </div>
          {activity.extractedItems.length === 0 ? (
            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              Structured findings and answers will appear here.
            </div>
          ) : (
            <div className="list-stack" style={{ gap: 8 }}>
              {activity.extractedItems.map((item, idx) => (
                <div
                  key={`${item.label}-${idx}`}
                  className="rounded-lg p-2.5 text-xs"
                  style={{
                    background: 'var(--bg-input)',
                    border: '1px solid var(--border-subtle)',
                  }}
                >
                  <div
                    className="mb-1 text-[11px] font-semibold uppercase tracking-wide"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    {item.label}
                  </div>
                  <div
                    className="leading-relaxed whitespace-pre-line"
                    style={{ color: 'var(--text-main)' }}
                  >
                    {item.value}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <div style={{ padding: 12, borderTop: '1px solid var(--border-subtle)', display: 'flex', flexDirection: 'column', gap: 8 }}>
        {onOpenFullReport && activity.taskId && !activity.isRunning && (
          <button
            type="button"
            className="primary-btn"
            style={{ width: '100%', height: 34 }}
            onClick={onOpenFullReport}
          >
            <span>Open Full Web Results &amp; Comparison</span>
          </button>
        )}
        <button
          type="button"
          className="stop-task-btn"
          onClick={onStopTask}
          disabled={!activity.isRunning}
        >
          <Square size={12} strokeWidth={1.8} />
          <span>Stop Task</span>
        </button>
      </div>
    </motion.aside>
  );
};
