#!/usr/bin/env python3
"""Merge cover (page 0) + body -> final VVU_Whitepaper.pdf"""
from pypdf import PdfReader, PdfWriter

A4_W, A4_H = 595.28, 841.89

def normalize_page_to_a4(page):
    box = page.mediabox
    w, h = float(box.width), float(box.height)
    if abs(w - A4_W) > 0.1 or abs(h - A4_H) > 0.1:
        page.scale_to(A4_W, A4_H)
    return page

writer = PdfWriter()
cover_page = PdfReader('cover.pdf').pages[0]
writer.add_page(normalize_page_to_a4(cover_page))
for page in PdfReader('whitepaper_body.pdf').pages:
    writer.add_page(normalize_page_to_a4(page))
writer.add_metadata({
    '/Title': 'VVU Whitepaper - The Witness Architecture',
    '/Author': 'Z.ai',
    '/Creator': 'Z.ai',
    '/Subject': 'VVU pre-order pilot whitepaper - fail-closed telemetry and WORM receipts',
})
with open('VVU_Whitepaper.pdf', 'wb') as f:
    writer.write(f)
print('merged: VVU_Whitepaper.pdf')
