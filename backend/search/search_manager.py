from __future__ import annotations

from dataclasses import dataclass
from urllib.parse import parse_qs, unquote, urlparse

import httpx
from bs4 import BeautifulSoup

from backend.security.sanitizer import is_safe_http_url, sanitize_untrusted_text


@dataclass(frozen=True)
class SearchResultItem:
    title: str
    url: str
    snippet: str
    source_type: str = "duckduckgo-html"


class SearchManager:
    """Modular search manager selecting lightweight HTTP retrieval or user-provided URLs."""

    USER_AGENT = "AgentX-Research-Client/0.1 (+https://localhost)"

    async def search_web(self, query: str, max_results: int = 8) -> list[SearchResultItem]:
        """Query DuckDuckGo's public HTML search interface without bypassing anti-bot protections."""
        cleaned_query = (query or "").strip()
        if not cleaned_query:
            return []

        url = "https://html.duckduckgo.com/html/"
        try:
            async with httpx.AsyncClient(timeout=15.0, follow_redirects=True) as client:
                resp = await client.post(
                    url,
                    data={"q": cleaned_query},
                    headers={"User-Agent": self.USER_AGENT},
                )
        except Exception:
            return []

        if resp.status_code >= 400:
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
            results.append(SearchResultItem(title=title, url=canonical, snippet=snippet))
            if len(results) >= max_results:
                break

        return results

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
