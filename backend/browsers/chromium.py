from __future__ import annotations

from pathlib import Path
from typing import Any

from backend.browsers.base import BrowserEngineAdapter, EngineType


class ChromiumAdapter(BrowserEngineAdapter):
    engine_name: EngineType = "chromium"

    async def launch_context(self, playwright: Any, profile_dir: str | None = None) -> tuple[Any, Any]:
        launch_variants: list[dict[str, Any]] = [{}, {"channel": "chrome"}, {"channel": "msedge"}]
        last_exc: Exception | None = None

        for variant in launch_variants:
            try:
                if profile_dir:
                    Path(profile_dir).mkdir(parents=True, exist_ok=True)
                    context = await playwright.chromium.launch_persistent_context(
                        user_data_dir=profile_dir,
                        headless=True,
                        viewport={"width": 1366, "height": 840},
                        **variant,
                    )
                    return None, context

                browser = await playwright.chromium.launch(headless=True, **variant)
                context = await browser.new_context(viewport={"width": 1366, "height": 840})
                return browser, context
            except Exception as exc:
                last_exc = exc
                if "Executable doesn't exist" in str(exc) or "Failed to launch" in str(exc):
                    continue
                raise

        if last_exc is not None:
            raise last_exc
        raise RuntimeError("Unable to launch any Chromium browser binary.")
