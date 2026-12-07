from __future__ import annotations

from typing import Any

from backend.extraction.extractor import ExtractedPageData, build_comparison_matrix


class VerificationManager:
    """Separates verified extracted source facts from AI synthesis, missing fields, and conflicts."""

    def verify(
        self,
        extracted_pages: list[ExtractedPageData],
        ai_analysis: dict[str, Any] | None,
    ) -> dict[str, Any]:
        valid_sources = [p for p in extracted_pages if p.error is None]
        failed_sources = [
            {"url": p.url, "error": p.error} for p in extracted_pages if p.error is not None
        ]

        injection_alerts = [
            {"url": p.url, "signals": p.injection_warnings}
            for p in extracted_pages
            if p.injection_warnings
        ]

        records = []
        if ai_analysis and isinstance(ai_analysis.get("comparison_records"), list):
            records = [r for r in ai_analysis["comparison_records"] if isinstance(r, dict)]

        # Supplement or replace vague records with directly extracted DOM product cards when available
        direct_products: list[dict[str, Any]] = []
        for p in valid_sources:
            for prod in p.products[:6]:
                direct_products.append(
                    {
                        "name": prod.get("name", "Not available"),
                        "price": prod.get("price", "Not available"),
                        "source": p.title[:40] or p.url,
                        "url": prod.get("url", p.url),
                    }
                )

        if not records and direct_products:
            records = direct_products[:10]
        elif direct_products and len(records) < 3:
            existing_names = {str(r.get("name", "")).lower() for r in records}
            for dp in direct_products:
                if str(dp["name"]).lower() not in existing_names:
                    records.append(dp)
                if len(records) >= 10:
                    break
        elif not records and valid_sources:
            records = [
                {
                    "name": p.title or p.url,
                    "price": ", ".join(p.prices[:3]) if p.prices else "Not available",
                    "contacts": ", ".join(p.emails[:2] + p.phones[:2]) or "Not available",
                    "url": p.url,
                }
                for p in valid_sources
            ]

        comparison = build_comparison_matrix(records)
        verified_urls = {p.url for p in valid_sources}

        verified_findings = []
        if ai_analysis and isinstance(ai_analysis.get("verified_findings"), list):
            verified_findings = [str(f) for f in ai_analysis["verified_findings"]]
        else:
            for p in valid_sources:
                verified_findings.append(
                    f"{p.title or p.url}: extracted {len(p.headings)} headings, {len(p.prices)} price mentions, {len(p.emails)} emails."
                )

        limitations = list(ai_analysis.get("limitations", [])) if ai_analysis else []
        for f in failed_sources:
            limitations.append(f"Could not access {f['url']}: {f['error']}")
        if injection_alerts:
            limitations.append(
                f"Detected and neutralized prompt-injection-like text on {len(injection_alerts)} source(s)."
            )

        return {
            "verified_sources": sorted(verified_urls),
            "failed_sources": failed_sources,
            "comparison": comparison,
            "verified_findings": verified_findings,
            "missing_or_unverified": ai_analysis.get("missing_or_unverified", [])
            if ai_analysis
            else [],
            "limitations": limitations,
            "injection_alerts": injection_alerts,
        }


verification_manager = VerificationManager()
