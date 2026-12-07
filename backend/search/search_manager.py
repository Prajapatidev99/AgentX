from __future__ import annotations

import base64
from dataclasses import dataclass
from urllib.parse import parse_qs, quote_plus, unquote, urlparse

import httpx
from bs4 import BeautifulSoup

from backend.browsers.manager import browser_manager
from backend.security.sanitizer import is_safe_http_url, sanitize_untrusted_text


@dataclass(frozen=True)
class SearchResultItem:
    title: str
    url: str
    snippet: str
    source_type: str = "duckduckgo"


class SearchManager:
    """Modular search manager selecting lightweight HTTP retrieval or browser-based search."""

    USER_AGENT = "AgentX-Research-Client/0.1 (+https://localhost)"

    async def search_web(
        self, query: str, max_results: int = 8, engine: str = "chromium"
    ) -> list[SearchResultItem]:
        """Try public HTML/Lite search endpoints; fall back to Playwright browser search if empty."""
        cleaned_query = (query or "").strip()
        if not cleaned_query:
            return []

        results = await self._search_ddg_http(cleaned_query, max_results=max_results)
        if results:
            return results

        results = await self._search_ddg_lite(cleaned_query, max_results=max_results)
        if results:
            return results

        return await self._search_via_browser(cleaned_query, max_results=max_results, engine=engine)

    async def _search_ddg_http(self, query: str, max_results: int) -> list[SearchResultItem]:
        url = "https://html.duckduckgo.com/html/"
        try:
            async with httpx.AsyncClient(timeout=15.0, follow_redirects=True) as client:
                resp = await client.post(
                    url,
                    data={"q": query},
                    headers={"User-Agent": self.USER_AGENT},
                )
        except Exception:
            return []

        if resp.status_code != 200:
            return []

        soup = BeautifulSoup(resp.text, "lxml")
        seen_urls: set[str] = set()
        results: list[SearchResultItem] = []

        for node in soup.select(".result"):
            link_el = node.select_one("a.result__a")
            snippet_el = node.select_one(".result__snippet")
            if not link_el:
                continue

            href = str(link_el.get("href") or "").strip()
            resolved = self._unwrap_ddg_url(href)
            if not is_safe_http_url(resolved):
                continue

            canonical = resolved.split("#")[0]
            if canonical in seen_urls:
                continue
            seen_urls.add(canonical)

            title = sanitize_untrusted_text(link_el.get_text(" ", strip=True), max_chars=220)
            snippet = (
                sanitize_untrusted_text(snippet_el.get_text(" ", strip=True), max_chars=400)
                if snippet_el
                else ""
            )
            results.append(
                SearchResultItem(title=title, url=canonical, snippet=snippet, source_type="ddg-html")
            )
            if len(results) >= max_results:
                break

        return results

    async def _search_ddg_lite(self, query: str, max_results: int) -> list[SearchResultItem]:
        url = "https://lite.duckduckgo.com/lite/"
        try:
            async with httpx.AsyncClient(timeout=15.0, follow_redirects=True) as client:
                resp = await client.get(
                    url,
                    params={"q": query},
                    headers={"User-Agent": "Mozilla/5.0"},
                )
        except Exception:
            return []

        if resp.status_code != 200:
            return []

        soup = BeautifulSoup(resp.text, "lxml")
        seen_urls: set[str] = set()
        results: list[SearchResultItem] = []

        for link_el in soup.select("a.result-link"):
            href = str(link_el.get("href") or "").strip()
            resolved = self._unwrap_ddg_url(href)
            if not is_safe_http_url(resolved):
                continue

            canonical = resolved.split("#")[0]
            if canonical in seen_urls:
                continue
            seen_urls.add(canonical)

            title = sanitize_untrusted_text(link_el.get_text(" ", strip=True), max_chars=220)
            results.append(
                SearchResultItem(title=title, url=canonical, snippet="", source_type="ddg-lite")
            )
            if len(results) >= max_results:
                break

        return results

    async def _search_via_browser(
        self, query: str, max_results: int, engine: str = "chromium"
    ) -> list[SearchResultItem]:
        session = None
        try:
            session = await browser_manager.create_session(engine=engine)  # type: ignore[arg-type]
            search_url = f"https://www.bing.com/search?q={quote_plus(query)}"
            nav = await browser_manager.execute_action(
                session.session_id, {"action": "navigate", "url": search_url}
            )
            if not nav.ok or nav.requires_user_action:
                return []

            managed = browser_manager._sessions.get(session.session_id)
            page = managed.active_page if managed else None
            if page is None:
                return []

            try:
                await page.wait_for_selector("li.b_algo h2 a", timeout=7000)
            except Exception:
                pass

            raw_items = await page.evaluate(
                """() => {
                    const anchors = Array.from(document.querySelectorAll("li.b_algo h2 a"));
                    return anchors.slice(0, 12).map(a => ({
                        title: (a.innerText || '').trim(),
                        url: a.href || ''
                    }));
                }"""
            )

            seen: set[str] = set()
            results: list[SearchResultItem] = []
            for item in raw_items or []:
                u = self._unwrap_bing_url(str(item.get("url") or "").strip())
                if not is_safe_http_url(u) or "bing.com" in urlparse(u).netloc:
                    continue
                clean = u.split("#")[0]
                if clean in seen:
                    continue
                seen.add(clean)
                results.append(
                    SearchResultItem(
                        title=sanitize_untrusted_text(str(item.get("title") or clean), 200),
                        url=clean,
                        snippet="",
                        source_type=f"playwright-{engine}",
                    )
                )
                if len(results) >= max_results:
                    break
            return results
        except Exception:
            return []
        finally:
            if session is not None:
                await browser_manager.close_session(session.session_id)

    @staticmethod
    def _unwrap_ddg_url(href: str) -> str:
        if href.startswith("//"):
            href = "https:" + href
        parsed = urlparse(href)
        if "duckduckgo.com" in parsed.netloc and parsed.path.startswith("/l/"):
            qs = parse_qs(parsed.query)
            uddg = qs.get("uddg")
            if uddg:
                return unquote(uddg[0])
        return href

    @staticmethod
    def _unwrap_bing_url(href: str) -> str:
        parsed = urlparse(href)
        if "bing.com" in parsed.netloc and parsed.path.startswith("/ck/a"):
            qs = parse_qs(parsed.query)
            u_vals = qs.get("u")
            if u_vals and u_vals[0].startswith("a1"):
                b64 = u_vals[0][2:]
                padding = "=" * (-len(b64) % 4)
                try:
                    decoded = base64.urlsafe_b64decode(b64 + padding).decode("utf-8")
                    if is_safe_http_url(decoded):
                        return decoded
                except Exception:
                    pass
        return href

    def deduplicate_urls(self, urls: list[str]) -> list[str]:
        seen: set[str] = set()
        unique: list[str] = []
        for raw in urls:
            if not is_safe_http_url(raw):
                continue
            clean = raw.strip().split("#")[0]
            if clean not in seen:
                seen.add(clean)
                unique.append(clean)
        return unique


search_manager = SearchManager()
