from __future__ import annotations

import re
from dataclasses import dataclass, field
from typing import Any

import httpx
from bs4 import BeautifulSoup

from backend.browsers.manager import browser_manager
from backend.security.sanitizer import (
    detect_prompt_injection_signals,
    is_safe_http_url,
    sanitize_untrusted_text,
)


@dataclass
class ExtractedPageData:
    url: str
    title: str
    method: str
    headings: list[str] = field(default_factory=list)
    links: list[dict[str, str]] = field(default_factory=list)
    tables: list[list[list[str]]] = field(default_factory=list)
    emails: list[str] = field(default_factory=list)
    phones: list[str] = field(default_factory=list)
    prices: list[str] = field(default_factory=list)
    images: list[str] = field(default_factory=list)
    text_content: str = ""
    injection_warnings: list[str] = field(default_factory=list)
    error: str | None = None


EMAIL_RE = re.compile(r"[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}")
PHONE_RE = re.compile(r"(?:\+\d{1,3}[\s.-]|\(\d{2,4}\)[\s.-]?)\d{3,5}[\s.-]?\d{3,5}")
PRICE_RE = re.compile(r"(?:₹|\$|€|£|INR|USD)\s?[0-9][0-9,]*(?:\.\d{1,2})?")


class DataExtractor:
    """Extracts structured data via lightweight HTTPX+BeautifulSoup or Playwright fallback."""

    async def extract_url(
        self, url: str, *, use_browser: bool = False, engine: str = "chromium"
    ) -> ExtractedPageData:
        if not is_safe_http_url(url):
            return ExtractedPageData(url=url, title="", method="rejected", error="Unsafe URL")

        if not use_browser:
            light = await self._extract_http(url)
            # Fall back to Playwright when HTTP fails or page appears JS-rendered with minimal text
            if light.error is None and len(light.text_content) >= 180:
                return light

        return await self._extract_playwright(url, engine=engine)

    async def _extract_http(self, url: str) -> ExtractedPageData:
        try:
            async with httpx.AsyncClient(timeout=14.0, follow_redirects=True) as client:
                resp = await client.get(
                    url,
                    headers={"User-Agent": "AgentX-Extractor/0.1"},
                )
        except Exception as exc:
            return ExtractedPageData(url=url, title="", method="httpx", error=str(exc))

        if resp.status_code >= 400:
            return ExtractedPageData(
                url=str(resp.url),
                title="",
                method="httpx",
                error=f"HTTP {resp.status_code}",
            )

        return self.parse_html(str(resp.url), resp.text, method="httpx+bs4")

    async def _extract_playwright(self, url: str, engine: str = "chromium") -> ExtractedPageData:
        session = None
        try:
            session = await browser_manager.create_session(engine=engine)  # type: ignore[arg-type]
            nav = await browser_manager.execute_action(
                session.session_id, {"action": "navigate", "url": url}
            )
            if nav.requires_user_action:
                return ExtractedPageData(
                    url=nav.url or url,
                    title=nav.title,
                    method=f"playwright-{engine}",
                    text_content=nav.content_snippet,
                    error=nav.user_action_reason or "Authentication or CAPTCHA gate encountered.",
                )
            if not nav.ok:
                return ExtractedPageData(
                    url=nav.url or url,
                    title=nav.title,
                    method=f"playwright-{engine}",
                    error=nav.error or "Navigation failed.",
                )

            tables_res = await browser_manager.execute_action(
                session.session_id, {"action": "extract_tables"}
            )
            text = nav.content_snippet
            return ExtractedPageData(
                url=nav.url or url,
                title=nav.title,
                method=f"playwright-{engine}",
                tables=tables_res.tables if tables_res.ok else [],
                emails=sorted(set(EMAIL_RE.findall(text)))[:8],
                phones=sorted(set(PHONE_RE.findall(text)))[:6],
                prices=sorted(set(PRICE_RE.findall(text)))[:12],
                text_content=text,
                injection_warnings=detect_prompt_injection_signals(text),
            )
        except Exception as exc:
            return ExtractedPageData(
                url=url, title="", method=f"playwright-{engine}", error=str(exc)
            )
        finally:
            if session is not None:
                await browser_manager.close_session(session.session_id)

    def parse_html(self, url: str, html: str, method: str = "bs4") -> ExtractedPageData:
        soup = BeautifulSoup(html, "lxml")
        for tag in soup(["script", "style", "noscript", "svg"]):
            tag.decompose()

        title = sanitize_untrusted_text(soup.title.get_text(" ", strip=True), 220) if soup.title else ""
        headings = [
            sanitize_untrusted_text(h.get_text(" ", strip=True), 160)
            for h in soup.select("h1, h2, h3")[:12]
        ]
        headings = [h for h in headings if h]

        links: list[dict[str, str]] = []
        for a in soup.select("a[href]")[:25]:
            href = str(a.get("href") or "").strip()
            if is_safe_http_url(href):
                links.append(
                    {
                        "text": sanitize_untrusted_text(a.get_text(" ", strip=True), 80),
                        "href": href,
                    }
                )

        tables: list[list[list[str]]] = []
        for table in soup.select("table")[:4]:
            parsed_rows: list[list[str]] = []
            for tr in table.select("tr")[:20]:
                cells = [
                    sanitize_untrusted_text(cell.get_text(" ", strip=True), 120)
                    for cell in tr.select("th, td")
                ]
                if any(cells):
                    parsed_rows.append(cells)
            if parsed_rows:
                tables.append(parsed_rows)

        images = [
            str(img.get("src"))
            for img in soup.select("img[src]")[:10]
            if is_safe_http_url(str(img.get("src") or ""))
        ]

        raw_text = soup.get_text(" ", strip=True)
        cleaned_text = sanitize_untrusted_text(raw_text, max_chars=9000)

        return ExtractedPageData(
            url=url,
            title=title,
            method=method,
            headings=headings,
            links=links,
            tables=tables,
            emails=sorted(set(EMAIL_RE.findall(cleaned_text)))[:8],
            phones=sorted(set(PHONE_RE.findall(cleaned_text)))[:6],
            prices=sorted(set(PRICE_RE.findall(cleaned_text)))[:12],
            images=images,
            text_content=cleaned_text,
            injection_warnings=detect_prompt_injection_signals(cleaned_text),
        )


def build_comparison_matrix(records: list[dict[str, Any]]) -> dict[str, Any]:
    """Normalize extracted records into a comparison table marking missing fields explicitly."""
    if not records:
        return {"columns": [], "rows": [], "conflicts": [], "missing_fields_count": 0}

    all_keys: list[str] = []
    for rec in records:
        for key in rec.keys():
            if key not in all_keys:
                all_keys.append(key)

    normalized_rows: list[dict[str, Any]] = []
    missing_count = 0
    for rec in records:
        row: dict[str, Any] = {}
        for key in all_keys:
            val = rec.get(key)
            if val is None or val == "":
                row[key] = "Not available"
                missing_count += 1
            else:
                row[key] = val
        normalized_rows.append(row)

    # Flag conflicting prices or values when same item name appears across sources
    by_name: dict[str, list[dict[str, Any]]] = {}
    for row in normalized_rows:
        name = str(row.get("name") or row.get("product") or row.get("title") or "").strip().lower()
        if name:
            by_name.setdefault(name, []).append(row)

    conflicts: list[str] = []
    for name, items in by_name.items():
        if len(items) > 1:
            prices = {str(it.get("price", "Not available")) for it in items}
            if len(prices) > 1:
                conflicts.append(
                    f"Conflicting prices reported for '{name}': {', '.join(sorted(prices))}"
                )

    return {
        "columns": all_keys,
        "rows": normalized_rows,
        "conflicts": conflicts,
        "missing_fields_count": missing_count,
    }


extractor = DataExtractor()
