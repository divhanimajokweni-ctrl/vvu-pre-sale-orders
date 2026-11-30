"""Canonical JSON for the water-meter slice.

RFC 8785 (JCS) for our flat payload reduces to: sorted keys, compact
separators, UTF-8, ES6 number formatting. The firmware (ESP-IDF jansson,
JSON_COMPACT | JSON_SORT_KEYS) and this server must produce byte-identical
output for the signature to verify.

SHARED TEST VECTORS (firmware C test and this module must both produce these):
  {"device_id":"wm-0042","fw_hash":"a3f2","pulses_total":184203,
   "tank_mm":2341.7,"ts":"2026-11-23T14:32:07Z"}
  -> '{"device_id":"wm-0042","fw_hash":"a3f2","pulses_total":184203,"tank_mm":2341.7,"ts":"2026-11-23T14:32:07Z"}'

Number-formatting caveat (documented, not solved here): jansson emits floats
with %.17g; Python repr uses the shortest round-trip form. For the flat
water-meter payload (one decimal float) both agree. When the payload grows,
switch to a shared jcs implementation on both sides. The signature covers the
canonical bytes, so any drift fails CLOSED (SIG_INVALID), never open.
"""

import json

TEST_VECTORS = [
    (
        {"device_id": "wm-0042", "fw_hash": "a3f2", "pulses_total": 184203,
         "tank_mm": 2341.7, "ts": "2026-11-23T14:32:07Z"},
        '{"device_id":"wm-0042","fw_hash":"a3f2","pulses_total":184203,'
        '"tank_mm":2341.7,"ts":"2026-11-23T14:32:07Z"}',
    ),
    (
        {"a": 1, "b": 2},
        '{"a":1,"b":2}',
    ),
]


def canonical(obj: dict) -> str:
    """Canonical JSON: sorted keys, no whitespace, no trailing newline."""
    return json.dumps(obj, sort_keys=True, separators=(",", ":"), ensure_ascii=False)


def self_test() -> bool:
    for obj, expected in TEST_VECTORS:
        got = canonical(obj)
        if got != expected:
            raise AssertionError(f"canonical drift: {got!r} != {expected!r}")
    return True
