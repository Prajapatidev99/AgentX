from __future__ import annotations

import asyncio
import base64
import json
import re
from dataclasses import dataclass, field
from typing import Any
from urllib.parse import urljoin, urlparse

import httpx
from bs4 import BeautifulSoup

from backend.browsers.manager import AUTH_OR_BOT_SIGNALS, browser_manager
from backend.config import get_settings
from backend.security.sanitizer import (
    detect_prompt_injection_signals,
    is_safe_http_url,
    sanitize_untrusted_text,
)


@dataclass
class ExtractedProductItem:
    name: str
    price: str
    url: str
    source: str
    image: str | None = None
    details: str | None = None


@dataclass
class ExtractedPageData:
    url: str
    title: str
    method: str
    headings: list[str] = field(default_factory=list)
    links: list[dict[str, str]] = field(default_factory=list)
    tables: list[list[list[str]]] = field(default_factory=list)
    products: list[dict[str, Any]] = field(default_factory=list)
    emails: list[str] = field(default_factory=list)
    phones: list[str] = field(default_factory=list)
    prices: list[str] = field(default_factory=list)
    images: list[str] = field(default_factory=list)
    text_content: str = ""
    injection_warnings: list[str] = field(default_factory=list)
    error: str | None = None


EMAIL_RE = re.compile(r"[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}")
PHONE_RE = re.compile(r"(?:\+\d{1,3}[\s.-]|\(\d{2,4}\)[\s.-]?)\d{3,5}[\s.-]?\d{3,5}")
PRICE_RE = re.compile(r"(?:₹|\$|€|£|INR|USD|Rs\.?)\s?[0-9][0-9,]*(?:\.\d{1,2})?")

JS_SHELL_MARKERS = (
    "enable javascript",
    "please turn on javascript",
    "javascript is required",
    "you need to enable javascript",
)

JS_HEAVY_RETAIL_HOSTS = (
    "flipkart.com",
    "myntra.com",
    "ajio.com",
    "meesho.com",
    "croma.com",
    "reliancedigital.in",
    "nykaa.com",
    "tatacliq.com",
)


def _needs_browser_upgrade(url: str, light: ExtractedPageData) -> bool:
    if light.error is not None:
        return True
    lower_text = light.text_content.lower()
    # Respect anti-bot / human-verification gates without trying to bypass
    if any(sig in lower_text for sig in AUTH_OR_BOT_SIGNALS):
        return False
    if any(marker in lower_text for marker in JS_SHELL_MARKERS):
        return True
    has_priced = any(
        p.get("price") not in (None, "", "Not available") for p in light.products
    )
    host = (urlparse(url).hostname or "").lower()
    is_js_retail = any(host.endswith(domain) for domain in JS_HEAVY_RETAIL_HOSTS)
    if is_js_retail and not has_priced:
        return True
    if len(light.text_content) < 240:
        return True
    if not (has_priced or light.tables):
        return True
    return False


class DataExtractor:
    """Extracts structured items, product cards, tables, and contacts via HTTPX or Playwright."""

    def __init__(self) -> None:
        # Serialize Playwright fallback extractions safely within concurrency limits
        self._browser_sem = asyncio.Semaphore(1)

    async def extract_url(
        self,
        url: str,
        *,
        use_browser: bool = False,
        engine: str = "chromium",
        goal_hint: str = "",
        allow_vision: bool = True,
    ) -> ExtractedPageData:
        if not is_safe_http_url(url):
            return ExtractedPageData(url=url, title="", method="rejected", error="Unsafe URL")

        light: ExtractedPageData | None = None
        if not use_browser:
            light = await self._extract_http(url)
            if not _needs_browser_upgrade(url, light):
                return light
            # Respect explicit human-verification / CAPTCHA gate without attempting bypass
            lower_text = light.text_content.lower()
            if any(sig in lower_text for sig in AUTH_OR_BOT_SIGNALS):
                return ExtractedPageData(
                    url=light.url,
                    title=light.title,
                    method=light.method,
                    text_content=light.text_content,
                    error="Site requested human verification or CAPTCHA (manual action required).",
                )

        async with self._browser_sem:
            try:
                pw_res = await asyncio.wait_for(
                    self._extract_playwright(
                        url, engine=engine, goal_hint=goal_hint, allow_vision=allow_vision
                    ),
                    timeout=14.0,
                )
            except asyncio.TimeoutError:
                pw_res = ExtractedPageData(
                    url=url,
                    title="",
                    method=f"playwright-{engine}",
                    error="Timed out loading website in browser.",
                )
        if pw_res.error is None:
            if (
                light is not None
                and light.error is None
                and len(light.products) > len(pw_res.products)
                and len(pw_res.text_content) < 200
            ):
                return light
            return pw_res
        if light is not None and light.error is None:
            return light
        return pw_res

    async def _extract_http(self, url: str) -> ExtractedPageData:
        try:
            async with httpx.AsyncClient(timeout=7.5, follow_redirects=True) as client:
                resp = await client.get(
                    url,
                    headers={
                        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/136.0.0.0 Safari/537.36",
                        "Accept-Language": "en-IN,en;q=0.9",
                    },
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

    async def _extract_playwright(
        self,
        url: str,
        engine: str = "chromium",
        *,
        goal_hint: str = "",
        allow_vision: bool = True,
    ) -> ExtractedPageData:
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

            managed = browser_manager._sessions.get(session.session_id)
            page = managed.active_page if managed else None
            if page is not None and not page.is_closed():
                try:
                    await page.wait_for_selector(
                        "li.product-base, [data-component-type='s-search-result'], [data-id], article",
                        timeout=2200,
                    )
                except Exception:
                    pass
                try:
                    await page.mouse.wheel(0, 900)
                    await page.wait_for_timeout(850)
                except Exception:
                    pass
                html = await page.content()
                parsed = self.parse_html(page.url or nav.url or url, html, method=f"playwright-{engine}")
                # Supplement with DOM-rendered product cards if static HTML lacked cards or prices
                missing_prices = sum(1 for p in parsed.products if p.get("price") in (None, "", "Not available"))
                if len(parsed.products) < 3 or missing_prices >= len(parsed.products) // 2:
                    dom_products = await self._extract_dom_products(page, page.url or url)
                    if dom_products:
                        by_url = {p.get("url"): p for p in parsed.products if p.get("url")}
                        for dp in dom_products:
                            existing = by_url.get(dp["url"])
                            if existing:
                                if existing.get("price") in (None, "", "Not available") and dp.get("price") not in (None, "", "Not available"):
                                    existing["price"] = dp["price"]
                                if not existing.get("image") and dp.get("image"):
                                    existing["image"] = dp["image"]
                            else:
                                parsed.products.append(dp)
                        # Prefer priced items first
                        parsed.products.sort(key=lambda item: item.get("price") in (None, "", "Not available"))

                # Autonomous Vision AI fallback if DOM lacked priced products and tables
                has_priced_items = any(
                    p.get("price") not in (None, "", "Not available") for p in parsed.products
                )
                if (
                    allow_vision
                    and not has_priced_items
                    and not parsed.tables
                    and get_settings().nvidia_api_key
                ):
                    await self._supplement_with_vision(page, parsed, goal_hint=goal_hint)
                return parsed

            text = nav.content_snippet
            return ExtractedPageData(
                url=nav.url or url,
                title=nav.title,
                method=f"playwright-{engine}",
                emails=sorted(set(EMAIL_RE.findall(text)))[:8],
                phones=sorted(set(PHONE_RE.findall(text)))[:6],
                prices=sorted(set(PRICE_RE.findall(text)))[:12],
                text_content=text,
                injection_warnings=detect_prompt_injection_signals(text),
            )
        except Exception as exc:
            clean_err = str(exc).split("Call log:")[0].strip()
            return ExtractedPageData(
                url=url, title="", method=f"playwright-{engine}", error=clean_err
            )
        finally:
            if session is not None:
                await browser_manager.close_session(session.session_id)

    async def _supplement_with_vision(
        self, page: Any, parsed: ExtractedPageData, *, goal_hint: str = ""
    ) -> None:
        """Uses Vision AI on the rendered tab screenshot when DOM extraction finds no priced items."""
        try:
            from backend.agent.planner import planner

            shot_bytes = await page.screenshot(type="jpeg", quality=72, full_page=False)
            if not shot_bytes:
                return
            data_url = f"data:image/jpeg;base64,{base64.b64encode(shot_bytes).decode('ascii')}"
            vis = await planner.extract_from_screenshot(
                parsed.url, data_url, goal_hint=goal_hint
            )
            vis_products = vis.get("products") if isinstance(vis, dict) else None
            added = False
            if isinstance(vis_products, list):
                existing_names = {str(p.get("name", "")).lower() for p in parsed.products}
                for item in vis_products[:6]:
                    if not isinstance(item, dict):
                        continue
                    name = sanitize_untrusted_text(str(item.get("name") or ""), 140)
                    price = sanitize_untrusted_text(str(item.get("price") or "Not available"), 40)
                    details = sanitize_untrusted_text(str(item.get("details") or ""), 180)
                    if not name or name.lower() in existing_names:
                        continue
                    existing_names.add(name.lower())
                    parsed.products.append(
                        {
                            "name": name,
                            "price": price,
                            "url": parsed.url,
                            "image": None,
                            "details": details or "Extracted visually from page screenshot",
                        }
                    )
                    if price and price != "Not available" and price not in parsed.prices:
                        parsed.prices.append(price)
                    added = True
            vis_summary = sanitize_untrusted_text(str(vis.get("summary") or ""), 500) if isinstance(vis, dict) else ""
            if vis_summary:
                parsed.text_content = (
                    f"{parsed.text_content}\nVisual Screenshot Summary: {vis_summary}".strip()
                )
            if added or vis_summary:
                parsed.method = f"{parsed.method}+vision"
        except Exception:
            # Never fail page extraction if optional Vision fallback raises
            return

    async def _extract_dom_products(self, page: Any, base_url: str) -> list[dict[str, Any]]:
        try:
            raw = await page.evaluate(
                """() => {
                    const priceRe = /(?:₹|\\$|€|£|INR|Rs\\.?)\\s?[0-9][0-9,]*(?:\\.\\d{1,2})?/;
                    const selectors = [
                        "[data-component-type='s-search-result']",
                        "li.product-base",
                        "[data-id]",
                        "article",
                        "[class*='product']",
                        "[class*='card']"
                    ];
                    const seen = new Set();
                    const out = [];
                    for (const sel of selectors) {
                        const nodes = document.querySelectorAll(sel);
                        for (const node of nodes) {
                            const text = (node.innerText || '').replace(/\\s+/g, ' ').trim();
                            if (!text || text.length < 15 || text.length > 700) continue;
                            const priceMatch = text.match(priceRe);
                            if (!priceMatch) continue;
                            const anchor = node.querySelector("a[href]");
                            if (!anchor || !anchor.href) continue;
                            if (seen.has(anchor.href)) continue;
                            seen.add(anchor.href);
                            const titleEl = node.querySelector("h2, h3, h4, [class*='title'], [class*='name'], [class*='brand']");
                            const title = (titleEl ? titleEl.innerText : anchor.innerText || '').replace(/\\s+/g, ' ').trim().slice(0, 140);
                            if (!title || title.length < 4 || title.toLowerCase().startsWith('sponsored') || anchor.href.includes('/sspa/click')) continue;
                            const img = node.querySelector("img[src]");
                            out.push({
                                name: title,
                                price: priceMatch[0],
                                url: anchor.href,
                                image: img ? img.src : null,
                                details: text.slice(0, 180)
                            });
                            if (out.length >= 10) return out;
                        }
                    }
                    return out;
                }"""
            )
            results: list[dict[str, Any]] = []
            for item in raw or []:
                href = str(item.get("url") or "")
                if not is_safe_http_url(href):
                    href = base_url
                results.append(
                    {
                        "name": sanitize_untrusted_text(str(item.get("name") or ""), 140),
                        "price": sanitize_untrusted_text(str(item.get("price") or "Not available"), 40),
                        "url": href,
                        "image": item.get("image") if is_safe_http_url(str(item.get("image") or "")) else None,
                        "details": sanitize_untrusted_text(str(item.get("details") or ""), 180),
                    }
                )
            return results
        except Exception:
            return []

    def parse_html(self, url: str, html: str, method: str = "bs4") -> ExtractedPageData:
        soup = BeautifulSoup(html, "lxml")

        # Extract JSON-LD products BEFORE removing script tags
        products = self._extract_jsonld_products(soup, url)

        for tag in soup(["script", "style", "noscript", "svg"]):
            tag.decompose()

        title = sanitize_untrusted_text(soup.title.get_text(" ", strip=True), 220) if soup.title else ""
        headings = [
            sanitize_untrusted_text(h.get_text(" ", strip=True), 160)
            for h in soup.select("h1, h2, h3")[:14]
        ]
        headings = [h for h in headings if h]

        if len(products) < 4:
            products.extend(self._extract_html_card_products(soup, url, existing=products))

        links: list[dict[str, str]] = []
        for a in soup.select("a[href]")[:25]:
            href = urljoin(url, str(a.get("href") or "").strip())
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
            urljoin(url, str(img.get("src") or ""))
            for img in soup.select("img[src]")[:10]
            if is_safe_http_url(urljoin(url, str(img.get("src") or "")))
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
            products=products[:12],
            emails=sorted(set(EMAIL_RE.findall(cleaned_text)))[:8],
            phones=sorted(set(PHONE_RE.findall(cleaned_text)))[:6],
            prices=sorted(set(PRICE_RE.findall(cleaned_text)))[:14],
            images=images,
            text_content=cleaned_text,
            injection_warnings=detect_prompt_injection_signals(cleaned_text),
        )

    def _extract_jsonld_products(self, soup: BeautifulSoup, base_url: str) -> list[dict[str, Any]]:
        found: list[dict[str, Any]] = []
        for script in soup.select("script[type='application/ld+json']"):
            raw = script.string or script.get_text() or ""
            if not raw.strip():
                continue
            try:
                data = json.loads(raw)
            except Exception:
                continue

            nodes = data if isinstance(data, list) else [data]
            for node in nodes:
                if not isinstance(node, dict):
                    continue
                if node.get("@type") == "ItemList" and isinstance(node.get("itemListElement"), list):
                    for el in node["itemListElement"][:12]:
                        item = el.get("item") if isinstance(el, dict) and isinstance(el.get("item"), dict) else el
                        if isinstance(item, dict) and item.get("name"):
                            prod = self._normalize_jsonld_item(item, base_url)
                            if prod:
                                found.append(prod)
                elif node.get("@type") == "Product" and node.get("name"):
                    prod = self._normalize_jsonld_item(node, base_url)
                    if prod:
                        found.append(prod)
        return found

    def _normalize_jsonld_item(self, item: dict[str, Any], base_url: str) -> dict[str, Any] | None:
        name = sanitize_untrusted_text(str(item.get("name") or ""), 140)
        if not name:
            return None
        href = urljoin(base_url, str(item.get("url") or base_url))
        if not is_safe_http_url(href):
            href = base_url
        offers = item.get("offers")
        if isinstance(offers, list):
            offers = offers[0] if offers else {}
        price = "Not available"
        if isinstance(offers, dict) and offers.get("price") is not None:
            curr = str(offers.get("priceCurrency") or "")
            price = f"{curr} {offers.get('price')}".strip()
        img = item.get("image")
        if isinstance(img, list):
            img = img[0] if img else None
        img_url = urljoin(base_url, str(img)) if isinstance(img, str) else None
        if img_url and not is_safe_http_url(img_url):
            img_url = None
        return {
            "name": name,
            "price": price,
            "url": href,
            "image": img_url,
            "details": sanitize_untrusted_text(str(item.get("description") or ""), 160) or None,
        }

    def _extract_html_card_products(
        self, soup: BeautifulSoup, base_url: str, existing: list[dict[str, Any]]
    ) -> list[dict[str, Any]]:
        seen_urls = {p.get("url") for p in existing}
        found: list[dict[str, Any]] = []
        selectors = [
            "[data-component-type='s-search-result']",
            "li.product-base",
            "[data-id]",
            "article",
            "[class*='product']",
        ]
        for sel in selectors:
            for node in soup.select(sel)[:35]:
                text = sanitize_untrusted_text(node.get_text(" ", strip=True), 500)
                if len(text) < 15:
                    continue
                pm = PRICE_RE.search(text)
                if not pm:
                    continue
                anchor = node.select_one("a[href]")
                if not anchor:
                    continue
                href = urljoin(base_url, str(anchor.get("href") or "").strip())
                if not is_safe_http_url(href) or href in seen_urls:
                    continue
                title_el = node.select_one("h2, h3, h4, [class*='title'], [class*='name']")
                name = sanitize_untrusted_text(
                    title_el.get_text(" ", strip=True) if title_el else anchor.get_text(" ", strip=True),
                    140,
                )
                if len(name) < 4 or name.lower().startswith("sponsored") or "/sspa/click" in href:
                    continue
                img = node.select_one("img[src]")
                img_url = urljoin(base_url, str(img.get("src") or "")) if img else None
                if img_url and not is_safe_http_url(img_url):
                    img_url = None
                seen_urls.add(href)
                found.append(
                    {
                        "name": name,
                        "price": pm.group(0),
                        "url": href,
                        "image": img_url,
                        "details": text[:160],
                    }
                )
                if len(found) >= 10:
                    return found
        return found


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
