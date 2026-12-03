#!/usr/bin/env python3
"""VVU Whitepaper - body PDF (ReportLab). Cover is rendered separately via html2poster.js."""
import os
import sys
import hashlib

SKILL_SCRIPTS = '/home/z/my-project/skills/pdf/scripts'
if SKILL_SCRIPTS not in sys.path:
    sys.path.insert(0, SKILL_SCRIPTS)

from reportlab.lib.pagesizes import A4
from reportlab.lib.units import inch
from reportlab.lib.enums import TA_LEFT, TA_CENTER, TA_JUSTIFY
from reportlab.lib.styles import ParagraphStyle
from reportlab.platypus import (SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle,
                                PageBreak, KeepTogether, CondPageBreak, Image, HRFlowable)
from reportlab.platypus.tableofcontents import TableOfContents
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfbase.pdfmetrics import registerFontFamily
from PIL import Image as PILImage

# ------------------------------------------------------------------ fonts
FONT_DIR = '/usr/share/fonts'
pdfmetrics.registerFont(TTFont('FreeSerif', f'{FONT_DIR}/truetype/freefont/FreeSerif.ttf'))
pdfmetrics.registerFont(TTFont('FreeSerif-Bold', f'{FONT_DIR}/truetype/freefont/FreeSerifBold.ttf'))
pdfmetrics.registerFont(TTFont('FreeSerif-Italic', f'{FONT_DIR}/truetype/freefont/FreeSerifItalic.ttf'))
pdfmetrics.registerFont(TTFont('FreeSerif-BoldItalic', f'{FONT_DIR}/truetype/freefont/FreeSerifBoldItalic.ttf'))
pdfmetrics.registerFont(TTFont('NotoSerifSC', f'{FONT_DIR}/truetype/noto-serif-sc/NotoSerifSC-Regular.ttf'))
pdfmetrics.registerFont(TTFont('NotoSerifSC-Bold', f'{FONT_DIR}/truetype/noto-serif-sc/NotoSerifSC-Bold.ttf'))
pdfmetrics.registerFont(TTFont('DejaVuSans', f'{FONT_DIR}/truetype/dejavu/DejaVuSansMono.ttf'))
registerFontFamily('FreeSerif', normal='FreeSerif', bold='FreeSerif-Bold',
                   italic='FreeSerif-Italic', boldItalic='FreeSerif-BoldItalic')
registerFontFamily('NotoSerifSC', normal='NotoSerifSC', bold='NotoSerifSC-Bold')
registerFontFamily('DejaVuSans', normal='DejaVuSans', bold='DejaVuSans')

from pdf import install_font_fallback  # noqa: E402
install_font_fallback()

# ------------------------------------------------------------------ palette (palette.cascade, seed 3, mode minimal)
from reportlab.lib import colors
PAGE_BG       = colors.HexColor('#f1f0ef')
SECTION_BG    = colors.HexColor('#f1f0f0')
CARD_BG       = colors.HexColor('#e9e8e6')
TABLE_STRIPE  = colors.HexColor('#f1f0ed')
HEADER_FILL   = colors.HexColor('#675c3c')
COVER_BLOCK   = colors.HexColor('#625a41')
BORDER        = colors.HexColor('#d6d1c3')
ICON          = colors.HexColor('#9f8a4b')
ACCENT        = colors.HexColor('#8c7325')
ACCENT_2      = colors.HexColor('#43a7c8')
TEXT_PRIMARY  = colors.HexColor('#1c1b19')
TEXT_MUTED    = colors.HexColor('#87847d')
SEM_SUCCESS   = colors.HexColor('#3f7451')
SEM_WARNING   = colors.HexColor('#a38241')
SEM_ERROR     = colors.HexColor('#af5249')

TABLE_HEADER_COLOR = HEADER_FILL
TABLE_HEADER_TEXT  = colors.white
TABLE_ROW_EVEN     = colors.white
TABLE_ROW_ODD      = TABLE_STRIPE

# ------------------------------------------------------------------ document geometry
MARGIN = 1.0 * inch
PAGE_W, PAGE_H = A4
AVAIL_W = PAGE_W - 2 * MARGIN          # ~451 pt
AVAIL_H = PAGE_H - 2 * MARGIN
MAX_KEEP_HEIGHT = PAGE_H * 0.4
H1_ORPHAN_THRESHOLD = AVAIL_H * 0.15

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'whitepaper_body.pdf')
DOC_TITLE = 'VVU Whitepaper - The Witness Architecture'

# ------------------------------------------------------------------ styles
st_h1 = ParagraphStyle('H1', fontName='FreeSerif', fontSize=19, leading=24,
                       textColor=TEXT_PRIMARY, spaceBefore=22, spaceAfter=8)
st_h2 = ParagraphStyle('H2', fontName='FreeSerif', fontSize=14, leading=18,
                       textColor=HEADER_FILL, spaceBefore=16, spaceAfter=6)
st_body = ParagraphStyle('Body', fontName='FreeSerif', fontSize=10.5, leading=16.5,
                         textColor=TEXT_PRIMARY, alignment=TA_JUSTIFY, spaceAfter=9)
st_bullet = ParagraphStyle('Bullet', parent=st_body, alignment=TA_LEFT, leftIndent=16,
                           bulletIndent=4, spaceAfter=5)
st_quote = ParagraphStyle('Quote', fontName='FreeSerif-Italic', fontSize=10.5, leading=16.5,
                          textColor=TEXT_PRIMARY, leftIndent=24, spaceBefore=6, spaceAfter=10)
st_caption = ParagraphStyle('Caption', fontName='FreeSerif', fontSize=8.5, leading=12,
                            textColor=TEXT_MUTED, alignment=TA_CENTER, spaceBefore=3, spaceAfter=6)
st_th = ParagraphStyle('TH', fontName='FreeSerif', fontSize=9.5, leading=12.5,
                       textColor=colors.white, alignment=TA_CENTER)
st_td = ParagraphStyle('TD', fontName='FreeSerif', fontSize=9.5, leading=12.5,
                       textColor=TEXT_PRIMARY, alignment=TA_LEFT)
st_td_c = ParagraphStyle('TDC', parent=st_td, alignment=TA_CENTER)
st_td_mono = ParagraphStyle('TDM', fontName='DejaVuSans', fontSize=7, leading=9.5,
                            textColor=TEXT_PRIMARY, alignment=TA_LEFT)
st_stat = ParagraphStyle('Stat', fontName='FreeSerif', fontSize=19, leading=23,
                         textColor=ACCENT, alignment=TA_CENTER)
st_stat_label = ParagraphStyle('StatLabel', fontName='FreeSerif', fontSize=8.5, leading=11.5,
                               textColor=TEXT_MUTED, alignment=TA_CENTER)
st_toc_title = ParagraphStyle('TOCTitle', fontName='FreeSerif', fontSize=19, leading=24,
                              textColor=TEXT_PRIMARY, spaceAfter=14)
toc_l0 = ParagraphStyle('TOC0', fontName='FreeSerif', fontSize=11, leading=17, leftIndent=6,
                        textColor=TEXT_PRIMARY)
toc_l1 = ParagraphStyle('TOC1', fontName='FreeSerif', fontSize=10, leading=15, leftIndent=26,
                        textColor=TEXT_MUTED)

# ------------------------------------------------------------------ doc template with TOC support
class TocDocTemplate(SimpleDocTemplate):
    def afterFlowable(self, flowable):
        if hasattr(flowable, 'bookmark_name'):
            level = getattr(flowable, 'bookmark_level', 0)
            text = getattr(flowable, 'bookmark_text', '')
            key = getattr(flowable, 'bookmark_key', '')
            self.notify('TOCEntry', (level, text, self.page, key))

def add_heading(text, style, level=0):
    key = 'h_%s' % hashlib.md5(text.encode()).hexdigest()[:8]
    p = Paragraph('<a name="%s"/><b>%s</b>' % (key, text), style)
    p.bookmark_name = key
    p.bookmark_level = level
    p.bookmark_text = text
    p.bookmark_key = key
    return p

def safe_keep_together(elements):
    total_h = 0
    for el in elements:
        w, h = el.wrap(AVAIL_W, PAGE_H)
        total_h += h
    if total_h <= MAX_KEEP_HEIGHT:
        return [KeepTogether(elements)]
    elif len(elements) >= 2:
        return [KeepTogether(elements[:2])] + list(elements[2:])
    return list(elements)

def fit_image(path, max_w, max_h):
    pil = PILImage.open(path)
    ow, oh = pil.size
    ratio = min(max_w / ow, max_h / oh, 1.0)
    return Image(path, width=ow * ratio, height=oh * ratio)

def figure(path, caption_text):
    img = fit_image(path, AVAIL_W * 0.90, PAGE_H * 0.30)
    cap = Paragraph(caption_text, st_caption)
    out = [Spacer(1, 14)]
    out += safe_keep_together([img, cap])
    out.append(Spacer(1, 12))
    return out

def make_table(header, rows, ratios, styles_map=None, repeat=True):
    """header: list[str]; rows: list[list[(text, style)]]; ratios sum to 1.0"""
    col_w = [r * AVAIL_W for r in ratios]
    assert sum(col_w) <= AVAIL_W + 0.5
    data = [[Paragraph('<b>%s</b>' % h, st_th) for h in header]]
    for r_i, row in enumerate(rows):
        cells = []
        for (text, sty) in row:
            cells.append(Paragraph(text, sty))
        data.append(cells)
    t = Table(data, colWidths=col_w, hAlign='CENTER', repeatRows=1 if repeat else 0)
    cmds = [
        ('BACKGROUND', (0, 0), (-1, 0), TABLE_HEADER_COLOR),
        ('TEXTCOLOR', (0, 0), (-1, 0), TABLE_HEADER_TEXT),
        ('VALIGN', (0, 0), (-1, -1), 'MIDDLE'),
        ('GRID', (0, 0), (-1, -1), 0.5, BORDER),
        ('LEFTPADDING', (0, 0), (-1, -1), 7),
        ('RIGHTPADDING', (0, 0), (-1, -1), 7),
        ('TOPPADDING', (0, 0), (-1, -1), 5),
        ('BOTTOMPADDING', (0, 0), (-1, -1), 5),
    ]
    for i in range(1, len(data)):
        cmds.append(('BACKGROUND', (0, i), (-1, i), TABLE_ROW_ODD if i % 2 == 1 else TABLE_ROW_EVEN))
    t.setStyle(TableStyle(cmds))
    return t

def stat_row(stats):
    """stats: list of (big, label)"""
    cells = []
    for big, label in stats:
        inner = Table([[Paragraph('<b>%s</b>' % big, st_stat)],
                       [Paragraph(label, st_stat_label)]],
                      colWidths=[(AVAIL_W - 24) / len(stats)])
        inner.setStyle(TableStyle([
            ('BACKGROUND', (0, 0), (-1, -1), CARD_BG),
            ('BOX', (0, 0), (-1, -1), 0.8, ACCENT),
            ('TOPPADDING', (0, 0), (-1, 0), 9),
            ('BOTTOMPADDING', (0, -1), (-1, -1), 9),
            ('TOPPADDING', (0, -1), (-1, -1), 2),
            ('BOTTOMPADDING', (0, 0), (-1, 0), 2),
            ('VALIGN', (0, 0), (-1, -1), 'MIDDLE'),
        ]))
        cells.append(inner)
    outer = Table([cells], colWidths=[AVAIL_W / len(stats)] * len(stats), hAlign='CENTER')
    outer.setStyle(TableStyle([
        ('LEFTPADDING', (0, 0), (-1, -1), 4),
        ('RIGHTPADDING', (0, 0), (-1, -1), 4),
        ('TOPPADDING', (0, 0), (-1, -1), 0),
        ('BOTTOMPADDING', (0, 0), (-1, -1), 0),
        ('VALIGN', (0, 0), (-1, -1), 'MIDDLE'),
    ]))
    return [Spacer(1, 8), outer, Spacer(1, 12)]

# ------------------------------------------------------------------ header / footer
def on_page(canvas, doc):
    canvas.saveState()
    canvas.setFont('FreeSerif', 7.5)
    canvas.setFillColor(TEXT_MUTED)
    canvas.drawString(MARGIN, PAGE_H - 0.62 * inch, 'VVU WHITEPAPER  -  THE WITNESS ARCHITECTURE')
    canvas.drawRightString(PAGE_W - MARGIN, PAGE_H - 0.62 * inch, 'TIER 1  -  NON-ENABLING')
    canvas.setStrokeColor(ACCENT)
    canvas.setLineWidth(1.2)
    canvas.line(MARGIN, PAGE_H - 0.70 * inch, PAGE_W - MARGIN, PAGE_H - 0.70 * inch)
    canvas.setStrokeColor(BORDER)
    canvas.setLineWidth(0.5)
    canvas.line(MARGIN, 0.72 * inch, PAGE_W - MARGIN, 0.72 * inch)
    canvas.setFont('FreeSerif', 7.5)
    canvas.drawString(MARGIN, 0.58 * inch, 'Venture Vision Ubuntu  -  Confidential under NDA VVU-NDA-AUT-001')
    canvas.drawRightString(PAGE_W - MARGIN, 0.58 * inch, 'Page %d' % doc.page)
    canvas.restoreState()

# ------------------------------------------------------------------ story
story = []

# ---- TOC page
story.append(Paragraph('<b>Contents</b>', st_toc_title))
story.append(HRFlowable(width='100%', color=ACCENT, thickness=1.2, spaceAfter=10))
toc = TableOfContents()
toc.levelStyles = [toc_l0, toc_l1]
story.append(toc)
story.append(PageBreak())

# ================================================================== 1
story.append(CondPageBreak(H1_ORPHAN_THRESHOLD))
story += safe_keep_together([
    add_heading('1. The Offer in One Page', st_h1, 0),
    Paragraph('Venture Vision Ubuntu (VVU) builds infrastructure monitoring that proves things '
              'rather than promises them. The product is small on purpose: one Field Node and one '
              'Host Dongle per bundle, a spatial twin console that shows the estate as it actually '
              'is, and a WhatsApp agent that answers customers in their own language. The nodes are '
              'passive and read-only. They prove telemetry. They never control a machine, a valve, '
              'or a pump, and that boundary is architectural, not a policy that can be relaxed '
              'later.', st_body)])
story.append(Paragraph('What makes the system different is the receipt. In ordinary monitoring, a '
              'dashboard is a claim: it can be edited, it can go stale, and it can silently show a '
              'plausible number where a sensor went quiet hours ago. In this system every '
              'measurement, and every absence of a measurement, is written as a signed, '
              'hash-chained WORM receipt - write once, read many. If a sensor is missing, the '
              'viewport stays empty and states why. The claim is modest: the system refuses to '
              'invent certainty, and it can prove that it refused.', st_body))
story += stat_row([
    ('0 / 30', 'held-out false alarms, Epoch 1 (SIM)'),
    ('107 / 107', 'hash-chain links verified, 0 breaks'),
    ('16 / 16', 'independent verification checks passed'),
])
story.append(Paragraph('The evidence in this paper is labelled honestly. Epoch 1, the first closed '
              'evidence epoch for the Kariega water corridor, is simulation (SIM) - not hardware. '
              'Hardware arrives in December 2026, and the first hardware evidence epoch cannot '
              'open until it does. Until then, every number here carries its provenance label, and '
              'nothing in this document outruns its witness. That discipline, not any model, is '
              'the product.', st_body))

# ================================================================== 2
story.append(CondPageBreak(H1_ORPHAN_THRESHOLD))
story += safe_keep_together([
    add_heading('2. Three Questions, Three Laws', st_h1, 0),
    Paragraph('The system is designed to answer three questions, in order, and to refuse to answer '
              'any of them if the previous one is unresolved. The ordering is not stylistic. It is '
              'the difference between an instrument and a rumour mill.', st_body)])
for q in [
    ('1.', 'Is the observation real? A sensor reading, a camera detection, a guard’s acknowledgement. '
           'Is the thing we are looking at a measurement of the world, or a measurement of a fault in our own apparatus?'),
    ('2.', 'Is the observation corroborated? A pressure drop alone is a rumour. A pressure drop with an acoustic '
           'transient and a flow imbalance at the same chainage is a hypothesis. A hypothesis with an independent '
           'human acknowledgement is a fact.'),
    ('3.', 'Is the evidence of the observation intact? Can an outsider - an insurer, a regulator, a court - re-run '
           'the verification and reach the same conclusion we did, without trusting us?'),
]:
    story.append(Paragraph(q[0] + ' ' + q[1], st_bullet, bulletText=None))
story.append(Paragraph('Three territories carry these questions - GodsEye for observation, SafeGrid for '
              'corroboration, ProofBridge for integrity - alongside the VVU Spatial Twin, and the Ubuntu Data '
              'Bus that binds them. Three laws govern what the whole fleet is allowed to say, and they are laws '
              'in the old sense: stated, restated in the operator UI, and enforced in code. A law that is not '
              'enforced in code is a mood.', st_body))
story.append(Paragraph('<b>Law One - No Invented Certainty.</b> A single-source anomaly is a CANDIDATE, not a '
              'leak, until an independent witness arrives. One acoustic spike in an empty corridor is a rumour; '
              'two witnesses within five hundred metres is a confession. The finite state machine will not skip '
              'a step, no matter how impatient the dashboard is.', st_body))
story.append(Paragraph('<b>Law Two - No Primitives.</b> The system never guesses, interpolates, or fabricates '
              'physical data. There is no fallback geometry, no plausible default reading, and no model output '
              'presented as a measurement. Missing means missing, and it is shown as missing.', st_body))
story.append(Paragraph('<b>Law Three - WORM Chain.</b> Every state change is written to an append-only, '
              'hash-chained ledger. Receipts cannot be edited after the fact; corrections require a new epoch, '
              'and the chain testifies to every attempt.', st_body))
t_states = make_table(
    ['State', 'Meaning', 'Transition trigger'],
    [
        [('NOMINAL', st_td_c), ('Corroborated baseline; all channels green', st_td), ('Default state; restored by operator', st_td)],
        [('CANDIDATE_ANOMALY', st_td_c), ('One witness has fired; awaiting independent corroboration', st_td), ('A single channel crosses its threshold', st_td)],
        [('CORROBORATING', st_td_c), ('Multiple witnesses converging; estimation in progress', st_td), ('A second witness fires; fusion converges', st_td)],
        [('VERIFIED_LEAK', st_td_c), ('Independently corroborated event, worth a dispatch', st_td), ('Two or more witnesses; r95 ≤ 500 m; q ≥ 1.0 L/s', st_td)],
        [('SENSOR_ABSENT', st_td_c), ('At least one primary channel is down; estimation halted', st_td), ('A primary channel goes silent', st_td)],
    ],
    [0.24, 0.42, 0.34])
story += [Spacer(1, 10)] + safe_keep_together([t_states,
    Paragraph('Table 1. The five states of the corridor finite state machine. The transition '
              'NOMINAL to VERIFIED_LEAK does not exist in the table; the path must earn each step. '
              '(Source: The Witness and the Corpus, study v1.2, Section 6.4.)', st_caption)]) + [Spacer(1, 8)]

# ================================================================== 3
story.append(CondPageBreak(H1_ORPHAN_THRESHOLD))
story += safe_keep_together([
    add_heading('3. The WORM Receipt Chain', st_h1, 0),
    Paragraph('A receipt is a single, signed line of truth. In the water corridor each receipt binds '
              'a sensor identity, a timestamp, the measured channels, a computed error, a verdict, a '
              'provenance label, and the hash of the receipt before it. The first receipt is anchored '
              'to a frozen Genesis definition. Change one byte anywhere in the history and every '
              'receipt after it changes its hash, and the chain breaks loudly. This is why the ledger '
              'is called WORM - write once, read many - and why an audit does not need to trust the '
              'operator to be trustworthy.', st_body)])
story.append(Paragraph('The chain is not a database feature; it is the spine of the business. Before any '
              'entitlement exists - a pilot membership, a hosting subscription, a sponsorship credit - the '
              'payment receipt is written to the chain. If there is no receipt, the entitlement shows '
              'ABSENT. It never shows a friendly "paid" that cannot be proven. The same discipline covers '
              'the machine evidence: verdicts, thresholds, and statistics are all folded from the chain, '
              'never from stored state that could drift.', st_body))
t_anchors = make_table(
    ['Anchor', 'Value (sha256)', 'What it proves'],
    [
        [('Genesis (Epoch 1)', st_td_c),
         ('ae7670deecb9b790ddd6bd1eda9234d3b031ac7bf57b6bba4e39edb2583abadf', st_td_mono),
         ('The frozen epoch definition; anchor of receipt 1', st_td)],
        [('Chain head (receipt 107/107)', st_td_c),
         ('55e249c30f30a4d2c0cb9802bc883c55355613526af3df4adbd78980d25a88b2', st_td_mono),
         ('The last append; any edit anywhere breaks the walk', st_td)],
        [('Epoch folder (5 artifacts)', st_td_c),
         ('c4f9c22ce329584c53fc2fe81991180ef3b6eac8b6a851dcbb44183ef406cca5', st_td_mono),
         ('Byte-concatenation of the locked pack, register excluded', st_td)],
    ],
    [0.22, 0.44, 0.34])
story += [Spacer(1, 10)] + safe_keep_together([t_anchors,
    Paragraph('Table 2. Public verification anchors for KARIEGA-EPOCH-01, closed 2026-11-29 '
              '(Africa/Johannesburg). Full reproduction recipes ship with the Tier 2 evidence pack under NDA.', st_caption)]) + [Spacer(1, 8)]
story.append(Paragraph('Epochs close, and closed means closed. When the register for an epoch is written, '
              'the pack is locked and hashed. Corrections - including honest ones, like the corridor length '
              'discrepancy noted in Section 7 - cannot be patched into a closed epoch; they require a new '
              'epoch with its own Genesis and its own chain. The history is never rewritten. It is '
              'superseded, openly, with the old epoch still verifiable.', st_body))

# ================================================================== 4
story.append(CondPageBreak(H1_ORPHAN_THRESHOLD))
story += safe_keep_together([
    add_heading('4. Fail-Closed by Design', st_h1, 0),
    Paragraph('Most monitoring systems fail open: when the sensor goes quiet, the last good value '
              'lingers on screen, or something plausible is interpolated in its place. This system '
              'fails closed. When a channel is down, the receipt is written with empty channels, an '
              'empty error, and the verdict SENSOR_ABSENT. Never zero. Zero is a measurement; absent '
              'is a fact, and the two are never confused.', st_body)])
story.append(Paragraph('Epoch 1 exercises this rule rather than merely claiming it. Among the 107 receipts is '
              'one deliberate DROP_PROBE: a bench receipt with every channel empty and the verdict '
              'SENSOR_ABSENT, proving the fail-closed path is walked in practice, not just drawn on a slide. '
              'The same discipline appears in the console as the 404 Test: if an asset or sensor is missing, '
              'the viewport stays empty and states why. Zero fallback geometry. Zero hallucination.', st_body))
story.append(Paragraph('The customer-facing agent obeys the same laws, because an agent that invents things '
              'would poison the evidence culture the hardware is built to enforce. The WhatsApp agent speaks '
              'English and isiXhosa, matching the customer’s language, and operates under hard rules '
              'that mirror the Three Laws: it never invents a price, never promises a job, never promises '
              'money, and never invents a sensor reading. When it does not know, it says so - '
              '"let me check with Divhani" - and takes a name and a location. It describes only what it can '
              'clearly see in an image, and if a photo is unclear it asks for a clearer one instead of guessing.', st_body))
story.append(Paragraph('This is one doctrine expressed at every layer: the sensor fails closed, the state machine '
              'refuses to skip steps, the ledger refuses edits, and the agent refuses to invent. A customer who '
              'is told honestly that the pilot costs R1,499 once and that the hardware becomes theirs after '
              '90 days is being trained in the same honesty that the chain will later enforce on their '
              'water loss receipts.', st_body))

# ================================================================== 5
story.append(CondPageBreak(H1_ORPHAN_THRESHOLD))
story += safe_keep_together([
    add_heading('5. Epoch 1: The Evidence So Far (SIM)', st_h1, 0),
    Paragraph('Epoch 1 is the first closed evidence epoch for the Kariega corridor, and everything in it '
              'is simulation - labelled SIM, by construction, in Genesis. It contains 107 hash-chained '
              'receipts from one sensor (pipe-01) and one data type: 100 STREAM receipts from the Sprint 1 '
              'simulator ingested in timestamp order (70 TRAIN, 30 HELDOUT, matched by timestamp to the '
              'held-out manifest and cross-checked digit for digit), 6 FAULT_PROBE receipts from the '
              'severity sweep, and 1 DROP_PROBE. The anomaly detector is a deterministic variational '
              'autoencoder: it decodes the mean latent, so the same input always yields the same error, '
              'and its alarm threshold was frozen in Genesis before a single receipt was scored.', st_body)])
story += stat_row([
    ('6.281781...', 'threshold = q95 x 3.0 of the 70-row train split, frozen in Genesis'),
    ('102 / 4 / 1', 'verdicts: PARKED / SUSPECT / SENSOR_ABSENT. No FAIL - FAIL is human-only'),
    ('0.5235', 'stream median error (mean 0.8438, q95 2.2923, q99 3.1164, max 4.4216)'),
])
story.append(Paragraph('The honest headline is the zero. The Sprint 1 acceptance target was zero false alarms '
              'on the 30 held-out receipts, and Epoch 1 reports 0 of 30 - measured, not retuned. The threshold '
              'was not moved to make anything disappear. The full stream also produced zero SUSPECT verdicts '
              'across all 100 telemetry receipts; all four SUSPECT verdicts belong to the synthetic severity '
              'probes, which is exactly what a probe is for. An independent verification script re-derived '
              'everything from the pack and passed all 16 checks, including determinism (scoring run twice, '
              'identical digit for digit) and the full hash-chain walk with zero breaks.', st_body))
t_sweep = make_table(
    ['Probe pressure (bar)', 'Reconstruction error', 'Verdict'],
    [
        [('4.200 (baseline)', st_td_c), ('0.040985', st_td_c), ('PARKED', st_td_c)],
        [('3.800', st_td_c), ('3.463106', st_td_c), ('PARKED', st_td_c)],
        [('3.400', st_td_c), ('12.955829', st_td_c), ('SUSPECT', st_td_c)],
        [('2.700', st_td_c), ('44.199856', st_td_c), ('SUSPECT', st_td_c)],
        [('2.100', st_td_c), ('85.802238', st_td_c), ('SUSPECT', st_td_c)],
        [('0.500 (88% pressure loss)', st_td_c), ('263.629913', st_td_c), ('SUSPECT', st_td_c)],
        [('Deliberate silence (DROP_PROBE)', st_td_c), ('(empty - never zero-filled)', st_td_c), ('SENSOR_ABSENT', st_td_c)],
    ],
    [0.38, 0.34, 0.28])
story += [Spacer(1, 10)] + safe_keep_together([t_sweep,
    Paragraph('Table 3. Severity sweep, Epoch 1 BENCH receipts (SIM-PROBE: synthetic injection, not '
              'telemetry). Monotonic separation across the frozen threshold 6.2818. Values re-folded from '
              'Genesis + ProofLog only.', st_caption)]) + [Spacer(1, 8)]
story += figure('Plate_07_Line_SeveritySweep_E1.png',
    'Figure 1. Severity sweep (Plate 7 of the 12-plate Epoch 1 Projection). Every value is re-derived from '
    'Genesis + ProofLog; no stored state is read. SIM - not hardware.')
t_corridor = make_table(
    ['Node', 'Location', 'Chainage (km)', 'Design pressure (bar)'],
    [
        [('N1', st_td_c), ('Bird Street headworks', st_td), ('0.00', st_td_c), ('4.80', st_td_c)],
        [('N2', st_td_c), ('Richmond Hill', st_td), ('2.45', st_td_c), ('-', st_td_c)],
        [('N3', st_td_c), ('Neave / Korsten', st_td), ('6.10', st_td_c), ('4.25', st_td_c)],
        [('N4', st_td_c), ('Struandale South', st_td), ('9.65', st_td_c), ('-', st_td_c)],
        [('N5', st_td_c), ('Struandale / Kariega', st_td), ('11.80', st_td_c), ('3.70', st_td_c)],
    ],
    [0.12, 0.38, 0.24, 0.26])
story += safe_keep_together([t_corridor,
    Paragraph('Table 4. The Kariega corridor as frozen in Genesis: DN300 uPVC, 11.8 km, N1 to N5. '
              'SIM - design values from study v1.2, not field-surveyed.', st_caption)]) + [Spacer(1, 8)]
story += figure('Plate_04_Bar_ThresholdLadder_E1.png',
    'Figure 2. Threshold ladder (Plate 4). The frozen threshold sits above the full stream distribution and '
    'below the severe probes, with nothing tuned after the fact. SIM - not hardware.')
story += figure('Plate_06_Sunburst_ReceiptTaxonomy_E1.png',
    'Figure 3. Receipt taxonomy (Plate 6): 107 receipts by type, split, and verdict. SIM / SIM-PROBE.')
story += figure('Plate_11_Scatter_ChainWalk_E1.png',
    'Figure 4. The chain walk (Plate 11): re-verification of all 107 links from the Genesis anchor, zero breaks. '
    'SIM - not hardware.')

# ================================================================== 6
story.append(CondPageBreak(H1_ORPHAN_THRESHOLD))
story += safe_keep_together([
    add_heading('6. The Four Gates and the Evidence Passport', st_h1, 0),
    Paragraph('Any incident - a water loss, a security event, an equipment anomaly - must pass four '
              'independent acceptance gates before the system calls it an incident. The independence is '
              'the design: a gate that can be satisfied by another gate’s success is not a gate, it '
              'is a rubber stamp with delusions. Only when all four gates agree does an Incident Evidence '
              'Passport emerge - a single sealed artefact an insurer, a regulator, or a court can re-verify '
              'without trusting VVU.', st_body)])
t_gates = make_table(
    ['Gate', 'What it checks', 'It fails if'],
    [
        [('1. Detection', st_td_c), ('A sensor (camera, field node, or guard) produces a detection meeting the configured threshold', st_td),
         ('The detection is below threshold, or the sensor is offline', st_td)],
        [('2. Ingestion', st_td_c), ('Device identity, timestamp, and event schema are validated; a pin is dropped on the map', st_td),
         ('Unrecognised device, timestamp outside the acceptable window, or schema mismatch', st_td)],
        [('3. Evidence', st_td_c), ('The payload and associated clip are hashed and the receipt written to the WORM ledger', st_td),
         ('The hash cannot be computed, the clip cannot be retrieved, or the ledger write fails', st_td)],
        [('4. Operations', st_td_c), ('A human operator acknowledges the alert, dispatches, and closes', st_td),
         ('The operator does not close the loop; a machine may never close it alone', st_td)],
    ],
    [0.16, 0.44, 0.40])
story += [Spacer(1, 10)] + safe_keep_together([t_gates,
    Paragraph('Table 5. The four acceptance gates. Gate 4 is a human on purpose: the final layer is not '
              'a model, it is a person who is permitted to say no. (Source: study v1.2, Section 8.1.)', st_caption)]) + [Spacer(1, 8)]
story.append(Paragraph('The edge obeys the same restraint as the agent. Field nodes read signals through passive '
              'taps and exports; they never write to, control, or interlock with a client’s PLCs, robots, '
              'BMS, or MES. The system proves what happened. It does not reach into the machine that made it '
              'happen. For a pilot customer this is the difference between a witness and a liability, and it is '
              'why the 90-day pilot can run inside a working plant without a change-control war.', st_body))

# ================================================================== 7
story.append(CondPageBreak(H1_ORPHAN_THRESHOLD))
story += safe_keep_together([
    add_heading('7. What Is Proven and What Is Not', st_h1, 0),
    Paragraph('Every number in this paper carries a provenance label, and this section is the label '
              'applied to the whole document. Nothing here mixes categories: an epoch has one data '
              'type by construction, simulation never masquerades as field data, and future work is '
              'stated as commitment, never as result.', st_body)])
t_prov = make_table(
    ['Family', 'Label', 'Plain meaning'],
    [
        [('100 stream receipts (channels, errors, verdicts)', st_td), ('SIM', st_td_c), ('Simulator output, not hardware telemetry', st_td)],
        [('6 fault probes + 1 drop probe', st_td), ('SIM-PROBE', st_td_c), ('Synthetic injection on the bench, not telemetry', st_td)],
        [('Threshold 6.281781435012817', st_td), ('SIM', st_td_c), ('Training-derived, frozen in Genesis, never retuned', st_td)],
        [('Stream statistics (median 0.5235 / mean 0.8438 / q95 2.2923)', st_td), ('SIM', st_td_c), ('Recomputed by the fold from the chain', st_td)],
        [('Held-out false alarms 0 of 30', st_td), ('SIM', st_td_c), ('Honest report against the Sprint 1 target', st_td)],
        [('Corridor N1-N5, 4.80-3.70 bar, DN300 uPVC, 11.8 km', st_td), ('SIM', st_td_c), ('Design values, not field-surveyed', st_td)],
        [('NMU research tandem (Prof. Poggi, Dr. Mtimka)', st_td), ('PROSPECTIVE', st_td_c), ('Not engaged; nothing claimed, nothing implied', st_td)],
        [('Future epochs, phases, pilots', st_td), ('PROSPECTIVE', st_td_c), ('Commitments, not results', st_td)],
    ],
    [0.44, 0.18, 0.38])
story += [Spacer(1, 10)] + safe_keep_together([t_prov,
    Paragraph('Table 6. Provenance register summary for every number family in this document.', st_caption)]) + [Spacer(1, 8)]
story.append(Paragraph('Three boundary statements, made plainly. First: the hardware is not here yet. Nodes arrive '
              'in December 2026, and the first hardware evidence epoch (Gate 0, activity A1) cannot open until real '
              'telemetry exists; the anomaly detector stays parked until A1 passes, and simulated data is excluded '
              'from hardware evidence by rule. Second: the corridor length discrepancy is on record. The early '
              'working draft said 10.8 km; study v1.2 places N5 at km 11.80. Genesis froze the v1.2 value and the '
              'register flags the difference for Epoch 2 rather than quietly editing history. Third: Broubart '
              'Security is the first customer-contributed validation scenario, with an illustrative hash-chained '
              'evidence chain prepared for it - but illustrative receipts have no place in a closed epoch, so '
              'they wait for their own epoch with their own Genesis.', st_body))
story.append(Paragraph('What VVU refuses is as much the product as what it delivers: no SIM is ever presented as '
              'REAL, no threshold is retuned to hide a false alarm, no engagement is claimed that has not been '
              'signed, and no verdict of FAIL is issued by a machine - FAIL belongs to a human with evidence, or '
              'to nobody.', st_quote))

# ================================================================== 8
story.append(CondPageBreak(H1_ORPHAN_THRESHOLD))
story += safe_keep_together([
    add_heading('8. Products, Pricing, and the 90-Day Shadow Pilot', st_h1, 0),
    Paragraph('Pricing is published once and never invented twice. These are the only numbers the '
              'agent, the site, and this paper are permitted to quote, and they are the same in '
              'English and in isiXhosa. Prices are shared when the customer asks about price, '
              'preorder, pilot, or buying - not pushed into every conversation.', st_body)])
t_pricing = make_table(
    ['Tier', 'Price', 'What it is'],
    [
        [('Bundle', st_td_c), ('R649 once-off', st_td_c), ('1 Field Node + 1 Host Dongle', st_td)],
        [('Starter', st_td_c), ('R99 / month', st_td_c), ('Entry monitoring tier', st_td)],
        [('Farm', st_td_c), ('R199 / month', st_td_c), ('Rural and agricultural monitoring', st_td)],
        [('DevOps / Software', st_td_c), ('R299 / month', st_td_c), ('SRE and software operations tier', st_td)],
        [('Factory / Isuzu', st_td_c), ('R499 / month', st_td_c), ('Industrial plant tier', st_td)],
        [('Annual', st_td_c), ('Pay 10 months, get 12', st_td_c), ('Annual commitment terms', st_td)],
        [('90-Day Shadow Pilot', st_td_c), ('R1,499 fixed', st_td_c), ('1 Bundle + 3 months hosting + install + WhatsApp agent setup', st_td)],
    ],
    [0.24, 0.26, 0.50])
story += [Spacer(1, 10)] + safe_keep_together([t_pricing,
    Paragraph('Table 7. Published pricing, effective 30 November 2026. There are no other numbers.', st_caption)]) + [Spacer(1, 8)]
story.append(Paragraph('The 90-Day Shadow Pilot is the pre-order product. It is fixed at R1,499 for 90 days and '
              'includes the two boards, the install, and three months of the WhatsApp agent. It is passive and '
              'read-only: the pilot proves telemetry, it does not control the customer’s machine, valve, or '
              'pump. After 90 days the hardware is theirs, and the subscription simply continues at the normal '
              'monthly price for their tier. Payment during the pilot is by bank transfer only, receipted under '
              'the WORM chain; other payment rails open after the pilot succeeds.', st_body))
story.append(Paragraph('Onboarding takes about ten minutes: walk in, scan, tap, walk out. The tiers follow the '
              'estate - Farm for rural water, Factory for industrial plant, DevOps for software operations - and '
              'the agent suggests the tier from what the customer actually wants to monitor, in the language they '
              'used first.', st_body))

# ================================================================== 9
story.append(CondPageBreak(H1_ORPHAN_THRESHOLD))
story += safe_keep_together([
    add_heading('9. Pre-Order Rules and Policies', st_h1, 0),
    Paragraph('Pre-orders run on the same chain the telemetry does, so the rules are short and '
              'mechanical. The customer’s WhatsApp number is the single identity for pilot '
              'membership, payments, and entitlements: one phone, one customer. Payment idempotency '
              'is keyed on the phone number, the payment reference, and the amount, so the same '
              'instruction can never create a duplicate entitlement. The bank reference format '
              'is VVU-S2-[Company]-[PhoneLast4] and is issued one-to-one after the customer joins.', st_body)])
story.append(Paragraph('The receipt comes before the entitlement, always. When a payment lands, the WORM receipt is '
              'written first; the entitlement is read from the chain, never from a spreadsheet. If there is no '
              'receipt, the entitlement shows ABSENT - it is never marked as paid on someone’s word. This '
              'is the 404 Test applied to money.', st_body))
t_pol = make_table(
    ['Policy', 'Terms'],
    [
        [('Returns', st_td_c), ('Unopened bundles, 14 days, full refund minus shipping', st_td)],
        [('Replacement', st_td_c), ('Dead-on-arrival or defect: replaced free within 12 months', st_td)],
        [('Repair', st_td_c), ('Outside warranty: fixed R199 servicing fee', st_td)],
        [('Sponsorship', st_td_c), ('Receipted under the WORM chain, governed by partner terms, strictly separate from product returns', st_td)],
    ],
    [0.22, 0.78])
story += [Spacer(1, 10)] + safe_keep_together([t_pol,
    Paragraph('Table 8. The four policies are strictly separate. A sponsorship payback can never masquerade '
              'as a product return, and none of them can be settled outside the chain.', st_caption)]) + [Spacer(1, 8)]
story.append(Paragraph('Document downloads are logged too: the clickwrap on the documents page records time and '
              'IP against the agreement not to copy, reverse-engineer, or file IP on Tier 2 content. Your click '
              'is the record, and the record is the receipt.', st_body))

# ================================================================== 10
story.append(CondPageBreak(H1_ORPHAN_THRESHOLD))
story += safe_keep_together([
    add_heading('10. Verification and Contact', st_h1, 0),
    Paragraph('This paper is Tier 1: descriptive and non-enabling. It contains no blueprints, no '
              'firmware, no schemas, and no deep specifications. Those live in Tier 2 under NDA '
              'VVU-NDA-AUT-001, behind the clickwrap on the documents page, until provisional IP '
              'filing. The evidence pack for Epoch 1 ships with an independent verification script '
              'that re-derives everything from the pack and exits nonzero on any failure; the public '
              'anchors in Table 2 let any holder of the pack re-walk the chain by hand. Verify, then '
              'trust - preferably in that order.', st_body)])
story.append(Paragraph('The next epoch needs hardware, and hardware needs a pilot customer. If you run water, a '
              'farm, a plant, or a software operation and want your telemetry to be provable, the 90-Day Shadow '
              'Pilot is the door. Join the preorder pilot group on WhatsApp, or message the business line '
              'directly on +27 62 350 6594. The agent answers in English or isiXhosa, confirms details with '
              'Divhani, and never invents a number - which, after this paper, you can check.', st_body))
story.append(Paragraph('The claim of this whitepaper is modest, and the consequences are not. The system does not '
              'lie about what it knows, does not invent certainty when the witnesses are missing, and does not '
              'let a machine - however educated - overrule an engineer, a regulator, or a court.', st_quote))
story.append(Spacer(1, 14))
story.append(HRFlowable(width='100%', color=ACCENT, thickness=1.2, spaceAfter=8))
story.append(Paragraph('VVU - Venture Vision Ubuntu. Mihle Iviwe Majokweni, Director and Chief. Kariega '
              'Command and Control, Eastern Cape, South Africa. WhatsApp Business: Vaguely Vanity. '
              'Updates: X @divhVVU - Instagram @mino_enchilotto - Discord divhanimajokwenictrl_21197 - '
              'LinkedIn: Divhani Majokweni.', st_caption))

# ------------------------------------------------------------------ build
doc = TocDocTemplate(OUT, pagesize=A4,
                     leftMargin=MARGIN, rightMargin=MARGIN,
                     topMargin=1.05 * inch, bottomMargin=0.95 * inch,
                     title=DOC_TITLE, author='Z.ai', creator='Z.ai',
                     subject='VVU pre-order pilot whitepaper - fail-closed telemetry and WORM receipts')
doc.multiBuild(story, onFirstPage=on_page, onLaterPages=on_page)
print('body written:', OUT)
