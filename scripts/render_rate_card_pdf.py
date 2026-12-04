"""Render VVU_RATE_CARD.md -> VVU_Rate_Card.pdf (the 1-page agreement, reportlab)."""
import re
from reportlab.lib.pagesizes import A4
from reportlab.lib.units import mm
from reportlab.lib import colors
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.platypus import (SimpleDocTemplate, Paragraph, Spacer, Table,
                                TableStyle, HRFlowable, KeepTogether)

SRC = "/home/z/my-project/VVU_RATE_CARD.md"
OUT = "/home/z/my-project/vvu-preorders-site/docs/VVU_Rate_Card.pdf"

ACCENT = colors.HexColor("#10b981")
INK = colors.HexColor("#111811")
MUTE = colors.HexColor("#556055")
LINE = colors.HexColor("#c8d2c8")

md = open(SRC, encoding="utf-8").read()

styles = getSampleStyleSheet()
S = {
    "title": ParagraphStyle("t", parent=styles["Title"], fontSize=16, textColor=INK, spaceAfter=2),
    "sub": ParagraphStyle("s", parent=styles["Normal"], fontSize=8, textColor=MUTE, leading=11, spaceAfter=1),
    "h2": ParagraphStyle("h", parent=styles["Heading2"], fontSize=11, textColor=INK, spaceBefore=10, spaceAfter=4),
    "h3": ParagraphStyle("h3", parent=styles["Heading3"], fontSize=9.5, textColor=INK, spaceBefore=6, spaceAfter=2),
    "body": ParagraphStyle("b", parent=styles["Normal"], fontSize=8.5, textColor=INK, leading=12, spaceAfter=3),
    "cell": ParagraphStyle("c", parent=styles["Normal"], fontSize=7.5, textColor=INK, leading=10),
    "cellh": ParagraphStyle("ch", parent=styles["Normal"], fontSize=7.5, textColor=MUTE, leading=10, fontName="Helvetica-Bold"),
}

def inline(t: str) -> str:
    t = re.sub(r"\*\*(.+?)\*\*", r"<b>\1</b>", t)
    t = re.sub(r"\*(.+?)\*", r"<i>\1</i>", t)
    t = t.replace("&", "&amp;").replace("&amp;lt;", "&lt;")
    return t

story, part = [], []

# ── header (everything before the first '---') ──────────────────────────────
head = md.split("\n---\n")[0]
for ln in head.splitlines():
    ln = ln.strip()
    if ln.startswith("# "):
        story.append(Paragraph(inline(ln[2:]), S["title"]))
    elif ln.startswith("*") and ln.endswith("*") and not ln.startswith("**"):
        story.append(Paragraph(inline(ln.strip("*")), S["sub"]))
story.append(HRFlowable(width="100%", thickness=0.8, color=ACCENT, spaceBefore=6, spaceAfter=6))

# ── body ────────────────────────────────────────────────────────────────────
lines = md.splitlines()
i = next(j for j, l in enumerate(lines) if l.startswith("## PART"))
tbl_data, tbl_head = [], None

def flush_table():
    global tbl_data, tbl_head
    if not tbl_data:
        return
    n_cols = len(tbl_head) if tbl_head else len(tbl_data[0])
    data = ([[Paragraph(inline(c), S["cellh"]) for c in tbl_head]] if tbl_head else []) + \
           [[Paragraph(inline(c), S["cell"]) for c in row] for row in tbl_data]
    widths = [52*mm, 38*mm, 32*mm, 26*mm, 32*mm][:n_cols] if n_cols == 5 else None
    t = Table(data, colWidths=widths, repeatRows=1 if tbl_head else 0)
    t.setStyle(TableStyle([
        ("GRID", (0, 0), (-1, -1), 0.4, LINE),
        ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#eef4ee")) if tbl_head else ("BACKGROUND", (0, 0), (-1, 0), colors.white),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("TOPPADDING", (0, 0), (-1, -1), 3),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 3),
        ("LEFTPADDING", (0, 0), (-1, -1), 4),
        ("RIGHTPADDING", (0, 0), (-1, -1), 4),
    ]))
    story.append(t)
    story.append(Spacer(1, 4))
    tbl_data, tbl_head = [], None

while i < len(lines):
    ln = lines[i].rstrip()
    if ln.startswith("## PART"):
        flush_table()
        story.append(Paragraph(inline(ln[3:]), S["h2"]))
    elif ln.startswith("### "):
        flush_table()
        story.append(Paragraph(inline(ln[4:]), S["h3"]))
    elif ln.startswith("|"):
        cells = [c.strip() for c in ln.strip("|").split("|")]
        if all(re.fullmatch(r":?-{2,}:?", c) for c in cells):
            pass
        elif tbl_head is None and not tbl_data:
            tbl_head = cells
        else:
            tbl_data.append(cells)
    elif ln.startswith("- **") or ln.startswith("- "):
        flush_table()
        story.append(Paragraph("&#8226; " + inline(ln[2:]), S["body"]))
    elif ln.startswith("**") and ln.endswith("**"):
        flush_table()
        story.append(Paragraph(inline(ln), S["body"]))
    elif ln.startswith("`"):
        flush_table()
        story.append(Paragraph(inline(ln.strip("`")), ParagraphStyle(
            "mono", parent=S["body"], fontName="Courier", fontSize=7, textColor=MUTE)))
    elif ln.strip():
        flush_table()
        story.append(Paragraph(inline(ln), S["body"]))
    i += 1
flush_table()

def footer(canv, doc):
    canv.saveState()
    canv.setFont("Helvetica", 6.5)
    canv.setFillColor(MUTE)
    canv.drawString(14 * mm, 8 * mm,
                    "VVU-AGMT-2026-V1 · Venture Vision Ubuntu (Pty) Ltd · CIPC 2026/259053/07 · WhatsApp Desk +27 62 350 6594 · Gqeberha, Eastern Cape")
    canv.drawRightString(A4[0] - 14 * mm, 8 * mm, f"Page {doc.page}")
    canv.restoreState()

doc = SimpleDocTemplate(OUT, pagesize=A4,
                        leftMargin=14 * mm, rightMargin=14 * mm,
                        topMargin=12 * mm, bottomMargin=14 * mm,
                        title="VVU Rate Card & Fleet Lease — VVU-AGMT-2026-V1",
                        author="Venture Vision Ubuntu (Pty) Ltd")
doc.build(story, onFirstPage=footer, onLaterPages=footer)
print("PDF written:", OUT)
