from __future__ import annotations

from pathlib import Path
from typing import Any

from backend.browsers.base import BrowserEngineAdapter, EngineType


class WebKitAdapter(BrowserEngineAdapter):
    engine_name: EngineType = "webkit"

    async def launch_context(self, playwright: Any, profile_dir: str | None = None) -> tuple[Any, Any]:
        if profile_dir:
            Path(profile_dir).mkdir(parents=True, exist_ok=True)
            context = await playwright.webkit.launch_persistent_context(
                user_data_dir=profile_dir,
                headless=True,
                viewport={"width": 1366, "height": 840},
            )
            return None, context

        browser = await playwright.webkit.launch(headless=True)
        context = await browser.new_context(viewport={"width": 1366, "height": 840})
        return browser, context
