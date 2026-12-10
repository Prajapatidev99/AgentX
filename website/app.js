// Optional: paste your Google Drive or Cloudflare R2 share URL here if you host a mirror.
const MIRROR_DOWNLOAD_URL = '';

const FALLBACK_RELEASE = {
  tag: 'v0.1.0',
  assetName: 'AgentX.Setup.0.1.0.exe',
  downloadUrl: 'https://github.com/Prajapatidev99/AgentX/releases/download/v0.1.0/AgentX.Setup.0.1.0.exe',
  releaseUrl: 'https://github.com/Prajapatidev99/AgentX/releases/tag/v0.1.0',
  sizeLabel: '150 MB',
  sha256: '89e5e2b6d205decef45d0c64cc7060b817f797395b433ec87f3710d6e65f3a81',
};

function formatMB(bytes) {
  if (!bytes || typeof bytes !== 'number') return FALLBACK_RELEASE.sizeLabel;
  return `${Math.round(bytes / (1024 * 1024))} MB`;
}

function applyReleaseInfo(info) {
  const navVersion = document.getElementById('nav-version');
  const heroTag = document.getElementById('hero-release-tag');
  const assetNameEl = document.getElementById('asset-name');
  const assetSizeEl = document.getElementById('asset-size');
  const specSizeEl = document.getElementById('spec-size');
  const shaEl = document.getElementById('asset-sha');
  const primaryBtn = document.getElementById('primary-download-btn');
  const headerBtn = document.getElementById('header-download-btn');
  const releasesLink = document.getElementById('releases-link');

  if (navVersion) navVersion.textContent = info.tag;
  if (heroTag) heroTag.textContent = info.tag;
  if (assetNameEl) assetNameEl.textContent = info.assetName;
  if (assetSizeEl) assetSizeEl.textContent = info.sizeLabel;
  if (specSizeEl) specSizeEl.textContent = info.sizeLabel;
  if (shaEl) shaEl.textContent = info.sha256 || 'Available on GitHub Releases';
  if (primaryBtn) primaryBtn.href = info.downloadUrl;
  if (headerBtn) headerBtn.href = info.downloadUrl;
  if (releasesLink) releasesLink.href = info.releaseUrl;
}

async function hydrateLatestRelease() {
  try {
    const resp = await fetch('https://api.github.com/repos/Prajapatidev99/AgentX/releases/latest', {
      headers: { Accept: 'application/vnd.github+json' },
    });
    if (!resp.ok) return;
    const data = await resp.json();
    const assets = Array.isArray(data.assets) ? data.assets : [];
    const installer = assets.find(
      (a) =>
        typeof a.name === 'string' &&
        a.name.endsWith('.exe') &&
        !a.name.includes('__uninstaller')
    );
    if (!installer) return;

    const digest =
      typeof installer.digest === 'string' && installer.digest.startsWith('sha256:')
        ? installer.digest.slice('sha256:'.length)
        : FALLBACK_RELEASE.sha256;

    applyReleaseInfo({
      tag: data.tag_name || FALLBACK_RELEASE.tag,
      assetName: installer.name,
      downloadUrl: installer.browser_download_url || FALLBACK_RELEASE.downloadUrl,
      releaseUrl: data.html_url || FALLBACK_RELEASE.releaseUrl,
      sizeLabel: formatMB(installer.size),
      sha256: digest,
    });
  } catch {
    // Keep built-in v0.1.0 fallback when offline or rate-limited
  }
}

function initMirrorButton() {
  const mirrorBtn = document.getElementById('mirror-download-btn');
  if (mirrorBtn && MIRROR_DOWNLOAD_URL.trim()) {
    mirrorBtn.href = MIRROR_DOWNLOAD_URL.trim();
    mirrorBtn.classList.remove('hidden');
  }
}

function initThemeToggle() {
  const root = document.documentElement;
  const toggleBtn = document.getElementById('theme-toggle');
  const iconEl = document.getElementById('theme-icon');
  const saved = localStorage.getItem('agentx-site-theme');
  if (saved === 'light' || saved === 'dark') {
    root.setAttribute('data-theme', saved);
  }
  const syncIcon = () => {
    const isDark = root.getAttribute('data-theme') !== 'light';
    if (iconEl) iconEl.textContent = isDark ? '☀' : '☾';
  };
  syncIcon();

  toggleBtn?.addEventListener('click', () => {
    const current = root.getAttribute('data-theme') === 'light' ? 'light' : 'dark';
    const next = current === 'dark' ? 'light' : 'dark';
    root.setAttribute('data-theme', next);
    localStorage.setItem('agentx-site-theme', next);
    syncIcon();
  });
}

function initCopyChecksum() {
  const copyBtn = document.getElementById('copy-sha-btn');
  const shaEl = document.getElementById('asset-sha');
  copyBtn?.addEventListener('click', async () => {
    const value = shaEl?.textContent?.trim();
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      copyBtn.textContent = 'Copied';
      setTimeout(() => {
        copyBtn.textContent = 'Copy';
      }, 1600);
    } catch {
      copyBtn.textContent = 'Select manually';
    }
  });
}

applyReleaseInfo(FALLBACK_RELEASE);
initMirrorButton();
initThemeToggle();
initCopyChecksum();
void hydrateLatestRelease();
