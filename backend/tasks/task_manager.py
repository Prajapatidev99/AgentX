from __future__ import annotations

import asyncio
import re
import time
import uuid
from datetime import datetime, timezone
from typing import Any

from backend.agent.error_recovery import error_recovery
from backend.agent.memory import agent_memory
from backend.agent.planner import TaskPlan, planner
from backend.agent.verification import verification_manager
from backend.ai.provider import AIProviderError
from backend.config import get_settings
from backend.database.connection import db
from backend.extraction.extractor import ExtractedPageData, extractor
from backend.search.search_manager import SearchResultItem, search_manager

URL_RE = re.compile(r"https?://[^\s,]+")


class TaskManager:
    """Coordinates async task planning, parallel bounded extraction, verification, and WS updates."""

    def __init__(self) -> None:
        self._running_jobs: dict[str, asyncio.Task[None]] = {}
        self._pause_events: dict[str, asyncio.Event] = {}
        self._ws_clients: set[Any] = set()

    def register_ws(self, ws: Any) -> None:
        self._ws_clients.add(ws)

    def unregister_ws(self, ws: Any) -> None:
        self._ws_clients.discard(ws)

    async def _broadcast(self, event: dict[str, Any]) -> None:
        dead = []
        for ws in list(self._ws_clients):
            try:
                await ws.send_json(event)
            except Exception:
                dead.append(ws)
        for ws in dead:
            self._ws_clients.discard(ws)

    async def _log(self, task_id: str, step: str, message: str, level: str = "info") -> None:
        now = datetime.now(timezone.utc).isoformat()
        await db.append_task_log(task_id, step, message, level, now)
        await self._broadcast(
            {
                "type": "task_log",
                "task_id": task_id,
                "step": step,
                "message": message,
                "level": level,
                "timestamp": now,
            }
        )

    async def start_task(
        self,
        instruction: str,
        *,
        engine: str = "chromium",
        provider_id: str | None = None,
        model: str | None = None,
        base_url: str | None = None,
        save_to_memory: bool = True,
    ) -> dict[str, Any]:
        task_id = f"task-{uuid.uuid4().hex[:10]}"
        now = datetime.now(timezone.utc).isoformat()
        record = {
            "id": task_id,
            "instruction": instruction.strip(),
            "status": "Pending",
            "engine": engine,
            "plan": None,
            "visited_urls": [],
            "extracted_data": [],
            "result": None,
            "error_message": None,
            "requires_user_action": False,
            "user_action_reason": None,
            "created_at": now,
            "started_at": now,
            "completed_at": None,
        }
        await db.create_task(record)

        pause_ev = asyncio.Event()
        pause_ev.set()
        self._pause_events[task_id] = pause_ev

        job = asyncio.create_task(
            self._execute_task(
                task_id,
                instruction.strip(),
                engine=engine,
                provider_id=provider_id,
                model=model,
                base_url=base_url,
                save_to_memory=save_to_memory,
            )
        )
        self._running_jobs[task_id] = job
        return record

    async def _wait_if_paused(self, task_id: str) -> None:
        ev = self._pause_events.get(task_id)
        if ev is not None:
            await ev.wait()

    async def pause_task(self, task_id: str) -> bool:
        ev = self._pause_events.get(task_id)
        if ev is None:
            return False
        ev.clear()
        await db.update_task(task_id, {"status": "Waiting for User", "user_action_reason": "Paused by user"})
        await self._log(task_id, "pause", "Task paused by user.")
        await self._broadcast({"type": "task_status", "task_id": task_id, "status": "Waiting for User"})
        return True

    async def resume_task(self, task_id: str) -> bool:
        ev = self._pause_events.get(task_id)
        if ev is None:
            return False
        await db.update_task(
            task_id, {"status": "Running", "requires_user_action": False, "user_action_reason": None}
        )
        ev.set()
        await self._log(task_id, "resume", "Task resumed by user.")
        await self._broadcast({"type": "task_status", "task_id": task_id, "status": "Running"})
        return True

    async def cancel_task(self, task_id: str) -> bool:
        job = self._running_jobs.get(task_id)
        if job and not job.done():
            job.cancel()
        await db.update_task(
            task_id,
            {
                "status": "Cancelled",
                "completed_at": datetime.now(timezone.utc).isoformat(),
            },
        )
        await self._log(task_id, "cancel", "Task cancelled by user.", level="warning")
        await self._broadcast({"type": "task_status", "task_id": task_id, "status": "Cancelled"})
        return True

    async def _execute_task(
        self,
        task_id: str,
        instruction: str,
        *,
        engine: str,
        provider_id: str | None,
        model: str | None,
        base_url: str | None,
        save_to_memory: bool,
    ) -> None:
        try:
            task_started = time.monotonic()
            await db.update_task(task_id, {"status": "Planning"})
            await self._broadcast({"type": "task_status", "task_id": task_id, "status": "Planning"})
            await self._log(task_id, "planning", "Generating structured execution plan...")

            plan: TaskPlan
            ai_available = True
            try:
                plan = await planner.create_plan(
                    instruction,
                    provider_id=provider_id,
                    model=model,
                    base_url=base_url,
                )
            except AIProviderError as exc:
                decision = error_recovery.classify(exc)
                await self._log(
                    task_id,
                    "planning",
                    f"AI Planner unavailable ({decision.message}); running deterministic web extraction fallback without AI synthesis.",
                    level="warning",
                )
                ai_available = False
                explicit_urls = URL_RE.findall(instruction)
                plan = TaskPlan(
                    objective=instruction[:160],
                    search_queries=[] if explicit_urls else [instruction[:140]],
                    target_urls=explicit_urls,
                    extraction_fields=["title", "prices", "contacts"],
                    steps=[],
                    used_ai=False,
                    planner_note=f"Fallback web extraction only ({decision.message})",
                )

            await db.update_task(task_id, {"status": "Running", "plan": plan.model_dump()})
            await self._broadcast(
                {"type": "task_plan", "task_id": task_id, "plan": plan.model_dump(), "status": "Running"}
            )
            await self._wait_if_paused(task_id)

            candidate_urls: list[str] = list(plan.target_urls)
            search_hits: dict[str, SearchResultItem] = {}
            for query in plan.search_queries[:2]:
                await self._log(task_id, "search", f"Searching public web for: {query}")
                results = await search_manager.search_web(query, max_results=4, engine=engine)
                for r in results:
                    search_hits.setdefault(r.url.split("#")[0], r)
                    candidate_urls.append(r.url)

            # Broaden fallback to raw user instruction via browser search if refined queries yielded empty
            if not candidate_urls:
                await self._log(task_id, "search", "Broadening search via Playwright browser...")
                results = await search_manager.search_web(instruction[:120], max_results=4, engine=engine)
                for r in results:
                    search_hits.setdefault(r.url.split("#")[0], r)
                    candidate_urls.append(r.url)

            urls = search_manager.deduplicate_urls(candidate_urls)[:4]
            if not urls:
                raise RuntimeError("No accessible target URLs or search results were found for this query.")

            await self._log(task_id, "extract", f"Collecting data from {len(urls)} source(s)...")
            await self._wait_if_paused(task_id)

            semaphore = asyncio.Semaphore(get_settings().max_concurrent_browsers)

            async def _fetch_one(u: str, per_site_timeout: float = 16.0) -> ExtractedPageData:
                async with semaphore:
                    await self._wait_if_paused(task_id)
                    await self._log(task_id, "visit", f"Opening {u}")
                    try:
                        data = await asyncio.wait_for(
                            extractor.extract_url(
                                u, use_browser=False, engine=engine, goal_hint=instruction
                            ),
                            timeout=per_site_timeout,
                        )
                    except asyncio.TimeoutError:
                        data = ExtractedPageData(
                            url=u,
                            title="",
                            method="timeout",
                            error="Timed out loading website.",
                        )
                    await self._broadcast(
                        {
                            "type": "task_visit",
                            "task_id": task_id,
                            "url": data.url,
                            "method": data.method,
                            "products_found": len(data.products),
                        }
                    )
                    if data.error is None:
                        await self._log(
                            task_id,
                            "visit",
                            f"Loaded {u} via {data.method} ({len(data.products)} items)",
                        )
                    return data

            extracted_pages = await asyncio.gather(*(_fetch_one(u) for u in urls))
            visited_urls = [p.url for p in extracted_pages]
            valid_pages = [p for p in extracted_pages if p.error is None]

            # Self-correction reflection pass when initial pages lack priced items or rich tables/text
            has_priced_items = any(
                pr.get("price") not in (None, "", "Not available")
                for vp in valid_pages
                for pr in vp.products
            )
            has_rich_details = any(
                len(vp.tables) > 0 or len(vp.products) >= 2 or len(vp.text_content) >= 900
                for vp in valid_pages
            )
            elapsed = time.monotonic() - task_started
            if ai_available and not has_priced_items and not has_rich_details and elapsed < 26.0:
                weak_reason = (
                    "All initial websites failed or restricted extraction."
                    if not valid_pages
                    else "Initial pages lacked priced products, tables, or detailed content."
                )
                await self._log(task_id, "reflect", "Refining search queries for stronger results...")
                refined_queries = await planner.refine_search_queries(
                    instruction,
                    list(plan.search_queries),
                    weak_reason,
                    provider_id=provider_id,
                    model=model,
                    base_url=base_url,
                )
                if refined_queries:
                    seen_urls = {u.split("#")[0] for u in urls}
                    retry_candidates: list[str] = []
                    for rq in refined_queries[:1]:
                        await self._log(task_id, "search", f"Self-correcting search: {rq}")
                        r_hits = await search_manager.search_web(rq, max_results=3, engine=engine)
                        for r in r_hits:
                            canonical_r = r.url.split("#")[0]
                            search_hits.setdefault(canonical_r, r)
                            if canonical_r not in seen_urls:
                                seen_urls.add(canonical_r)
                                retry_candidates.append(r.url)
                    retry_urls = search_manager.deduplicate_urls(retry_candidates)[:2]
                    if retry_urls:
                        extra_pages = await asyncio.gather(
                            *(_fetch_one(u, per_site_timeout=12.0) for u in retry_urls)
                        )
                        extracted_pages.extend(extra_pages)
                        visited_urls = [p.url for p in extracted_pages]
                        valid_pages = [p for p in extracted_pages if p.error is None]

            if not valid_pages:
                if not search_hits:
                    first_err = extracted_pages[0].error or "All target websites failed to load."
                    raise RuntimeError(first_err)

                # Websites rejected automated page scraping (e.g. HTTP/2 CDN or anti-bot),
                # but search snippets & direct booking/website links are ready for the browser.
                hit_list = list(search_hits.values())[:8]
                ai_analysis = None
                if ai_available:
                    await self._log(task_id, "analyze", "Summarizing matching websites for browser...")
                    snippet_payload = [
                        {
                            "url": h.url[:220],
                            "title": h.title,
                            "headings": [h.title] if h.title else [],
                            "products": [],
                            "prices": [],
                            "emails": [],
                            "phones": [],
                            "tables": [],
                            "excerpt": h.snippet[:1200],
                        }
                        for h in hit_list
                    ]
                    try:
                        ai_analysis = await planner.synthesize_findings(
                            instruction,
                            snippet_payload,
                            provider_id=provider_id,
                            model=model,
                            base_url=base_url,
                        )
                    except AIProviderError:
                        ai_analysis = None

                direct_products = [
                    {
                        "name": h.title or h.url,
                        "price": "See site",
                        "url": h.url,
                        "source": h.title[:45] or h.url,
                        "details": h.snippet or "Open this website directly in your browser to view live options.",
                    }
                    for h in hit_list
                ]
                verified_sources = [h.url for h in hit_list]
                final_result = {
                    "objective": plan.objective,
                    "used_ai": bool(ai_analysis),
                    "summary": (
                        ai_analysis.get("summary")
                        if ai_analysis and ai_analysis.get("summary")
                        else f"Found {len(hit_list)} matching website(s). Click any Visit Website card below to open and continue directly in your browser."
                    ),
                    "products": direct_products,
                    "comparison": {"columns": [], "rows": [], "conflicts": [], "missing_fields_count": 0},
                    "key_findings": (
                        list(ai_analysis.get("verified_findings") or [])
                        if ai_analysis
                        else [f"{h.title}: {h.snippet}" if h.snippet else h.title for h in hit_list[:4] if h.title]
                    ),
                    "sources": verified_sources,
                    "failed_sources": [
                        {"url": p.url, "error": error_recovery.classify(RuntimeError(p.error or "")).message}
                        for p in extracted_pages
                        if p.error
                    ],
                    "limitations": [
                        "Direct live scraping was restricted by these websites; open any Visit Website card in Browser to view live prices or book."
                    ],
                    "conclusion": (
                        ai_analysis.get("conclusion")
                        if ai_analysis and ai_analysis.get("conclusion")
                        else "Click Visit Website on any option above to view live schedules, prices, or complete booking in Browser."
                    ),
                }
                await db.update_task(
                    task_id,
                    {
                        "status": "Completed",
                        "visited_urls": verified_sources,
                        "extracted_data": [{"title": h.title, "url": h.url} for h in hit_list],
                        "result": final_result,
                        "completed_at": datetime.now(timezone.utc).isoformat(),
                    },
                )
                await self._log(task_id, "complete", "Found websites ready to open in browser.")
                await self._broadcast(
                    {
                        "type": "task_completed",
                        "task_id": task_id,
                        "status": "Completed",
                        "result": final_result,
                    }
                )
                return

            ai_analysis: dict[str, Any] | None = None
            if ai_available:
                await self._log(task_id, "analyze", "Synthesizing extracted data with AI provider...")
                sources_payload = [
                    {
                        "url": p.url[:220],
                        "title": p.title,
                        "headings": p.headings[:5],
                        "products": [
                            {
                                "name": str(pr.get("name", ""))[:120],
                                "price": pr.get("price"),
                                "url": str(pr.get("url", ""))[:200],
                                "details": str(pr.get("details", ""))[:140],
                            }
                            for pr in p.products[:5]
                        ],
                        "prices": p.prices[:6],
                        "emails": p.emails[:3],
                        "phones": p.phones[:3],
                        "tables": p.tables[:2],
                        "excerpt": p.text_content[:1200],
                    }
                    for p in valid_pages
                ]
                try:
                    ai_analysis = await planner.synthesize_findings(
                        instruction,
                        sources_payload,
                        provider_id=provider_id,
                        model=model,
                        base_url=base_url,
                    )
                except AIProviderError as exc:
                    await self._log(
                        task_id,
                        "analyze",
                        f"AI synthesis skipped due to provider error: {exc}",
                        level="warning",
                    )

            verified = verification_manager.verify(extracted_pages, ai_analysis)
            direct_products = [
                {**prod, "source": p.title[:45] or p.url}
                for p in valid_pages
                for prod in p.products[:5]
            ]
            direct_products.sort(
                key=lambda item: item.get("price") in (None, "", "Not available")
            )
            direct_products = direct_products[:15]
            final_result = {
                "objective": plan.objective,
                "used_ai": bool(ai_analysis),
                "summary": (
                    ai_analysis.get("summary")
                    if ai_analysis and ai_analysis.get("summary")
                    else (
                        f"Found {len(direct_products)} matching product(s) across {len(valid_pages)} website(s)."
                        if direct_products
                        else f"Collected information from {len(valid_pages)} website(s)."
                    )
                ),
                "products": direct_products,
                "comparison": verified["comparison"],
                "key_findings": verified["verified_findings"],
                "sources": verified["verified_sources"],
                "failed_sources": verified["failed_sources"],
                "limitations": verified["limitations"],
                "conclusion": (
                    ai_analysis.get("conclusion")
                    if ai_analysis and ai_analysis.get("conclusion")
                    else "Click any website card or link above to view full product details."
                ),
            }

            extracted_preview = [
                {"title": p.title, "url": p.url, "prices": p.prices, "emails": p.emails}
                for p in valid_pages
            ]

            await db.update_task(
                task_id,
                {
                    "status": "Completed",
                    "visited_urls": visited_urls,
                    "extracted_data": extracted_preview,
                    "result": final_result,
                    "completed_at": datetime.now(timezone.utc).isoformat(),
                },
            )
            await self._log(task_id, "complete", "Task completed.")
            await self._broadcast(
                {
                    "type": "task_completed",
                    "task_id": task_id,
                    "status": "Completed",
                    "result": final_result,
                }
            )

            if save_to_memory:
                try:
                    await agent_memory.save_memory(
                        category="research",
                        title=plan.objective,
                        content={
                            "summary": final_result["summary"],
                            "sources": final_result["sources"],
                        },
                        source_task_id=task_id,
                    )
                except Exception:
                    pass

        except asyncio.CancelledError:
            await db.update_task(
                task_id,
                {"status": "Cancelled", "completed_at": datetime.now(timezone.utc).isoformat()},
            )
        except Exception as exc:
            decision = error_recovery.classify(exc)
            next_status = "Waiting for User" if decision.requires_user_action else "Failed"
            await db.update_task(
                task_id,
                {
                    "status": next_status,
                    "error_message": decision.message,
                    "requires_user_action": decision.requires_user_action,
                    "user_action_reason": decision.user_reason,
                    "completed_at": None
                    if decision.requires_user_action
                    else datetime.now(timezone.utc).isoformat(),
                },
            )
            await self._log(task_id, "error", decision.message, level="error")
            await self._broadcast(
                {
                    "type": "task_failed",
                    "task_id": task_id,
                    "status": next_status,
                    "error": decision.message,
                }
            )
        finally:
            self._running_jobs.pop(task_id, None)
            self._pause_events.pop(task_id, None)


task_manager = TaskManager()
