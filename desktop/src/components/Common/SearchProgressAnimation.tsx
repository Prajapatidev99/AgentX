import React from 'react';
import { motion } from 'motion/react';
import { CheckCircle2, Globe, Search, Sparkles } from 'lucide-react';

interface SearchProgressAnimationProps {
  query: string;
  statusLabel: string;
  progressPercent: number;
  websitesVisited?: string[];
  compact?: boolean;
}

const STAGES = [
  { key: 'plan', label: 'Understanding Query', threshold: 10 },
  { key: 'search', label: 'Scanning Websites', threshold: 35 },
  { key: 'extract', label: 'Reading Prices & Details', threshold: 65 },
  { key: 'format', label: 'Building Clean Answer', threshold: 88 },
];

function hostnameOf(rawUrl: string): string {
  try {
    return new URL(rawUrl).hostname.replace(/^www\./i, '');
  } catch {
    return rawUrl.slice(0, 32);
  }
}

export const SearchProgressAnimation: React.FC<SearchProgressAnimationProps> = ({
  query,
  statusLabel,
  progressPercent,
  websitesVisited = [],
  compact = false,
}) => {
  const pct = Math.min(100, Math.max(8, progressPercent));

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
      className="flex flex-col gap-3.5 rounded-xl p-4"
      style={{
        background: 'var(--bg-input)',
        border: '1px solid var(--border-subtle)',
      }}
    >
      {/* Animated Radar Orb + Live Status */}
      <div className="flex items-center gap-3">
        <div className="relative flex h-10 w-10 shrink-0 items-center justify-center">
          <motion.span
            animate={{ scale: [1, 1.35, 1], opacity: [0.45, 0.08, 0.45] }}
            transition={{ duration: 1.8, repeat: Infinity, ease: 'easeInOut' }}
            className="absolute inset-0 rounded-full"
            style={{ background: 'var(--primary)' }}
          />
          <motion.div
            animate={{ rotate: 360 }}
            transition={{ duration: 4, repeat: Infinity, ease: 'linear' }}
            className="relative flex h-9 w-9 items-center justify-center rounded-full"
            style={{
              background: 'var(--bg-card)',
              border: '1px solid var(--border-strong)',
              color: 'var(--text-main)',
            }}
          >
            <Sparkles size={15} strokeWidth={1.8} />
          </motion.div>
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <span className="truncate text-xs font-semibold" style={{ color: 'var(--text-main)' }}>
              Searching: {query}
            </span>
            <span
              className="shrink-0 font-mono text-[11px]"
              style={{ color: 'var(--text-muted)' }}
            >
              {pct}%
            </span>
          </div>
          <motion.div
            key={statusLabel}
            initial={{ opacity: 0, x: -4 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.2 }}
            className="mt-0.5 truncate text-[11.5px]"
            style={{ color: 'var(--text-secondary)' }}
          >
            {statusLabel}
          </motion.div>
        </div>
      </div>

      {/* Smooth Animated Progress Bar */}
      <div className="progress-track">
        <motion.div
          className="progress-fill running"
          initial={{ width: '10%' }}
          animate={{ width: `${pct}%` }}
          transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
        />
      </div>

      {/* Stage Pills */}
      {!compact && (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {STAGES.map((stage, idx) => {
            const done = pct >= (STAGES[idx + 1]?.threshold ?? 101);
            const active = !done && pct >= stage.threshold;
            return (
              <motion.div
                key={stage.key}
                animate={{
                  opacity: done || active ? 1 : 0.45,
                  scale: active ? 1.02 : 1,
                }}
                transition={{ duration: 0.2 }}
                className="flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-[11px]"
                style={{
                  background: active ? 'var(--bg-card-elevated)' : 'var(--bg-card)',
                  border: `1px solid ${active ? 'var(--border-strong)' : 'var(--border-subtle)'}`,
                  color: done || active ? 'var(--text-main)' : 'var(--text-muted)',
                }}
              >
                {done ? (
                  <CheckCircle2 size={12} style={{ color: 'var(--color-success)', flexShrink: 0 }} />
                ) : active ? (
                  <motion.span
                    animate={{ rotate: 360 }}
                    transition={{ duration: 1.6, repeat: Infinity, ease: 'linear' }}
                    className="inline-flex shrink-0"
                  >
                    <Search size={11} />
                  </motion.span>
                ) : (
                  <span
                    className="h-2 w-2 shrink-0 rounded-full"
                    style={{ background: 'var(--border-strong)' }}
                  />
                )}
                <span className="truncate font-medium">{stage.label}</span>
              </motion.div>
            );
          })}
        </div>
      )}

      {/* Live Discovered Website Chips */}
      {websitesVisited.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
            Checking sites:
          </span>
          {websitesVisited.slice(0, 6).map((url, idx) => (
            <motion.span
              key={url}
              initial={{ opacity: 0, scale: 0.85 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.2, delay: idx * 0.04 }}
              className="preview-tag inline-flex items-center gap-1"
            >
              <Globe size={10} />
              <span>{hostnameOf(url)}</span>
            </motion.span>
          ))}
        </div>
      )}

      {/* Shimmer Preview Placeholders */}
      {!compact && (
        <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
          {[0, 1].map((card) => (
            <motion.div
              key={card}
              animate={{ opacity: [0.45, 0.8, 0.45] }}
              transition={{ duration: 1.4, repeat: Infinity, delay: card * 0.25 }}
              className="flex items-center gap-3 rounded-xl p-3"
              style={{
                background: 'var(--bg-card)',
                border: '1px solid var(--border-subtle)',
              }}
            >
              <div
                className="h-12 w-12 shrink-0 rounded-lg"
                style={{ background: 'var(--bg-muted)' }}
              />
              <div className="flex flex-1 flex-col gap-2">
                <div className="h-3 w-3/4 rounded" style={{ background: 'var(--bg-muted)' }} />
                <div className="h-2.5 w-1/2 rounded" style={{ background: 'var(--bg-muted)' }} />
              </div>
            </motion.div>
          ))}
        </div>
      )}
    </motion.div>
  );
};
