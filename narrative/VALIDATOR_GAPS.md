# VALIDATOR GAPS - FOUND BY test_validator_mutations.py 2026-11-26

Result: **4 PROBLEM(S) - validator was weakened or broken** (exit 1).

Important: these are NOT regressions from the PATCH_NEEDED.md fix. The patched
validator passes every completeness guard. The mutation test exposed gaps that
were in the ORIGINAL verbatim validator all along: it checks that everything
required is present, but not that nothing extra is smuggled in.

## The 4 FAIL ACCEPTED cases (all the same root cause: no excess check)

1. `invented reading on absent node` — absent story + "Pressure was 400."
   passes. Validator never checks that NO pressure number appears when
   pressure_kpa is None.
2. `invented value on half-absent` — "Flow 20. Pressure 410." passes. Real
   flow value is present (completeness ok), invented 20/410 are never checked.
3. `fake photo claim on nominal` — "MANUAL_PHONE_PHOTO." appended to a
   photo=NONE story passes. Wrong photo token not rejected.
4. `None used to smuggle a number` — "Pressure None 400." passes. Same as 1.

The invented-words blacklist ("valve","pump station",...) only covers five
nouns; any invented NUMBER or wrong ENUM passes.

## Proposed strengthening (awaits approval - not applied)

In `validate()`, after the existing checks:

```python
# excess check: no invented numbers, no wrong enums
import re as _re
allowed_nums = {str(v) for k in ("pressure_kpa","flow_lpm","score") for v in [d.get(k)] if v is not None}
if d.get("pressure_kpa") is None and _re.search(r"\b\d{2,4}\s*(kpa|kPa)\b", story): errs.append("invented pressure")
if d.get("flow_lpm") is None and _re.search(r"\b\d{1,4}\s*(l/min|L/min)\b", story): errs.append("invented flow")
for num in set(_re.findall(r"\b\d+\.\d+\b", story)) - {str(d.get("score")) if d.get("score") is not None else ""} - allowed_nums:
    errs.append(f"invented number {num}")
if d.get("photo") == "NONE" and "MANUAL_PHONE_PHOTO" in story: errs.append("fake photo claim")
if d.get("state") != "LEAK" and _re.search(r"\bLEAK\b", story): errs.append("wrong state claim")
```

Design note: whitelisting exact numbers (allowed_nums) rather than banning
units is the stronger fail-closed form - any decimal number not in the input
is rejected. Integers inside words like "node-01" must be excluded from the
integer sweep; the draft above only sweeps decimals + unit-annotated integers,
which covers all four test cases without false positives on reference rows
(needs verification against all 50 rows + 8 eval inputs before commit).

## Status

- Test committed as `77eae0b` (test, not fix - per instruction)
- Validator NOT touched
- Training already ran under the old rules (`d86013a`); 7/8 eval outputs
  were rejected anyway, so nothing unvalidated shipped
- This test is now part of the spec: any future validator patch must pass it.
  The current validator FAILS it, so the next validator commit must include
  the excess check above (or an approved equivalent) to reach ALL GUARDS INTACT.
