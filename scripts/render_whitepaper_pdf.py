#!/usr/bin/env python3
"""Render WHITEPAPER.md -> VVU_Whitepaper.pdf (clean typographic PDF, reportlab)."""
import re, sys
from reportlab.lib.pagesizes import A4
from reportlab.lib.units import mm
from reportlab.lib.colors import HexColor
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.enums import TA_LEFT
from reportlab.platypus import (SimpleDocTemplate, Paragraph, Spacer, Table,
                                TableStyle, HRFlowable, KeepTogether)

SRC = "/home/z/my-project/WHITEPAPER.md"
OUT = "/home/z/my-project/vvu-preorders-site/docs/VVU_Whitepaper.pdf"

ACCENT = HexColor("#3f6212")
INK = HexColor("#1a1f1a")
DIM = HexColor("#5a655a")

styles = {
    "title": ParagraphStyle("title", fontName="Helvetica-Bold", fontSize=20, leading=24, textColor=INK, spaceAfter=2),
    "subtitle": ParagraphStyle("subtitle", fontName="Helvetica-Oblique", fontSize=11, leading=14, textColor=ACCENT, spaceAfter=10),
    "h2": ParagraphStyle("h2", fontName="Helvetica-Bold", fontSize=13, leading=16, textColor=ACCENT, spaceBefore=14, spaceAfter=4),
    "h3": ParagraphStyle("h3", fontName="Helvetica-Bold", fontSize=11, leading=14, textColor=INK, spaceBefore=8, spaceAfter=3),
    "body": ParagraphStyle("body", fontName="Helvetica", fontSize=10, leading=14.5, textColor=INK, spaceAfter=5),
    "list": ParagraphStyle("list", fontName="Helvetica", fontSize=10, leading=14, textColor=INK, leftIndent=14, spaceAfter=2),
    "quote": ParagraphStyle("quote", fontName="Helvetica-Oblique", fontSize=10, leading=14, textColor=INK, leftIndent=14, borderPadding=0, spaceBefore=4, spaceAfter=6),
    "meta": ParagraphStyle("meta", fontName="Helvetica", fontSize=9.5, leading=13.5, textColor=DIM, spaceAfter=2),
    "cellh": ParagraphStyle("cellh", fontName="Helvetica-Bold", fontSize=9, leading=12, textColor=INK),
    "cell": ParagraphStyle("cell", fontName="Helvetica", fontSize=9, leading=12, textColor=INK),
    "code": ParagraphStyle("code", fontName="Courier", fontSize=8.5, leading=11, textColor=DIM,
                           leftIndent=8, spaceBefore=1, spaceAfter=1, backColor=None),
}

def esc(t: str) -> str:
    t = t.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
    t = re.sub(r"\*\*(.+?)\*\*", r"<b>\1</b>", t)
    t = re.sub(r"(?<!\*)\*([^*]+?)\*(?!\*)", r"<i>\1</i>", t)
    t = re.sub(r"`([^`]+?)`", r"<font face='Courier' size='9'>\1</font>", t)
    return t

def build_table(rows):
    data = [[Paragraph(esc(c), styles["cellh"]) for c in rows[0]]]
    for r in rows[1:]:
        data.append([Paragraph(esc(c), styles["cell"]) for c in r])
    ncols = len(rows[0])
    if ncols == 2:
        widths = [95 * mm, 75 * mm]
    else:
        widths = [95 * mm, 25 * mm, 30 * mm, 20 * mm]
    t = Table(data, colWidths=widths, repeatRows=1)
    t.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), HexColor("#eef2e6")),
        ("GRID", (0, 0), (-1, -1), 0.4, HexColor("#c3ccb3")),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("TOPPADDING", (0, 0), (-1, -1), 3),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 3),
        ("LEFTPADDING", (0, 0), (-1, -1), 5),
        ("RIGHTPADDING", (0, 0), (-1, -1), 5),
    ]))
    return t

story = []
lines = open(SRC, encoding="utf-8").read().splitlines()
i, first_h1 = 0, True
para = []

def flush():
    global para
    if para:
        txt = " ".join(para).strip()
        if txt:
            story.append(Paragraph(esc(txt), styles["body"]))
        para = []

while i < len(lines):
    ln = lines[i]
    s = ln.strip()
    if not s:
        flush(); i += 1; continue
    if s == "---":
        flush(); story.append(Spacer(1, 2)); i += 1; continue
    if s.startswith("|"):
        flush()
        rows = []
        while i < len(lines) and lines[i].strip().startswith("|"):
            cells = [c.strip() for c in lines[i].strip().strip("|").split("|")]
            if not all(re.fullmatch(r":?-{3,}:?", c) for c in cells):
                rows.append(cells)
            i += 1
        if rows:
            ncols = len(rows[0])
            # subscription table (4 cols) gets full width via smaller font already
            story.append(Spacer(1, 3)); story.append(build_table(rows)); story.append(Spacer(1, 6))
        continue
    if s.startswith("```"):
        flush()
        code = []
        i += 1
        while i < len(lines) and not lines[i].strip().startswith("```"):
            code.append(lines[i]); i += 1
        i += 1  # closing fence
        for cl in code:
            story.append(Paragraph(
                cl.strip().replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replace(" ", "&nbsp;"),
                styles["code"]))
        story.append(Spacer(1, 6))
        continue
    if s.startswith("# "):
        flush()
        if first_h1:
            story.append(Paragraph(esc(s[2:]), styles["title"])); first_h1 = False
        else:
            story.append(Paragraph(esc(s[2:]), styles["title"]))
        i += 1; continue
    if s.startswith("## "):
        flush(); story.append(Paragraph(esc(s[3:]), styles["h2"]))
        story.append(HRFlowable(width="100%", thickness=0.6, color=ACCENT, spaceAfter=5))
        i += 1; continue
    if s.startswith("### "):
        flush(); story.append(Paragraph(esc(s[4:]), styles["h3"])); i += 1; continue
    if s.startswith("> "):
        flush(); story.append(Paragraph(esc(s[2:]), styles["quote"])); i += 1; continue
    if s.startswith("- "):
        flush(); story.append(Paragraph("&bull; " + esc(s[2:]), styles["list"])); i += 1; continue
    if re.match(r"^\d+\.\s", s):
        flush(); story.append(Paragraph(esc(s), styles["list"])); i += 1; continue
    if s.startswith("*") and s.endswith("*") and not s.startswith("**"):
        flush(); story.append(Paragraph(esc(s), styles["subtitle"])); i += 1; continue
    para.append(s); i += 1
flush()

def footer(canvas, doc):
    canvas.saveState()
    canvas.setFont("Helvetica", 7.5)
    canvas.setFillColor(DIM)
    canvas.drawString(18 * mm, 10 * mm, "VVU Whitepaper V2 — Kariega Validated · Signed Truth, Not Sensors")
    canvas.drawRightString(A4[0] - 18 * mm, 10 * mm, f"Page {doc.page}")
    canvas.setStrokeColor(HexColor("#c3ccb3")); canvas.setLineWidth(0.4)
    canvas.line(18 * mm, 13 * mm, A4[0] - 18 * mm, 13 * mm)
    canvas.restoreState()

doc = SimpleDocTemplate(OUT, pagesize=A4,
                        leftMargin=18 * mm, rightMargin=18 * mm,
                        topMargin=16 * mm, bottomMargin=20 * mm,
                        title="VVU Whitepaper V2 — Kariega Validated",
                        author="Divhani Majokweni")
doc.build(story, onFirstPage=footer, onLaterPages=footer)
print("PDF written:", OUT)
