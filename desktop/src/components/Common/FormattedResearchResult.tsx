import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  ExternalLink,
  FileText,
  Filter,
  Globe,
  ListChecks,
  MessageSquare,
  Play,
  Send,
  ShieldAlert,
  ShoppingBag,
  Sparkles,
  Table2,
  X,
} from 'lucide-react';
import { backendClient, type BackendTask } from '@/services/backendClient';
import { SearchProgressAnimation } from '@/components/Common/SearchProgressAnimation';

interface FormattedResearchResultProps {
  task: BackendTask;
  onOpenUrlInBrowser: (url: string) => void;
  onResumeTask?: (taskId: string) => void;
  onExportReport: (
    task: BackendTask,
    format: 'pdf' | 'xlsx' | 'csv' | 'json' | 'markdown'
  ) => void;
}

interface FollowUpEntry {
  question: string;
  answer: string;
  matchingProducts: Array<{
    name: string;
    price?: string;
    source?: string;
    url: string;
    details?: string;
  }>;
  usedAi: boolean;
}

function getHostname(rawUrl: string): string {
  try {
    return new URL(rawUrl).hostname.replace(/^www\./i, '');
  } catch {
    return rawUrl.slice(0, 40);
  }
}

function renderFormattedInline(text: string): React.ReactNode {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} style={{ color: 'var(--text-main)', fontWeight: 600 }}>
          {part.slice(2, -2)}
        </strong>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

function cleanDisplaySummary(rawSummary: string, productsCount: number, sourcesCount: number): string[] {
  if (!rawSummary || /AI synthesis unavailable/i.test(rawSummary) || /Fallback web extraction only/i.test(rawSummary)) {
    if (productsCount > 0) {
      return [
        `Found ${productsCount} matching option${productsCount === 1 ? '' : 's'} across ${sourcesCount} website${sourcesCount === 1 ? '' : 's'}. Click any item card or website below to view it directly in your browser.`,
      ];
    }
    return sourcesCount > 0
      ? [`Collected live details from ${sourcesCount} website${sourcesCount === 1 ? '' : 's'}.`]
      : [];
  }
  return rawSummary
    .split(/\n+/)
    .map((line) => line.replace(/^[-*•]\s+/, '').trim())
    .filter(Boolean);
}

export const FormattedResearchResult: React.FC<FormattedResearchResultProps> = ({
  task,
  onOpenUrlInBrowser,
  onResumeTask,
  onExportReport,
}) => {
  const [filterText, setFilterText] = useState('');
  const [followUpInput, setFollowUpInput] = useState('');
  const [followUpBusy, setFollowUpBusy] = useState(false);
  const [followUps, setFollowUps] = useState<FollowUpEntry[]>([]);
  const [followUpError, setFollowUpError] = useState<string | null>(null);

  useEffect(() => {
    setFilterText('');
    setFollowUpInput('');
    setFollowUps([]);
    setFollowUpError(null);
  }, [task.id]);

  const result = task.result;
  const isInProgress =
    task.status === 'Pending' || task.status === 'Planning' || task.status === 'Running';

  if (!result) {
    if (task.requires_user_action || task.status === 'Waiting for User') {
      const targetSite = task.visited_urls[0];
      return (
        <div
          className="flex flex-col gap-3 rounded-xl p-4"
          style={{
            background: 'var(--color-warning-soft)',
            border: '1px solid rgba(245, 158, 11, 0.35)',
          }}
        >
          <div className="flex items-center gap-2 text-xs font-semibold" style={{ color: 'var(--text-main)' }}>
            <ShieldAlert size={15} style={{ color: 'var(--color-warning)' }} />
            <span>Verification Required on Website</span>
          </div>
          <p className="m-0 text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
            {task.user_action_reason ||
              task.error_message ||
              'This website requested manual sign-in or human verification. Complete it directly in the Browser tab, then click Resume.'}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            {targetSite && (
              <button
                type="button"
                className="pill-btn"
                onClick={() => onOpenUrlInBrowser(targetSite)}
              >
                <ExternalLink size={11} />
                <span>Open {getHostname(targetSite)} in Browser</span>
              </button>
            )}
            {onResumeTask && (
              <button
                type="button"
                className="primary-btn"
                style={{ height: 30, fontSize: 11.5 }}
                onClick={() => onResumeTask(task.id)}
              >
                <Play size={11} />
                <span>Resume Search</span>
              </button>
            )}
          </div>
        </div>
      );
    }

    if (isInProgress) {
      return (
        <SearchProgressAnimation
          query={task.instruction}
          statusLabel={
            task.status === 'Planning'
              ? 'Creating structured search plan...'
              : task.visited_urls.length > 0
                ? `Scanning ${task.visited_urls.length} website(s)...`
                : 'Searching live websites...'
          }
          progressPercent={task.status === 'Planning' ? 25 : task.visited_urls.length > 0 ? 70 : 45}
          websitesVisited={task.visited_urls}
        />
      );
    }

    return (
      <div
        className="flex flex-col gap-3 rounded-xl p-4"
        style={{
          background: 'var(--bg-input)',
          border: '1px solid var(--border-subtle)',
        }}
      >
        <div className="flex items-center gap-2 text-xs font-medium" style={{ color: 'var(--text-main)' }}>
          {task.error_message ? (
            <AlertCircle size={15} style={{ color: 'var(--color-error)' }} />
          ) : (
            <Sparkles size={15} style={{ color: 'var(--text-secondary)' }} />
          )}
          <span>
            {task.error_message ? 'Unable to complete search' : `Status: ${task.status}`}
          </span>
        </div>
        <p className="m-0 text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
          {task.error_message ||
            'Select another search or run a new query above to view formatted answers and site links.'}
        </p>
        {task.visited_urls.length > 0 && (
          <div className="flex flex-wrap gap-1.5 pt-1">
            {task.visited_urls.slice(0, 6).map((url) => (
              <button
                key={url}
                type="button"
                className="pill-btn"
                style={{ height: 24, fontSize: 11 }}
                onClick={() => onOpenUrlInBrowser(url)}
              >
                <Globe size={11} />
                <span>{getHostname(url)}</span>
              </button>
            ))}
          </div>
        )}
      </div>
    );
  }

  const allProducts = result.products ?? [];
  const comparison = result.comparison;
  const keyFindings = result.key_findings ?? [];
  const sources = result.sources?.length ? result.sources : task.visited_urls;
  const limitations = result.limitations ?? [];
  const summaryParagraphs = cleanDisplaySummary(result.summary || '', allProducts.length, sources.length);

  const normalizedFilter = filterText.trim().toLowerCase();
  const filteredProducts = normalizedFilter
    ? allProducts.filter((p) => {
        const blob = `${p.name} ${p.price} ${p.source ?? ''} ${p.details ?? ''} ${p.url}`.toLowerCase();
        return blob.includes(normalizedFilter);
      })
    : allProducts;

  const filteredRows =
    comparison && normalizedFilter
      ? comparison.rows.filter((row) =>
          Object.values(row).some((val) => String(val ?? '').toLowerCase().includes(normalizedFilter))
        )
      : comparison?.rows ?? [];

  const handleAskFollowUp = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = followUpInput.trim();
    if (!q || followUpBusy) return;
    setFollowUpBusy(true);
    setFollowUpError(null);
    try {
      const res = await backendClient.askTaskFollowUp(task.id, { question: q });
      setFollowUps((prev) => [
        ...prev,
        {
          question: q,
          answer: res.answer,
          matchingProducts: res.matching_products ?? [],
          usedAi: res.used_ai,
        },
      ]);
      setFollowUpInput('');
    } catch (err) {
      setFollowUpError(err instanceof Error ? err.message : 'Unable to answer follow-up.');
    } finally {
      setFollowUpBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      {/* 1. Direct Answer Overview */}
      <div
        className="flex flex-col gap-2.5 rounded-xl p-4"
        style={{
          background: 'var(--bg-input)',
          border: '1px solid var(--border-subtle)',
        }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <FileText size={14} style={{ color: 'var(--text-main)' }} />
            <span className="text-[13px] font-semibold tracking-tight" style={{ color: 'var(--text-main)' }}>
              {result.objective || task.instruction}
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            {result.used_ai && <span className="preview-tag">AI Answer</span>}
            <span className="preview-tag">{sources.length} websites</span>
          </div>
        </div>

        <div className="flex flex-col gap-2 text-[13px] leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
          {summaryParagraphs.length > 0 ? (
            summaryParagraphs.map((para, idx) => (
              <p key={idx} className="m-0">
                {renderFormattedInline(para)}
              </p>
            ))
          ) : (
            <p className="m-0">No summary available yet.</p>
          )}
        </div>
      </div>

      {/* Interactive Filter + Follow-Up Question Bar */}
      <div className="grid grid-cols-1 gap-2 md:grid-cols-[240px_minmax(0,1fr)]">
        <div className="relative flex items-center">
          <Filter
            size={13}
            className="pointer-events-none absolute left-3"
            style={{ color: 'var(--text-muted)' }}
          />
          <input
            type="text"
            className="form-input w-full pl-8 pr-7"
            value={filterText}
            onChange={(e) => setFilterText(e.target.value)}
            placeholder="Filter items, price, or site..."
            aria-label="Filter results"
          />
          {filterText && (
            <button
              type="button"
              onClick={() => setFilterText('')}
              className="absolute right-2 rounded p-0.5"
              style={{ color: 'var(--text-muted)' }}
              aria-label="Clear filter"
            >
              <X size={12} />
            </button>
          )}
        </div>

        <form className="flex items-center gap-2" onSubmit={(e) => void handleAskFollowUp(e)}>
          <div className="relative flex flex-1 items-center">
            <MessageSquare
              size={13}
              className="pointer-events-none absolute left-3"
              style={{ color: 'var(--text-muted)' }}
            />
            <input
              type="text"
              className="form-input w-full pl-8"
              value={followUpInput}
              onChange={(e) => setFollowUpInput(e.target.value)}
              placeholder="Ask a follow-up (e.g. cheapest option, only under ₹150)..."
              aria-label="Follow-up question"
            />
          </div>
          <button
            type="submit"
            className="pill-btn shrink-0"
            style={{ height: 34 }}
            disabled={followUpBusy || !followUpInput.trim()}
          >
            <Send size={12} />
            <span>{followUpBusy ? 'Thinking...' : 'Ask'}</span>
          </button>
        </form>
      </div>

      {followUpError && <div className="alert-banner">{followUpError}</div>}

      {/* Follow-Up Q&A Responses */}
      {followUps.length > 0 && (
        <div className="flex flex-col gap-2">
          {followUps.map((entry, i) => (
            <div
              key={i}
              className="flex flex-col gap-2 rounded-xl p-3.5"
              style={{
                background: 'var(--bg-card-elevated)',
                border: '1px solid var(--border-strong)',
              }}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold" style={{ color: 'var(--text-main)' }}>
                  Q: {entry.question}
                </span>
                <span className="preview-tag">{entry.usedAi ? 'AI Follow-Up' : 'Filtered'}</span>
              </div>
              <p className="m-0 text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                {entry.answer}
              </p>
              {entry.matchingProducts.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {entry.matchingProducts.map((mp, idx) => (
                    <button
                      key={`${mp.url}-${idx}`}
                      type="button"
                      className="pill-btn"
                      style={{ height: 24, fontSize: 11 }}
                      onClick={() => onOpenUrlInBrowser(mp.url)}
                    >
                      <ExternalLink size={10} />
                      <span className="max-w-[200px] truncate">
                        {mp.name} {mp.price ? `(${mp.price})` : ''}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* 2. Top Matching Products & Websites */}
      {filteredProducts.length > 0 && (
        <div className="flex flex-col gap-2.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5 text-xs font-semibold" style={{ color: 'var(--text-main)' }}>
              <ShoppingBag size={13} />
              <span>
                Matching Results ({filteredProducts.length}
                {normalizedFilter ? ` of ${allProducts.length}` : ''})
              </span>
            </div>
            <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
              Opens directly in Browser
            </span>
          </div>

          <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
            {filteredProducts.slice(0, 8).map((prod, idx) => (
              <div
                key={`${prod.url}-${idx}`}
                className="flex gap-3 rounded-xl p-3 transition-colors"
                style={{
                  background: 'var(--bg-input)',
                  border: '1px solid var(--border-subtle)',
                }}
              >
                {prod.image && (
                  <img
                    src={prod.image}
                    alt={prod.name}
                    className="h-16 w-16 shrink-0 rounded-lg bg-white object-contain p-1"
                    style={{ border: '1px solid var(--border-subtle)' }}
                  />
                )}

                <div className="flex min-w-0 flex-1 flex-col justify-between gap-2">
                  <div className="flex flex-col gap-1">
                    <div className="flex items-start justify-between gap-2">
                      <span
                        className="text-xs font-medium leading-snug line-clamp-2"
                        style={{ color: 'var(--text-main)' }}
                      >
                        {idx + 1}. {prod.name}
                      </span>
                      <span className="status-badge completed shrink-0">
                        {prod.price && prod.price !== 'Not available' ? prod.price : 'See site'}
                      </span>
                    </div>

                    {prod.details && (
                      <p
                        className="m-0 text-[11px] leading-relaxed line-clamp-2"
                        style={{ color: 'var(--text-secondary)' }}
                      >
                        {prod.details}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-0.5">
                    <span
                      className="truncate text-[11px]"
                      style={{ color: 'var(--text-muted)' }}
                      title={prod.url}
                    >
                      {getHostname(prod.url)}
                    </span>
                    <button
                      type="button"
                      className="pill-btn shrink-0"
                      style={{ height: 24, fontSize: 11, padding: '0 8px' }}
                      onClick={() => onOpenUrlInBrowser(prod.url)}
                    >
                      <ExternalLink size={10} />
                      <span>Visit Website</span>
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {normalizedFilter && filteredProducts.length === 0 && allProducts.length > 0 && (
        <div className="alert-banner">No matching items for "{filterText}". Clear filter to show all {allProducts.length} items.</div>
      )}

      {/* 3. Side-by-Side Comparison Table */}
      {comparison && filteredRows.length > 0 && (
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5 text-xs font-semibold" style={{ color: 'var(--text-main)' }}>
              <Table2 size={13} />
              <span>Comparison Table ({filteredRows.length})</span>
            </div>
            {comparison.missing_fields_count > 0 && (
              <span className="preview-tag">
                {comparison.missing_fields_count} missing fields noted
              </span>
            )}
          </div>

          <div
            className="overflow-x-auto rounded-xl"
            style={{
              border: '1px solid var(--border-subtle)',
              background: 'var(--bg-input)',
            }}
          >
            <table className="w-full border-collapse text-left text-[12px]">
              <thead>
                <tr style={{ background: 'var(--bg-card)' }}>
                  {comparison.columns.map((col) => (
                    <th
                      key={col}
                      className="px-3 py-2 font-semibold capitalize whitespace-nowrap"
                      style={{
                        color: 'var(--text-main)',
                        borderBottom: '1px solid var(--border-subtle)',
                      }}
                    >
                      {col}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filteredRows.map((row, idx) => (
                  <tr
                    key={idx}
                    style={{
                      background: idx % 2 === 1 ? 'rgba(255,255,255,0.015)' : 'transparent',
                    }}
                  >
                    {comparison.columns.map((col) => {
                      const cellVal = String(row[col] ?? 'Not available');
                      const isHttpLink = /^https?:\/\//i.test(cellVal);
                      return (
                        <td
                          key={col}
                          className="px-3 py-2 align-top"
                          style={{
                            borderBottom:
                              idx === filteredRows.length - 1
                                ? 'none'
                                : '1px solid var(--border-subtle)',
                            color: 'var(--text-secondary)',
                          }}
                        >
                          {isHttpLink ? (
                            <button
                              type="button"
                              className="pill-btn"
                              style={{ height: 22, fontSize: 10.5, padding: '0 7px' }}
                              onClick={() => onOpenUrlInBrowser(cellVal)}
                            >
                              <ExternalLink size={10} />
                              <span>{getHostname(cellVal)}</span>
                            </button>
                          ) : (
                            cellVal
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 4. Key Takeaways */}
      {keyFindings.length > 0 && (
        <div
          className="flex flex-col gap-2 rounded-xl p-3.5"
          style={{
            background: 'var(--bg-input)',
            border: '1px solid var(--border-subtle)',
          }}
        >
          <div className="flex items-center gap-1.5 text-xs font-semibold" style={{ color: 'var(--text-main)' }}>
            <ListChecks size={13} />
            <span>Key Takeaways</span>
          </div>
          <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
            {keyFindings.slice(0, 6).map((finding, i) => (
              <li
                key={i}
                className="flex items-start gap-2 text-xs leading-relaxed"
                style={{ color: 'var(--text-secondary)' }}
              >
                <CheckCircle2
                  size={13}
                  className="mt-0.5 shrink-0"
                  style={{ color: 'var(--color-success)' }}
                />
                <span>{renderFormattedInline(finding)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* 5. Recommendation / Conclusion */}
      {result.conclusion && (
        <div
          className="flex flex-col gap-1.5 rounded-xl p-3.5"
          style={{
            background: 'var(--bg-card-elevated)',
            border: '1px solid var(--border-strong)',
          }}
        >
          <span className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
            Bottom Line
          </span>
          <p className="m-0 text-xs leading-relaxed" style={{ color: 'var(--text-main)' }}>
            {renderFormattedInline(result.conclusion)}
          </p>
        </div>
      )}

      {/* 6. Verified Websites & Notes */}
      {(sources.length > 0 || limitations.length > 0) && (
        <div className="flex flex-col gap-2 pt-1">
          {sources.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-medium" style={{ color: 'var(--text-muted)' }}>
                Websites ({sources.length}):
              </span>
              {sources.map((src) => (
                <button
                  key={src}
                  type="button"
                  className="pill-btn"
                  style={{ height: 24, fontSize: 11, padding: '0 8px' }}
                  onClick={() => onOpenUrlInBrowser(src)}
                  title={src}
                >
                  <Globe size={10} />
                  <span>{getHostname(src)}</span>
                </button>
              ))}
            </div>
          )}

          {limitations.length > 0 && (
            <div className="text-[11px] leading-relaxed" style={{ color: 'var(--text-muted)' }}>
              <strong>Note:</strong> {limitations.join(' • ')}
            </div>
          )}
        </div>
      )}

      {/* 7. Export Formats */}
      <div
        className="flex flex-wrap items-center gap-1.5 pt-2"
        style={{ borderTop: '1px solid var(--border-subtle)' }}
      >
        <span className="mr-1 text-[11px] font-medium" style={{ color: 'var(--text-muted)' }}>
          Export:
        </span>
        {(['pdf', 'xlsx', 'csv', 'markdown', 'json'] as const).map((fmt) => (
          <button
            key={fmt}
            type="button"
            className="pill-btn"
            onClick={() => onExportReport(task, fmt)}
          >
            <Download size={11} />
            <span>{fmt.toUpperCase()}</span>
          </button>
        ))}
      </div>
    </div>
  );
};
