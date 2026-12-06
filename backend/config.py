from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path

from dotenv import load_dotenv

BACKEND_ROOT = Path(__file__).resolve().parent
load_dotenv(BACKEND_ROOT / ".env", override=False)


@dataclass(frozen=True)
class Settings:
    host: str
    port: int
    api_token: str | None
    ai_provider: str
    ai_base_url: str
    ai_model: str
    ai_vision_model: str
    nvidia_api_key: str | None
    gemini_api_key: str | None
    groq_api_key: str | None
    max_concurrent_browsers: int
    db_path: Path
    reports_dir: Path
    browser_profiles_dir: Path


def get_settings() -> Settings:
    db_raw = os.getenv("AGENTX_DB_PATH", str(BACKEND_ROOT / "data" / "agentx.db"))
    db_path = Path(db_raw)
    if not db_path.is_absolute():
        db_path = (BACKEND_ROOT / db_path).resolve()

    reports_dir = BACKEND_ROOT / "data" / "reports"
    browser_profiles_dir = BACKEND_ROOT / "data" / "browser-profiles"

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
        nvidia_api_key=os.getenv("NVIDIA_API_KEY") or None,
        gemini_api_key=os.getenv("GEMINI_API_KEY") or None,
        groq_api_key=os.getenv("GROQ_API_KEY") or None,
        max_concurrent_browsers=max_concurrent,
        db_path=db_path,
        reports_dir=reports_dir,
        browser_profiles_dir=browser_profiles_dir,
    )


def mask_secret(secret: str | None) -> str:
    if not secret:
        return "Not configured"
    if len(secret) <= 8:
        return "********"
    return f"{secret[:4]}...{secret[-4:]}"
