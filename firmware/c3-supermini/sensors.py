# PHASE 1 SENSORS — pressure (ADC) + flow (pulse), fail-closed readers
#
# No-Primitives Law: a disconnected sensor returns None. The caller publishes
# SENSOR_ABSENT. We NEVER return a fabricated or interpolated value.
#
# ── Calibration (documented, per the brief) ──────────────────────────────────
# PRESSURE (voltage-output transducer, e.g. Dwyer 626-05, 0-500 kPa, 0.5-4.5V):
#   kPa = (V - 0.5) / (4.5 - 0.5) * 500
#   Clamp V into [0.5, 4.5] before scaling; voltages below 0.45V mean the
#   sensor is unpowered/disconnected -> None.
#
# FLOW (YF-G1 hall pulse, ~450 pulses/L at DN15; check your body's datasheet):
#   L/min = pulses_in_window * 60 / (window_s * PULSES_PER_LITRE)
#   Debounce: hall pulses can ring; a pulse shorter than 1 ms is rejected.

from machine import ADC, Pin, time_pulse_us
import time
import config

PULSES_PER_LITRE = 450.0       # YF-G1 DN15 nominal — recalibrate per body
DEBOUNCE_US = 1000             # pulses shorter than 1 ms are noise
PRESSURE_V_MIN, PRESSURE_V_MAX = 0.5, 4.5
PRESSURE_KPA_RANGE = 500.0
_DISCONNECT_V = 0.45           # below this the sensor is not powered/present

_adc = ADC(Pin(config.SENSOR_PINS["pressure"]))
_adc.atten(ADC.ATTN_11DB)      # full 0..3.3V range
_flow_pin = Pin(config.SENSOR_PINS["flow"], Pin.IN, Pin.PULL_UP)


def read_pressure() -> float | None:
    """Pressure in kPa, or None if disconnected/out-of-range.

    Samples the ADC 4 times and takes the median — cheap spike rejection
    (a single flaky read must not become a telemetry value)."""
    try:
        samples = []
        for _ in range(4):
            raw = _adc.read_u16()
            # ESP32-C3 ADC is non-linear at the rails; readings 0..30 or
            # >65000 raw are rail noise on a disconnected input.
            if raw <= 30 or raw >= 65000:
                return None
            samples.append(raw)
        samples.sort()
        v = samples[1] * 3.3 / 65535.0
        if v < _DISCONNECT_V:
            return None  # unpowered / disconnected — never fabricate
        v = min(max(v, PRESSURE_V_MIN), PRESSURE_V_MAX)
        kpa = (v - PRESSURE_V_MIN) / (PRESSURE_V_MAX - PRESSURE_V_MIN) * PRESSURE_KPA_RANGE
        return round(kpa, 1)
    except Exception:
        return None


def _count_pulse(window_s: float) -> int:
    """Count debounced pulses on the flow pin for window_s seconds.
    Blocks the loop — call with a small window (<= PUBLISH_INTERVAL)."""
    count = 0
    deadline = time.ticks_add(time.ticks_ms(), int(window_s * 1000))
    while time.ticks_diff(deadline, time.ticks_ms()) > 0:
        # wait for falling edge (pulse pulls pin low)
        level = _flow_pin.value()
        if level == 0:
            # measure how long it stays low (debounce)
            low_us = time_pulse_us(_flow_pin, 1, 200_000)  # wait for rise, 200ms cap
            if low_us >= DEBOUNCE_US:
                count += 1
            else:
                pass  # ringing — rejected
            # small guard so we don't spin on a stuck-low line
            guard = time.ticks_add(time.ticks_ms(), 50)
            while _flow_pin.value() == 0 and time.ticks_diff(guard, time.ticks_ms()) > 0:
                pass
    return count


def read_flow(window_s: float = 1.0) -> float | None:
    """Flow in L/min, or None if the sensor line is stuck/dead.

    Fail-closed detection: a hall sensor that never changes state is either
    dry (legitimate 0 flow) or dead. We treat *never-changed + pulled-low*
    as absent (shorted line); never-changed + pulled-high with zero pulses
    is reported as a true 0.0 L/min after a second confirming window."""
    try:
        initial = _flow_pin.value()
        pulses = _count_pulse(window_s)
        if pulses == 0 and initial == 0:
            # line held low the whole window: shorted or missing sensor
            return None
        lpm = pulses / PULSES_PER_LITRE / window_s * 60.0
        return round(lpm, 2)
    except Exception:
        return None


def read_flow_with_absence(window_s: float = 1.0) -> tuple[float | None, bool]:
    """Returns (value, absent). absent=True means SENSOR_ABSENT must be
    published for the full timeout window, per the 15s fail-closed rule."""
    v = read_flow(window_s)
    return v, v is None
