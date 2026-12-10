from __future__ import annotations

import os
import sys
from dataclasses import dataclass
from pathlib import Path

from dotenv import load_dotenv

IS_FROZEN = bool(getattr(sys, "frozen", False))
BACKEND_ROOT = (
    Path(getattr(sys, "_MEIPASS", Path(sys.executable).resolve().parent)) / "backend"
    if IS_FROZEN
    else Path(__file__).resolve().parent
)


def _resolve_data_root() -> Path:
    custom = os.getenv("AGENTX_DATA_DIR", "").strip()
    if custom:
        return Path(custom).expanduser().resolve()
    if IS_FROZEN:
        local_app = os.getenv("LOCALAPPDATA") or str(Path.home())
        return (Path(local_app) / "AgentX" / "backend-data").resolve()
    return (BACKEND_ROOT / "data").resolve()


# Load backend/.env in development and optional user-configured .env in packaged mode
if not IS_FROZEN:
    load_dotenv(BACKEND_ROOT / ".env", override=False)
load_dotenv(_resolve_data_root() / ".env", override=False)


@dataclass(frozen=True)
class Settings:
    host: str
    port: int
    api_token: str | None
    ai_provider: str
    ai_base_url: str
    ai_model: str
    ai_vision_model: str
    ai_proxy_url: str | None
    nvidia_api_key: str | None
    gemini_api_key: str | None
    groq_api_key: str | None
    custom_api_key: str | None
    max_concurrent_browsers: int
    db_path: Path
    reports_dir: Path
    browser_profiles_dir: Path


# Optional deployed Cloudflare Worker proxy URL (e.g. "https://agentx-ai-proxy.<subdomain>.workers.dev/v1")
DEFAULT_AI_PROXY_URL = ""


PROVIDER_KEY_ENV_MAP: dict[str, str] = {
    "nvidia-nim": "NVIDIA_API_KEY",
    "gemini": "GEMINI_API_KEY",
    "groq": "GROQ_API_KEY",
    "custom-openai": "OPENAI_API_KEY",
}


def get_settings() -> Settings:
    custom_data_dir = os.getenv("AGENTX_DATA_DIR", "").strip()
    data_root = _resolve_data_root()
    db_raw = os.getenv("AGENTX_DB_PATH", "").strip() or str(data_root / "agentx.db")
    db_path = Path(db_raw)
    if not db_path.is_absolute():
        relative_base = data_root if (IS_FROZEN or custom_data_dir) else BACKEND_ROOT
        db_path = (relative_base / db_path).resolve()

    reports_dir = data_root / "reports"
    browser_profiles_dir = data_root / "browser-profiles"

    concurrency_raw = int(os.getenv("AGENTX_MAX_CONCURRENT_BROWSERS", "2"))
    max_concurrent = max(1, min(8, concurrency_raw))

    return Settings(
        host=os.getenv("AGENTX_HOST", "127.0.0.1"),
        port=int(os.getenv("AGENTX_PORT", "8000")),
        api_token=os.getenv("AGENTX_API_TOKEN") or None,
        ai_provider=os.getenv("AGENTX_AI_PROVIDER", "nvidia-nim"),
        ai_base_url=os.getenv("AGENTX_AI_BASE_URL", "https://integrate.api.nvidia.com/v1"),
        ai_model=os.getenv("AGENTX_AI_MODEL", "nvidia/nemotron-3.5-lightning-30b-a3b"),
        ai_vision_model=os.getenv(
            "AGENTX_VISION_MODEL", "nvidia/nemotron-3.5-super-vl-120b-a12b"
        ),
        ai_proxy_url=os.getenv("AGENTX_AI_PROXY_URL", DEFAULT_AI_PROXY_URL).strip() or None,
        nvidia_api_key=os.getenv("NVIDIA_API_KEY") or None,
        gemini_api_key=os.getenv("GEMINI_API_KEY") or None,
        groq_api_key=os.getenv("GROQ_API_KEY") or None,
        custom_api_key=os.getenv("OPENAI_API_KEY") or os.getenv("AGENTX_CUSTOM_API_KEY") or None,
        max_concurrent_browsers=max_concurrent,
        db_path=db_path,
        reports_dir=reports_dir,
        browser_profiles_dir=browser_profiles_dir,
    )


def _read_key_for_provider(settings: Settings, provider_id: str) -> str | None:
    if provider_id == "nvidia-nim":
        return settings.nvidia_api_key
    if provider_id == "gemini":
        return settings.gemini_api_key
    if provider_id == "groq":
        return settings.groq_api_key
    if provider_id == "custom-openai":
        return settings.custom_api_key
    return None


def get_provider_key_summaries() -> dict[str, dict[str, object]]:
    """Return strictly masked key status per provider; never return raw secrets."""
    settings = get_settings()
    summaries: dict[str, dict[str, object]] = {}
    for pid in PROVIDER_KEY_ENV_MAP:
        raw = _read_key_for_provider(settings, pid)
        summaries[pid] = {
            "configured": bool(raw),
            "masked_key": mask_secret(raw),
        }
    return summaries


def _write_env_var(env_path: Path, key_name: str, value: str | None) -> None:
    env_path.parent.mkdir(parents=True, exist_ok=True)
    lines: list[str] = []
    if env_path.exists():
        lines = env_path.read_text(encoding="utf-8").splitlines()

    prefix = f"{key_name}="
    filtered = [ln for ln in lines if not ln.lstrip().startswith(prefix)]
    if value is not None:
        safe_val = value.replace("\\", "\\\\").replace('"', '\\"')
        filtered.append(f'{key_name}="{safe_val}"')

    content = "\n".join(filtered).rstrip() + ("\n" if filtered else "")
    env_path.write_text(content, encoding="utf-8")


def save_provider_api_key(provider_id: str, api_key: str) -> dict[str, object]:
    """Validate and persist an AI provider API key into the local user data .env file."""
    pid = (provider_id or "").strip().lower()
    env_var = PROVIDER_KEY_ENV_MAP.get(pid)
    if not env_var:
        raise ValueError(f"Unsupported provider '{provider_id}'.")

    cleaned = (api_key or "").strip()
    if not cleaned:
        raise ValueError("API key cannot be empty.")
    if any(ch in cleaned for ch in ("\r", "\n", "\x00")):
        raise ValueError("API key contains invalid control characters.")

    os.environ[env_var] = cleaned
    _write_env_var(_resolve_data_root() / ".env", env_var, cleaned)
    return {
        "provider_id": pid,
        "configured": True,
        "masked_key": mask_secret(cleaned),
    }


def clear_provider_api_key(provider_id: str) -> dict[str, object]:
    """Remove a saved provider API key from runtime environment and user data .env."""
    pid = (provider_id or "").strip().lower()
    env_var = PROVIDER_KEY_ENV_MAP.get(pid)
    if not env_var:
        raise ValueError(f"Unsupported provider '{provider_id}'.")

    os.environ.pop(env_var, None)
    _write_env_var(_resolve_data_root() / ".env", env_var, None)
    return {
        "provider_id": pid,
        "configured": False,
        "masked_key": "Not configured",
    }


def mask_secret(secret: str | None) -> str:
    if not secret:
        return "Not configured"
    if len(secret) <= 8:
        return "********"
    return f"{secret[:4]}...{secret[-4:]}"
