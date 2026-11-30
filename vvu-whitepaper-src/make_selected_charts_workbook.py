#!/usr/bin/env python3
"""
Kariega Epoch 1 - Selected Charts Pack workbook (v2).
Data: the LOCKED 28 Nov 2026 run (canonical). Charts: the five QA-passed plates.
Sheets: Raw Data (prooflog) / Summary Stats (live formulas) / Severity Sweep / Charts.
"""
import csv
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from openpyxl.utils import get_column_letter
from openpyxl.drawing.image import Image as XLImage
from PIL import Image as PILImage

DATE = "2026-11-29"
PL = "/home/z/my-project/download/Kariega_Epoch_1_Locked/Epoch_1_ProofLog.csv"
OUT = f"/home/z/my-project/download/Kariega_Epoch1_SelectedCharts_{DATE}_v2.xlsx"

HDR_FILL = PatternFill("solid", fgColor="F2F2F2")
HDR_FONT = Font(bold=True)
CENTER = Alignment(horizontal="center", vertical="center", wrap_text=True)
THIN = Side(style="thin", color="BBBBBB")
BORDER = Border(left=THIN, right=THIN, top=THIN, bottom=THIN)

wb = Workbook()

# ============================================================ Sheet 1: Raw Data
ws = wb.active
ws.title = "Raw Data"
rows = list(csv.DictReader(open(PL)))
cols = list(rows[0].keys())
ws.append(cols)
for c in ws[1]:
    c.fill, c.font, c.alignment, c.border = HDR_FILL, HDR_FONT, CENTER, BORDER
for r in rows:
    vals = []
    for k in cols:
        v = r[k]
        if k == "seq":
            vals.append(int(v))
        elif k in ("pressure_bar", "temperature_c", "vibration_mm_s", "error"):
            vals.append(float(v) if v else None)
        else:
            vals.append(v)
    ws.append(vals)
for row in ws.iter_rows(min_row=2):
    for c in row:
        c.border = BORDER
        if c.column == 1:
            c.number_format = "0"
        elif c.column in (5, 6, 7):
            c.number_format = "0.000"
        elif c.column == 8:
            c.number_format = "#,##0.0000"
widths = {"seq": 6, "timestamp": 27, "sensor_id": 9, "receipt_type": 13,
          "pressure_bar": 11, "temperature_c": 12, "vibration_mm_s": 12,
          "error": 11, "verdict": 14, "source": 11, "split": 9,
          "prev_hash": 18, "hash": 18}
for i, k in enumerate(cols, 1):
    ws.column_dimensions[get_column_letter(i)].width = widths.get(k, 12)
ws.freeze_panes = "A2"
ws.auto_filter.ref = f"A1:{get_column_letter(len(cols))}{len(rows)+1}"
# hash cells: truncated view, full value kept in cell
for row in ws.iter_rows(min_row=2, min_col=12, max_col=13):
    for c in row:
        c.alignment = Alignment(horizontal="left")
        c.font = Font(size=8, color="777777")

# ============================================================ Sheet 2: Summary Stats
ws2 = wb.create_sheet("Summary Stats")
ws2["A1"] = "Kariega Epoch 1 - Summary Statistics (live formulas over Raw Data)"
ws2["A1"].font = Font(bold=True, size=13)
ws2["A2"] = ("Locked 28 Nov 2026 run (canonical). Chain head 55e249c3...5a88b2. "
             "Rebuild 6.1449 is a different weight lottery - not mixed (v1.3 run label).")
ws2["A2"].font = Font(italic=True, size=10, color="666666")

R = "'Raw Data'!"
def kv(ws_, row, label, formula, note="", fmt=None):
    ws_.cell(row=row, column=1, value=label).font = Font(bold=True)
    c = ws_.cell(row=row, column=2, value=formula)
    if fmt:
        c.number_format = fmt
    ws_.cell(row=row, column=3, value=note).font = Font(size=9, color="666666")

ws2["A4"] = "Receipt composition"
ws2["A4"].font = Font(bold=True, size=11, color="1F6E81")
r = 5
kv(ws2, r, "Total receipts", f"=COUNTA({R}A2:A108)", "locked ProofLog count", "#,##0"); r += 1
kv(ws2, r, "PARKED", f'=COUNTIF({R}I2:I108,"PARKED")', "stream + parked probes", "#,##0"); r += 1
kv(ws2, r, "SUSPECT", f'=COUNTIF({R}I2:I108,"SUSPECT")', "injected severity probes only", "#,##0"); r += 1
kv(ws2, r, "SENSOR_ABSENT", f'=COUNTIF({R}I2:I108,"SENSOR_ABSENT")', "drop probe - fail-closed", "#,##0"); r += 1
kv(ws2, r, "FAIL (forbidden)", f'=COUNTIF({R}I2:I108,"FAIL")', "must be 0 - machine may never emit FAIL", "#,##0"); r += 1
kv(ws2, r, "SIM provenance", f'=COUNTIF({R}J2:J108,"SIM")', "not hardware", "#,##0"); r += 1
kv(ws2, r, "SIM-PROBE provenance", f'=COUNTIF({R}J2:J108,"SIM-PROBE")', "synthetic fault injection, labelled", "#,##0"); r += 1
kv(ws2, r, "STREAM / FAULT_PROBE / DROP_PROBE",
   f'=COUNTIF({R}D2:D108,"STREAM")&" / "&COUNTIF({R}D2:D108,"FAULT_PROBE")&" / "&COUNTIF({R}D2:D108,"DROP_PROBE")',
   "receipt types"); r += 1
kv(ws2, r, "TRAIN / HELDOUT / BENCH",
   f'=COUNTIF({R}K2:K108,"TRAIN")&" / "&COUNTIF({R}K2:K108,"HELDOUT")&" / "&COUNTIF({R}K2:K108,"BENCH")',
   "splits"); r += 2

ws2.cell(row=r, column=1, value="Error field (all scoreable receipts)").font = Font(bold=True, size=11, color="1F6E81")
r += 1
kv(ws2, r, "Min error", f"=MIN({R}H2:H108)", "healthy floor", "#,##0.0000"); r += 1
kv(ws2, r, "Max error", f"=MAX({R}H2:H108)", "leak probe -88%", "#,##0.0000"); r += 1
kv(ws2, r, "Receipts above theta 6.2818", f'=COUNTIF({R}H2:H108,">6.2818")', "must equal SUSPECT count (4)", "#,##0"); r += 1
kv(ws2, r, "Held-out false alarms", f'=COUNTIFS({R}K2:K108,"HELDOUT",{R}H2:H108,">6.2818")', "0 of 30 - the quiet result", "#,##0"); r += 2

ws2.cell(row=r, column=1, value="Locked Sprint 1 statistics (canonical run - static, from Genesis)").font = Font(bold=True, size=11, color="1F6E81")
r += 1
for label, val, note, fmt in [
    ("Train median", 0.5044, "70-row train split", "#,##0.0000"),
    ("Train mean", 0.7899, "", "#,##0.0000"),
    ("Train q95", 2.0939, "threshold = 3 x q95", "#,##0.0000"),
    ("Train q99", 3.1681, "", "#,##0.0000"),
    ("Train max", 4.4216, "never reaches the bar", "#,##0.0000"),
    ("Threshold (locked)", 6.281781435012817, "Genesis witness.threshold", "#,##0.000000"),
    ("Held-out false alarms", 0, "0 of 30", "#,##0"),
    ("Tests passed", "13 of 13", "4 evidence + 3 flag + 3 validator + 3 API", None),
    ("Verification checks", "16 of 16", "verify_epoch_1.py on the locked pack", None),
]:
    ws2.cell(row=r, column=1, value=label).font = Font(bold=True)
    c = ws2.cell(row=r, column=2, value=val)
    if fmt:
        c.number_format = fmt
    ws2.cell(row=r, column=3, value=note).font = Font(size=9, color="666666")
    r += 1

ws2.column_dimensions["A"].width = 34
ws2.column_dimensions["B"].width = 26
ws2.column_dimensions["C"].width = 44

# ============================================================ Sheet 3: Severity Sweep
ws3 = wb.create_sheet("Severity Sweep")
ws3["A1"] = "Severity Sweep - locked 28 Nov 2026 run (study v1.3 Table 7.1; ProofLog seq 101-106)"
ws3["A1"].font = Font(bold=True, size=13)
hdr = ["Probe", "Pressure loss (%)", "Pressure (bar)", "Error (MSE)", "vs theta", "Flag"]
ws3.append([])
ws3.append(hdr)
for c in ws3[3]:
    c.fill, c.font, c.alignment, c.border = HDR_FILL, HDR_FONT, CENTER, BORDER
sweep = [("normal", 0, 4.2, 0.041, "NORMAL"), ("tiny -10%", 10, 3.8, 3.463, "NORMAL"),
         ("small -20%", 20, 3.4, 12.956, "SUSPECT"), ("moderate -35%", 35, 2.7, 44.200, "SUSPECT"),
         ("large -50%", 50, 2.1, 85.802, "SUSPECT"), ("leak -88%", 88, 0.5, 263.630, "SUSPECT")]
for name, loss, bar_, err, flag in sweep:
    ws3.append([name, loss, bar_, err, round(err / 6.281781435012817, 2), flag])
for row in ws3.iter_rows(min_row=4, max_row=9):
    for c in row:
        c.border = BORDER
    row[1].number_format = "0"
    row[2].number_format = "0.0"
    row[3].number_format = "#,##0.000"
    row[4].number_format = "0.00"
ws3.append([])
ws3.append(["Drop probe (seq 107): no reading - verdict SENSOR_ABSENT, fail-closed. No error computed; nothing invented."])
ws3[ws3.max_row][0].font = Font(italic=True, size=10, color="666666")
ws3.append(["Crossing zone: between -10% (0.55 theta) and -20% (2.06 theta). The bar sits where discretion sits."])
ws3[ws3.max_row][0].font = Font(italic=True, size=10, color="666666")
for i, w in enumerate([16, 16, 13, 12, 10, 11], 1):
    ws3.column_dimensions[get_column_letter(i)].width = w

# ============================================================ Sheet 4: Charts
ws4 = wb.create_sheet("Charts")
ws4["A1"] = "Selected Charts - scatter, pie, line, bar, sunburst (all QA-passed, locked run)"
ws4["A1"].font = Font(bold=True, size=13)
ws4["A2"] = ("All figures from the locked 28 Nov 2026 run (canonical). "
             "SIM / SIM-PROBE - not hardware. Do not mix runs.")
ws4["A2"].font = Font(italic=True, size=10, color="666666")

charts = [
    ("Scatter - The Chain Walk (107 receipts, error field, alarm bar)", "Scatter_ChainWalk_E1Locked"),
    ("Pie - The Quiet Pie (verdict composition)", "Pie_VerdictComposition_E1Locked"),
    ("Line - The Sweep That Talks (severity sweep vs threshold)", "Line_SeveritySweep_E1Locked"),
    ("Bar - The Ladder and the Bar (train statistics vs alarm bar)", "Bar_ThresholdLadder_E1Locked"),
    ("Sunburst - Receipt Taxonomy (provenance, type, verdict)", "Sunburst_ReceiptTaxonomy_E1Locked"),
]
row = 4
for title, stem in charts:
    ws4.cell(row=row, column=1, value=title).font = Font(bold=True, size=11)
    path = f"/home/z/my-project/download/{stem}_{DATE}.png"
    with PILImage.open(path) as im:
        w0, h0 = im.size
    img = XLImage(path)
    img.width = 900
    img.height = int(900 * h0 / w0)  # aspect ratio locked
    ws4.add_image(img, f"A{row+1}")
    row += 2 + int(900 * h0 / w0 / 19) + 3

# print setup on all sheets
for s in wb.worksheets:
    s.page_setup.orientation = "landscape"
    s.page_setup.fitToWidth = 1
    s.page_setup.fitToHeight = 0
    s.sheet_properties.pageSetUpPr.fitToPage = True
    if s.title != "Charts":
        s.print_title_rows = "1:1"

wb.save(OUT)
print("saved:", OUT)
