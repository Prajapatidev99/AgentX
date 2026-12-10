import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Cpu,
  Eye,
  EyeOff,
  Globe,
  KeyRound,
  RefreshCw,
  RotateCcw,
  Save,
  Send,
  Shield,
  Sliders,
  Trash2,
} from 'lucide-react';
import type {
  AIProviderId,
  BrowserEngine,
  SearchEngineId,
  ThemeMode,
  UserPreferences,
} from '@shared/types/agentx';
import { DEFAULT_PREFERENCES } from '@/services/desktopBridge';
import {
  AIStatusPayload,
  ProviderKeySummary,
  backendClient,
} from '@/services/backendClient';
import { TEAM } from '@/components/ui/xevrion-avatar-stack';

interface SettingsViewProps {
  preferences: UserPreferences;
  onSavePreferences: (next: UserPreferences) => Promise<void>;
}

const PROVIDER_DEFAULTS: Record<AIProviderId, { baseUrl: string; sampleModel: string }> = {
  'nvidia-nim': {
    baseUrl: 'https://integrate.api.nvidia.com/v1',
    sampleModel: 'nvidia/nemotron-3.5-lightning-30b-a3b',
  },
  'hosted-proxy': {
    baseUrl: 'https://agentx-ai-proxy.prajapatidev9974.workers.dev/v1',
    sampleModel: 'nvidia/nemotron-3.5-lightning-30b-a3b',
  },
  gemini: {
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    sampleModel: 'gemini-2.5-flash',
  },
  groq: {
    baseUrl: 'https://api.groq.com/openai/v1',
    sampleModel: 'qwen-qwq-32b',
  },
  'custom-openai': {
    baseUrl: 'http://127.0.0.1:11434/v1',
    sampleModel: 'qwen2.5:14b',
  },
};

export const SettingsView: React.FC<SettingsViewProps> = ({
  preferences,
  onSavePreferences,
}) => {
  const [draft, setDraft] = useState<UserPreferences>(preferences);
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [healthStatus, setHealthStatus] = useState<string | null>(null);
  const [aiStatus, setAiStatus] = useState<AIStatusPayload | null>(null);
  const [checkingHealth, setCheckingHealth] = useState(false);
  const [testPrompt, setTestPrompt] = useState('Reply with one short sentence confirming AgentX connection.');
  const [testOutput, setTestOutput] = useState<string | null>(null);
  const [testingPrompt, setTestingPrompt] = useState(false);
  const [apiKeySummaries, setApiKeySummaries] = useState<Record<string, ProviderKeySummary>>({});
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [showApiKey, setShowApiKey] = useState(false);
  const [savingKey, setSavingKey] = useState(false);
  const [keyFeedback, setKeyFeedback] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    void backendClient
      .getApiKeys()
      .then((res) => setApiKeySummaries(res.keys))
      .catch(() => {
        // ignore in web preview when sidecar is offline
      });
  }, []);

  const handleProviderChange = (provider: AIProviderId) => {
    const preset = PROVIDER_DEFAULTS[provider];
    setApiKeyInput('');
    setKeyFeedback(null);
    setDraft((prev) => ({
      ...prev,
      aiProvider: provider,
      aiBaseUrl: preset.baseUrl,
      aiModel: preset.sampleModel,
    }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSaveMessage(null);
    try {
      await onSavePreferences(draft);
      setSaveMessage('Configuration saved to local desktop preferences.');
    } catch {
      setSaveMessage('Failed to save configuration.');
    } finally {
      setSaving(false);
    }
  };

  const handleReset = async () => {
    setDraft({ ...DEFAULT_PREFERENCES });
    await onSavePreferences({ ...DEFAULT_PREFERENCES });
    setSaveMessage('Restored default configuration.');
  };

  const handleCheckBackendAndAi = async () => {
    setCheckingHealth(true);
    setHealthStatus(null);
    setAiStatus(null);
    try {
      const health = await backendClient.health();
      setHealthStatus(
        `FastAPI OK • Key: ${health.masked_nvidia_key} • Max browsers: ${health.max_concurrent_browsers}`
      );
      const status = await backendClient.getAiStatus(
        draft.aiProvider,
        draft.aiModel,
        draft.aiBaseUrl
      );
      setAiStatus(status);
    } catch (err) {
      setHealthStatus(
        err instanceof Error
          ? `Backend check failed: ${err.message}`
          : 'Local FastAPI backend is offline.'
      );
    } finally {
      setCheckingHealth(false);
    }
  };

  const handleTestPrompt = async () => {
    if (!testPrompt.trim()) return;
    setTestingPrompt(true);
    setTestOutput(null);
    try {
      const res = await backendClient.testAiPrompt(
        testPrompt,
        draft.aiProvider,
        draft.aiModel,
        draft.aiBaseUrl
      );
      setTestOutput(`[${res.provider} • ${res.model}] ${res.content}`);
    } catch (err) {
      setTestOutput(err instanceof Error ? `Error: ${err.message}` : 'AI test failed.');
    } finally {
      setTestingPrompt(false);
    }
  };

  const handleSaveApiKey = async () => {
    const trimmed = apiKeyInput.trim();
    if (!trimmed) return;
    setSavingKey(true);
    setKeyFeedback(null);
    try {
      const saved = await backendClient.saveApiKey(draft.aiProvider, trimmed);
      setApiKeyInput('');
      setShowApiKey(false);
      setApiKeySummaries((prev) => ({
        ...prev,
        [saved.provider_id]: {
          configured: saved.configured,
          masked_key: saved.masked_key,
        },
      }));
      setKeyFeedback({
        tone: 'success',
        text: `Saved locally (${saved.masked_key}). Checking model connection...`,
      });
      await handleCheckBackendAndAi();
    } catch (err) {
      setKeyFeedback({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Unable to save API key.',
      });
    } finally {
      setSavingKey(false);
    }
  };

  const handleClearApiKey = async () => {
    setSavingKey(true);
    setKeyFeedback(null);
    try {
      const cleared = await backendClient.clearApiKey(draft.aiProvider);
      setApiKeyInput('');
      setApiKeySummaries((prev) => ({
        ...prev,
        [cleared.provider_id]: {
          configured: cleared.configured,
          masked_key: cleared.masked_key,
        },
      }));
      setKeyFeedback({
        tone: 'success',
        text: 'Removed saved API key for this provider.',
      });
      await handleCheckBackendAndAi();
    } catch (err) {
      setKeyFeedback({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Unable to remove API key.',
      });
    } finally {
      setSavingKey(false);
    }
  };

  const activeKeySummary = apiKeySummaries[draft.aiProvider];
  const keyPlaceholder =
    draft.aiProvider === 'nvidia-nim'
      ? 'Paste NVIDIA NIM key (nvapi-...)'
      : draft.aiProvider === 'gemini'
        ? 'Paste Google Gemini API key (AIza...)'
        : draft.aiProvider === 'groq'
          ? 'Paste Groq API key (gsk_...)'
          : 'Paste API key (optional for local Ollama)';

  return (
    <form className="workspace-container view-animate" onSubmit={handleSubmit}>
      <section className="hero-header">
        <h1 className="hero-title" style={{ fontSize: 22 }}>
          Settings
        </h1>
        <p className="hero-subtitle">
          Configure appearance, AI provider abstraction, browser concurrency, and security rules.
        </p>
      </section>

      {saveMessage && (
        <div className="alert-banner">
          <CheckCircle2
            size={15}
            strokeWidth={1.7}
            style={{ color: 'var(--color-success)', flexShrink: 0 }}
          />
          <span style={{ color: 'var(--text-main)' }}>{saveMessage}</span>
        </div>
      )}

      <div className="settings-grid">
        <section className="panel-card">
          <div className="panel-header">
            <div className="panel-title-wrap">
              <Sliders size={15} strokeWidth={1.65} />
              <h2 className="panel-title">Appearance &amp; Profile</h2>
            </div>
          </div>

          <div className="form-field">
            <label className="form-label" htmlFor="theme-select">
              Theme Mode
            </label>
            <select
              id="theme-select"
              className="form-select"
              value={draft.theme}
              onChange={(e) => setDraft({ ...draft, theme: e.target.value as ThemeMode })}
            >
              <option value="dark">Baroworks Dark</option>
              <option value="light">Baroworks Light</option>
            </select>
          </div>

          <div className="form-field">
            <label className="form-label" htmlFor="profile-name">
              Profile Name
            </label>
            <input
              id="profile-name"
              className="form-input"
              value={draft.profileName}
              maxLength={60}
              onChange={(e) => setDraft({ ...draft, profileName: e.target.value })}
            />
          </div>

          <div className="form-field">
            <span className="form-label">Select Avatar</span>
            <div className="flex flex-wrap items-center gap-2.5 pt-1" role="radiogroup" aria-label="Select Profile Avatar">
              {TEAM.filter((member) => member.avatar).map((member) => {
                const isSelected = draft.profileAvatar === member.avatar;
                return (
                  <button
                    key={member.name}
                    type="button"
                    role="radio"
                    aria-checked={isSelected}
                    title={`Select avatar (${member.name})`}
                    onClick={() => setDraft({ ...draft, profileAvatar: member.avatar })}
                    className="relative h-10 w-10 rounded-full p-0.5 transition-transform hover:scale-105"
                    style={{
                      border: `2px solid ${isSelected ? 'var(--primary)' : 'var(--border-subtle)'}`,
                      background: 'oklch(0.97 0 0)',
                    }}
                  >
                    <img
                      src={member.avatar}
                      alt={member.name}
                      className="size-full rounded-full object-cover"
                    />
                  </button>
                );
              })}

              <button
                type="button"
                role="radio"
                aria-checked={draft.profileAvatar === ''}
                title="Use name initials"
                onClick={() => setDraft({ ...draft, profileAvatar: '' })}
                className="flex h-10 w-10 items-center justify-center rounded-full text-xs font-semibold transition-transform hover:scale-105"
                style={{
                  border: `2px solid ${draft.profileAvatar === '' ? 'var(--primary)' : 'var(--border-subtle)'}`,
                  background: 'var(--bg-muted)',
                  color: 'var(--text-main)',
                }}
              >
                {(draft.profileName || 'AX')
                  .split(' ')
                  .filter(Boolean)
                  .slice(0, 2)
                  .map((p) => p[0]?.toUpperCase() ?? '')
                  .join('') || 'AX'}
              </button>
            </div>
          </div>
        </section>

        <section className="panel-card">
          <div className="panel-header">
            <div className="panel-title-wrap">
              <Globe size={15} strokeWidth={1.65} />
              <h2 className="panel-title">Browser Manager</h2>
            </div>
          </div>

          <div className="form-field">
            <label className="form-label" htmlFor="engine-select">
              Default Browser Engine
            </label>
            <select
              id="engine-select"
              className="form-select"
              value={draft.defaultBrowserEngine}
              onChange={(e) =>
                setDraft({ ...draft, defaultBrowserEngine: e.target.value as BrowserEngine })
              }
            >
              <option value="chromium">Chromium (Primary)</option>
              <option value="firefox">Firefox (Modular Adapter)</option>
              <option value="webkit">WebKit (Modular Adapter)</option>
            </select>
          </div>

          <div className="form-field">
            <label className="form-label" htmlFor="search-engine-select">
              Default Search Engine
            </label>
            <select
              id="search-engine-select"
              className="form-select"
              value={draft.searchEngine}
              onChange={(e) =>
                setDraft({ ...draft, searchEngine: e.target.value as SearchEngineId })
              }
            >
              <option value="duckduckgo">DuckDuckGo (Recommended — Reliable)</option>
              <option value="bing">Bing</option>
              <option value="google">Google (May require manual CAPTCHA)</option>
            </select>
          </div>

          <div className="form-field">
            <label className="form-label" htmlFor="concurrency-input">
              Max Concurrent Sessions (1–8)
            </label>
            <input
              id="concurrency-input"
              type="number"
              min={1}
              max={8}
              className="form-input"
              value={draft.maxConcurrentBrowsers}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  maxConcurrentBrowsers: Math.min(8, Math.max(1, Number(e.target.value) || 1)),
                })
              }
            />
          </div>
        </section>

        <section className="panel-card">
          <div className="panel-header">
            <div className="panel-title-wrap">
              <Cpu size={15} strokeWidth={1.65} />
              <h2 className="panel-title">AI Provider &amp; Model Verification</h2>
            </div>
          </div>

          <div className="form-field">
            <label className="form-label" htmlFor="provider-select">
              Provider Adapter
            </label>
            <select
              id="provider-select"
              className="form-select"
              value={draft.aiProvider}
              onChange={(e) => handleProviderChange(e.target.value as AIProviderId)}
            >
              <option value="nvidia-nim">NVIDIA NIM (Primary)</option>
              <option value="hosted-proxy">Hosted AI Proxy (No User Key Needed)</option>
              <option value="gemini">Google Gemini (Adapter)</option>
              <option value="groq">Groq (Adapter)</option>
              <option value="custom-openai">Custom OpenAI-Compatible</option>
            </select>
          </div>

          <div className="form-field">
            <label className="form-label" htmlFor="model-input">
              Configurable Text / Planning Model
            </label>
            <input
              id="model-input"
              className="form-input"
              value={draft.aiModel}
              placeholder="e.g. qwen/qwen2.5-72b-instruct"
              onChange={(e) => setDraft({ ...draft, aiModel: e.target.value })}
            />
          </div>

          <div className="form-field">
            <label className="form-label" htmlFor="vision-model-input">
              Configurable Vision Model (Screenshot Intelligence)
            </label>
            <input
              id="vision-model-input"
              className="form-input"
              value={draft.visionModel}
              placeholder="e.g. nvidia/nemotron-3.5-super-vl-120b-a12b"
              onChange={(e) => setDraft({ ...draft, visionModel: e.target.value })}
            />
          </div>

          <div className="form-field">
            <label className="form-label" htmlFor="baseurl-input">
              API Base URL
            </label>
            <input
              id="baseurl-input"
              className="form-input"
              value={draft.aiBaseUrl}
              onChange={(e) => setDraft({ ...draft, aiBaseUrl: e.target.value })}
            />
          </div>

          {draft.aiProvider === 'hosted-proxy' ? (
            <div className="alert-banner">
              <KeyRound size={15} strokeWidth={1.65} style={{ flexShrink: 0 }} />
              <div>
                <strong>Hosted AI Proxy active:</strong> requests forward to the proxy{' '}
                <strong>API Base URL</strong> above (where your key is stored safely as a server
                secret). No user API key is required on this PC.
              </div>
            </div>
          ) : (
            <div className="form-field">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <label className="form-label" htmlFor="provider-apikey-input">
                Provider API Key
              </label>
              <span
                style={{
                  fontSize: 11,
                  fontFamily: 'var(--font-mono)',
                  color: activeKeySummary?.configured ? 'var(--text-main)' : 'var(--text-muted)',
                }}
              >
                {activeKeySummary?.configured
                  ? `Configured (${activeKeySummary.masked_key})`
                  : draft.aiProvider === 'custom-openai'
                    ? 'Optional for local Ollama'
                    : 'Not configured'}
              </span>
            </div>

            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <div style={{ position: 'relative', flex: 1, display: 'flex', alignItems: 'center' }}>
                <input
                  id="provider-apikey-input"
                  type={showApiKey ? 'text' : 'password'}
                  autoComplete="off"
                  spellCheck={false}
                  className="form-input"
                  style={{ width: '100%', paddingRight: 34 }}
                  value={apiKeyInput}
                  placeholder={keyPlaceholder}
                  onChange={(e) => setApiKeyInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      void handleSaveApiKey();
                    }
                  }}
                />
                <button
                  type="button"
                  onClick={() => setShowApiKey((v) => !v)}
                  title={showApiKey ? 'Hide key' : 'Show key'}
                  aria-label={showApiKey ? 'Hide API key' : 'Show API key'}
                  style={{
                    position: 'absolute',
                    right: 8,
                    background: 'transparent',
                    border: 'none',
                    color: 'var(--text-muted)',
                    cursor: 'pointer',
                    display: 'inline-flex',
                    padding: 2,
                  }}
                >
                  {showApiKey ? <EyeOff size={14} /> : <Eye size={14} />}
                </button>
              </div>

              <button
                type="button"
                className="pill-btn"
                style={{ height: 36 }}
                disabled={savingKey || !apiKeyInput.trim()}
                onClick={() => void handleSaveApiKey()}
              >
                <KeyRound size={12} strokeWidth={1.7} />
                <span>{savingKey ? 'Saving...' : 'Save Key'}</span>
              </button>

              {activeKeySummary?.configured && (
                <button
                  type="button"
                  className="pill-btn"
                  style={{ height: 36 }}
                  disabled={savingKey}
                  onClick={() => void handleClearApiKey()}
                  title="Remove saved API key"
                  aria-label="Remove saved API key"
                >
                  <Trash2 size={12} strokeWidth={1.7} />
                  <span>Clear</span>
                </button>
              )}
            </div>

            <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 4 }}>
              Stored locally in <code>AGENTX_DATA_DIR/.env</code> on this PC — never saved in
              browser storage, search history, or installer packages.
            </div>

            {keyFeedback && (
              <div
                style={{
                  fontSize: 12,
                  marginTop: 4,
                  color: keyFeedback.tone === 'error' ? 'var(--color-error)' : 'var(--text-secondary)',
                }}
              >
                {keyFeedback.text}
              </div>
            )}
          </div>
          )}

          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="pill-btn"
              onClick={() => void handleCheckBackendAndAi()}
              disabled={checkingHealth}
            >
              <RefreshCw size={12} strokeWidth={1.7} />
              <span>{checkingHealth ? 'Checking...' : 'Check Backend & AI Models'}</span>
            </button>
          </div>

          {healthStatus && (
            <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>{healthStatus}</div>
          )}

          {aiStatus && (
            <div className="alert-banner" style={{ flexDirection: 'column', gap: 6 }}>
              <div>
                <strong>AI Status:</strong>{' '}
                {aiStatus.reachable
                  ? `Connected (${aiStatus.masked_key})`
                  : aiStatus.error || 'Not reachable'}
              </div>
              {aiStatus.available_qwen_models.length > 0 && (
                <div style={{ fontSize: 11.5 }}>
                  <strong>Detected Qwen models:</strong>{' '}
                  {aiStatus.available_qwen_models.slice(0, 6).join(', ')}
                </div>
              )}
            </div>
          )}

          <div className="form-field" style={{ paddingTop: 4 }}>
            <label className="form-label" htmlFor="ai-test-input">
              Test AI Inference
            </label>
            <div style={{ display: 'flex', gap: 8 }}>
              <input
                id="ai-test-input"
                className="form-input"
                style={{ flex: 1 }}
                value={testPrompt}
                onChange={(e) => setTestPrompt(e.target.value)}
              />
              <button
                type="button"
                className="pill-btn"
                style={{ height: 36 }}
                disabled={testingPrompt}
                onClick={() => void handleTestPrompt()}
              >
                <Send size={12} strokeWidth={1.7} />
                <span>{testingPrompt ? 'Testing...' : 'Test'}</span>
              </button>
            </div>
            {testOutput && (
              <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 4 }}>
                {testOutput}
              </div>
            )}
          </div>
        </section>

        <section className="panel-card">
          <div className="panel-header">
            <div className="panel-title-wrap">
              <Shield size={15} strokeWidth={1.65} />
              <h2 className="panel-title">Security &amp; Memory</h2>
            </div>
          </div>

          <label className="toggle-row">
            <div>
              <div style={{ fontSize: 12.5, fontWeight: 500 }}>Sensitive Action Confirmation</div>
              <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 2 }}>
                Pause for explicit approval before payments, deletions, or sending messages.
              </div>
            </div>
            <input
              type="checkbox"
              checked={draft.requireConfirmationForSensitiveActions}
              onChange={(e) =>
                setDraft({ ...draft, requireConfirmationForSensitiveActions: e.target.checked })
              }
            />
          </label>

          <label className="toggle-row">
            <div>
              <div style={{ fontSize: 12.5, fontWeight: 500 }}>Local Agent Memory</div>
              <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 2 }}>
                Save approved research preferences in SQLite (never credentials or cookies).
              </div>
            </div>
            <input
              type="checkbox"
              checked={draft.enableMemory}
              onChange={(e) => setDraft({ ...draft, enableMemory: e.target.checked })}
            />
          </label>
        </section>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <button type="submit" className="primary-btn" disabled={saving}>
          <Save size={14} strokeWidth={1.7} />
          <span>{saving ? 'Saving...' : 'Save Configuration'}</span>
        </button>

        <button
          type="button"
          className="pill-btn"
          style={{ height: 36 }}
          onClick={() => void handleReset()}
        >
          <RotateCcw size={13} strokeWidth={1.7} />
          <span>Reset Defaults</span>
        </button>
      </div>
    </form>
  );
};
