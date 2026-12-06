from __future__ import annotations

import csv
import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Literal

from openpyxl import Workbook
from reportlab.lib import colors
from reportlab.lib.pagesizes import letter
from reportlab.lib.styles import getSampleStyleSheet
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

from backend.config import get_settings

ReportFormat = Literal["pdf", "xlsx", "csv", "json", "markdown"]


def generate_report(
    report_id: str,
    title: str,
    objective: str,
    summary: str,
    comparison: dict[str, Any],
    findings: list[str],
    sources: list[str],
    limitations: list[str],
    conclusion: str,
    fmt: ReportFormat,
) -> Path:
    reports_dir = get_settings().reports_dir
    reports_dir.mkdir(parents=True, exist_ok=True)
    generated_at = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC")

    ext_map = {
        "pdf": "pdf",
        "xlsx": "xlsx",
        "csv": "csv",
        "json": "json",
        "markdown": "md",
    }
    output_path = reports_dir / f"{report_id}.{ext_map[fmt]}"

    payload = {
        "report_id": report_id,
        "title": title,
        "research_date": generated_at,
        "objective": objective,
        "summary": summary,
        "comparison": comparison,
        "key_findings": findings,
        "sources": sources,
        "limitations": limitations,
        "conclusion": conclusion,
    }

    if fmt == "json":
        output_path.write_text(json.dumps(payload, indent=2, ensure_ascii=False), encoding="utf-8")
        return output_path

    if fmt == "markdown":
        lines = [
            f"# {title}",
            "",
            f"**Research Date:** {generated_at}",
            f"**Objective:** {objective}",
            "",
            "## Summary",
            summary,
            "",
            "## Key Findings",
            *[f"- {item}" for item in findings],
            "",
            "## Comparison Table",
        ]
        cols: list[str] = comparison.get("columns", [])
        rows: list[dict[str, Any]] = comparison.get("rows", [])
        if cols and rows:
            lines.append("| " + " | ".join(cols) + " |")
            lines.append("| " + " | ".join("---" for _ in cols) + " |")
            for row in rows:
                lines.append("| " + " | ".join(str(row.get(c, "Not available")) for c in cols) + " |")
        else:
            lines.append("_No tabular comparison items available._")

        lines.extend(
            [
                "",
                "## Sources",
                *[f"- {src}" for src in sources],
                "",
                "## Limitations",
                *[f"- {lim}" for lim in limitations],
                "",
                "## Conclusion",
                conclusion,
            ]
        )
        output_path.write_text("\n".join(lines), encoding="utf-8")
        return output_path

    if fmt == "csv":
        cols = comparison.get("columns", []) or ["finding"]
        rows = comparison.get("rows", [])
        with output_path.open("w", newline="", encoding="utf-8") as fh:
            writer = csv.writer(fh)
            writer.writerow(cols)
            if rows:
                for row in rows:
                    writer.writerow([row.get(c, "Not available") for c in cols])
            else:
                for item in findings:
                    writer.writerow([item])
        return output_path

    if fmt == "xlsx":
        wb = Workbook()
        ws_overview = wb.active
        ws_overview.title = "Overview"
        ws_overview.append(["Title", title])
        ws_overview.append(["Research Date", generated_at])
        ws_overview.append(["Objective", objective])
        ws_overview.append(["Summary", summary])
        ws_overview.append(["Conclusion", conclusion])
        ws_overview.append([])
        ws_overview.append(["Key Findings"])
        for f in findings:
            ws_overview.append([f])
        ws_overview.append([])
        ws_overview.append(["Sources"])
        for s in sources:
            ws_overview.append([s])
        ws_overview.append([])
        ws_overview.append(["Limitations"])
        for lim in limitations:
            ws_overview.append([lim])

        ws_comp = wb.create_sheet("Comparison")
        cols = comparison.get("columns", [])
        rows = comparison.get("rows", [])
        if cols:
            ws_comp.append(cols)
            for row in rows:
                ws_comp.append([str(row.get(c, "Not available")) for c in cols])

        wb.save(output_path)
        return output_path

    # PDF via ReportLab
    doc = SimpleDocTemplate(str(output_path), pagesize=letter, title=title)
    styles = getSampleStyleSheet()
    story: list[Any] = [
        Paragraph(title, styles["Title"]),
        Spacer(1, 8),
        Paragraph(f"<b>Research Date:</b> {generated_at}", styles["Normal"]),
        Paragraph(f"<b>Objective:</b> {objective}", styles["Normal"]),
        Spacer(1, 10),
        Paragraph("Summary", styles["Heading2"]),
        Paragraph(summary, styles["Normal"]),
        Spacer(1, 10),
    ]

    if findings:
        story.append(Paragraph("Key Findings", styles["Heading2"]))
        for item in findings:
            story.append(Paragraph(f"• {item}", styles["Normal"]))
        story.append(Spacer(1, 10))

    cols = comparison.get("columns", [])
    rows = comparison.get("rows", [])
    if cols and rows:
        story.append(Paragraph("Comparison Table", styles["Heading2"]))
        table_data = [cols] + [[str(r.get(c, "Not available"))[:45] for c in cols] for r in rows]
        tbl = Table(table_data, repeatRows=1)
        tbl.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, 0), colors.black),
                    ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                    ("GRID", (0, 0), (-1, -1), 0.5, colors.grey),
                    ("FONTSIZE", (0, 0), (-1, -1), 8),
                    ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ]
            )
        )
        story.append(tbl)
        story.append(Spacer(1, 10))

    if sources:
        story.append(Paragraph("Sources", styles["Heading2"]))
        for src in sources:
            story.append(Paragraph(f"• {src}", styles["Normal"]))
        story.append(Spacer(1, 10))

    if limitations:
        story.append(Paragraph("Limitations", styles["Heading2"]))
        for lim in limitations:
            story.append(Paragraph(f"• {lim}", styles["Normal"]))
        story.append(Spacer(1, 10))

    story.append(Paragraph("Conclusion", styles["Heading2"]))
    story.append(Paragraph(conclusion, styles["Normal"]))
    doc.build(story)
    return output_path
