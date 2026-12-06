from __future__ import annotations

import asyncio
import base64
import uuid
from dataclasses import dataclass
from typing import Any

from backend.browsers.base import (
    ActionExecutionResult,
    BrowserAction,
    BrowserEngineAdapter,
    BrowserSessionInfo,
    EngineType,
    validate_browser_action,
)
from backend.browsers.chromium import ChromiumAdapter
from backend.browsers.firefox import FirefoxAdapter
from backend.browsers.webkit import WebKitAdapter
from backend.config import get_settings
from backend.security.sanitizer import sanitize_untrusted_text

AUTH_OR_BOT_SIGNALS = (
    "verify you are human",
    "captcha",
    "unusual traffic from your computer network",
    "checking your browser before accessing",
    "two-factor authentication",
    "enter verification code",
)


@dataclass
class _ManagedSession:
    session_id: str
    engine: EngineType
    browser: Any
    context: Any
    pages: list[Any]
    active_index: int = 0
    status: str = "active"
    last_error: str | None = None

    @property
    def active_page(self) -> Any:
        if not self.pages:
            return None
        idx = max(0, min(self.active_index, len(self.pages) - 1))
        return self.pages[idx]


class BrowserManager:
    """Manages modular Playwright engines, isolated contexts, concurrency limits, and recovery."""

    def __init__(self, max_concurrent: int | None = None) -> None:
        settings = get_settings()
        self.max_concurrent = max_concurrent or settings.max_concurrent_browsers
        self._semaphore = asyncio.Semaphore(self.max_concurrent)
        self._playwright_ctx: Any = None
        self._playwright: Any = None
        self._sessions: dict[str, _ManagedSession] = {}
        self._adapters: dict[EngineType, BrowserEngineAdapter] = {
            "chromium": ChromiumAdapter(),
            "firefox": FirefoxAdapter(),
            "webkit": WebKitAdapter(),
        }
        self._lock = asyncio.Lock()

    async def _ensure_playwright(self) -> Any:
        if self._playwright is None:
            from playwright.async_api import async_playwright

            self._playwright_ctx = async_playwright()
            self._playwright = await self._playwright_ctx.start()
        return self._playwright

    async def create_session(
        self, engine: EngineType = "chromium", persistent_profile: str | None = None
    ) -> BrowserSessionInfo:
        async with self._lock:
            if len(self._sessions) >= self.max_concurrent:
                # Close oldest idle/unused session if at cap, or reject cleanly
                raise RuntimeError(
                    f"Concurrent browser limit ({self.max_concurrent}) reached. Close a session first."
                )

            pw = await self._ensure_playwright()
            adapter = self._adapters.get(engine)
            if not adapter:
                raise ValueError(f"Unsupported browser engine: {engine}")

            profile_path = (
                str(get_settings().browser_profiles_dir / persistent_profile)
                if persistent_profile
                else None
            )
            browser, context = await adapter.launch_context(pw, profile_dir=profile_path)
            page = await context.new_page()
            session_id = f"pw-{engine}-{uuid.uuid4().hex[:8]}"
            managed = _ManagedSession(
                session_id=session_id,
                engine=engine,
                browser=browser,
                context=context,
                pages=[page],
            )
            self._sessions[session_id] = managed
            return BrowserSessionInfo(
                session_id=session_id,
                engine=engine,
                status="active",
                current_url=page.url,
                tabs_count=1,
            )

    async def close_session(self, session_id: str) -> None:
        managed = self._sessions.pop(session_id, None)
        if not managed:
            return
        try:
            await managed.context.close()
        except Exception:
            pass
        if managed.browser is not None:
            try:
                await managed.browser.close()
            except Exception:
                pass

    async def close_all(self) -> None:
        for sid in list(self._sessions.keys()):
            await self.close_session(sid)
        if self._playwright_ctx is not None:
            try:
                await self._playwright_ctx.__aexit__(None, None, None)
            except Exception:
                pass
            self._playwright_ctx = None
            self._playwright = None

    def list_sessions(self) -> list[BrowserSessionInfo]:
        infos: list[BrowserSessionInfo] = []
        for s in self._sessions.values():
            page = s.active_page
            infos.append(
                BrowserSessionInfo(
                    session_id=s.session_id,
                    engine=s.engine,
                    status=s.status,
                    current_url=page.url if page and not page.is_closed() else "",
                    tabs_count=len(s.pages),
                    last_error=s.last_error,
                )
            )
        return infos

    async def _recover_session_page(self, managed: _ManagedSession) -> Any:
        """Recover from a crashed page or context without failing silently."""
        page = managed.active_page
        if page is not None and not page.is_closed():
            return page
        new_page = await managed.context.new_page()
        managed.pages = [new_page]
        managed.active_index = 0
        managed.status = "recovered"
        return new_page

    async def _locate_target(self, page: Any, target: str) -> Any:
        """Prefer accessible role/label/placeholder/text locators before CSS fallback."""
        for locator_factory in (
            lambda: page.get_by_role("button", name=target, exact=False).first,
            lambda: page.get_by_role("link", name=target, exact=False).first,
            lambda: page.get_by_label(target, exact=False).first,
            lambda: page.get_by_placeholder(target, exact=False).first,
            lambda: page.get_by_text(target, exact=False).first,
        ):
            loc = locator_factory()
            try:
                if await loc.count() > 0:
                    return loc
            except Exception:
                continue
        return page.locator(target).first

    async def execute_action(
        self, session_id: str, raw_action: dict[str, Any], user_confirmed: bool = False
    ) -> ActionExecutionResult:
        managed = self._sessions.get(session_id)
        if not managed:
            return ActionExecutionResult(
                ok=False, action=str(raw_action.get("action", "")), error="Browser session not found."
            )

        try:
            action, needs_confirm, confirm_reason = validate_browser_action(raw_action)
        except Exception as exc:
            return ActionExecutionResult(
                ok=False, action=str(raw_action.get("action", "")), error=f"Invalid action: {exc}"
            )

        if needs_confirm and not user_confirmed:
            return ActionExecutionResult(
                ok=False,
                action=action.action,
                requires_user_action=True,
                user_action_reason=confirm_reason,
                error="Paused pending explicit user confirmation.",
            )

        async with self._semaphore:
            return await self._run_validated_action(managed, action)

    async def _run_validated_action(
        self, managed: _ManagedSession, action: BrowserAction
    ) -> ActionExecutionResult:
        try:
            page = await self._recover_session_page(managed)
            if action.action == "navigate":
                resp = await page.goto(action.url, wait_until="domcontentloaded", timeout=25000)
                if resp is not None and resp.status >= 400:
                    return ActionExecutionResult(
                        ok=False,
                        action="navigate",
                        url=page.url,
                        title=await page.title(),
                        error=f"HTTP navigation returned status {resp.status}",
                    )
            elif action.action == "click":
                loc = await self._locate_target(page, action.target or "")
                await loc.click(timeout=10000)
            elif action.action == "type":
                loc = await self._locate_target(page, action.target or "")
                await loc.click(timeout=10000)
                await loc.type(action.value or "", delay=20)
            elif action.action == "fill":
                loc = await self._locate_target(page, action.target or "")
                await loc.fill(action.value or "", timeout=10000)
            elif action.action == "scroll":
                direction = (action.value or "down").lower()
                delta = -700 if direction == "up" else 700
                await page.mouse.wheel(0, delta)
            elif action.action == "select":
                loc = await self._locate_target(page, action.target or "")
                await loc.select_option(action.value or "", timeout=10000)
            elif action.action == "wait_for_selector":
                await page.wait_for_selector(action.target or "", timeout=12000)
            elif action.action == "switch_tab":
                idx = action.tab_index or 0
                if 0 <= idx < len(managed.pages):
                    managed.active_index = idx
                    page = managed.active_page
                else:
                    return ActionExecutionResult(
                        ok=False, action="switch_tab", error=f"Tab index {idx} out of range."
                    )

            title = await page.title()
            body_text = await page.evaluate(
                "() => document.body ? document.body.innerText : ''"
            )
            cleaned_text = sanitize_untrusted_text(body_text, max_chars=8000)
            lowered = cleaned_text.lower()

            if any(signal in lowered for signal in AUTH_OR_BOT_SIGNALS):
                managed.status = "waiting_for_user"
                return ActionExecutionResult(
                    ok=False,
                    action=action.action,
                    url=page.url,
                    title=title,
                    content_snippet=cleaned_text[:600],
                    requires_user_action=True,
                    user_action_reason="Site presented CAPTCHA, anti-bot gate, or 2FA verification. Please complete manually.",
                )

            tables: list[list[list[str]]] = []
            if action.action == "extract_tables":
                tables = await page.evaluate(
                    """() => Array.from(document.querySelectorAll('table')).slice(0, 5).map(t =>
                        Array.from(t.querySelectorAll('tr')).slice(0, 25).map(tr =>
                            Array.from(tr.querySelectorAll('th,td')).map(td => (td.innerText || '').trim())
                        )
                    )"""
                )

            screenshot_b64: str | None = None
            if action.action == "screenshot":
                raw_png = await page.screenshot(type="png", full_page=False)
                screenshot_b64 = base64.b64encode(raw_png).decode("ascii")

            managed.status = "active"
            return ActionExecutionResult(
                ok=True,
                action=action.action,
                url=page.url,
                title=title,
                content_snippet=cleaned_text[:4000],
                tables=tables,
                screenshot_base64=screenshot_b64,
            )
        except Exception as exc:
            managed.last_error = str(exc)
            return ActionExecutionResult(
                ok=False,
                action=action.action,
                error=str(exc),
            )


browser_manager = BrowserManager()
