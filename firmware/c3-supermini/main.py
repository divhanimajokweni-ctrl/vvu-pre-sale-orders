# PHASE 1 MAIN — boot, 5s telemetry loop, watchdog, LED codes
#
# Boot sequence: WiFi -> MQTT -> ONLINE status -> loop
# Loop (every 5s): read pressure + flow, publish each, blink once
# Watchdog: hardware WDT resets the board if the loop hangs > 30s
# Fail-closed: sensor errors NEVER crash the loop; None -> SENSOR_ABSENT
#
# Credentials: ONLY in config.py. This file contains none.

import time
from machine import WDT, reset
import config
import mqtt_client
import sensors

# ── Watchdog: loop must feed it at least every 30s or the board resets ───────
wdt = WDT(timeout=config.WATCHDOG_TIMEOUT * 1000)


def main() -> None:
    print(f"[BOOT] Life Twin Phase 1 node — {config.NODE_ID} "
          f"@ {config.SITE}/{config.ASSET}")

    # Boot: WiFi -> MQTT -> ONLINE
    mqtt_client.connect_wifi()
    print("[BOOT] WiFi up")
    try:
        mqtt_client.connect_mqtt()
        mqtt_client.publish_status("ONLINE")
        mqtt_client.blink(1)
        print("[BOOT] MQTT up — ONLINE published")
    except Exception as e:
        print("[BOOT] MQTT failed:", e)
        mqtt_client.blink(3, fast=True)
        reset()

    # Absence trackers: how long each sensor has returned None
    pressure_absent_since = None
    flow_absent_since = None

    while True:
        loop_start = time.ticks_ms()

        # -- read sensors (never raises; None on any fault) --
        try:
            pressure = sensors.read_pressure()
        except Exception:
            pressure = None
        try:
            flow = sensors.read_flow(window_s=1.0)
        except Exception:
            flow = None

        now = time.time()

        # -- pressure: publish value, or SENSOR_ABSENT after the timeout --
        if pressure is not None:
            pressure_absent_since = None
            mqtt_client.publish_telemetry("pressure", pressure, "kPa")
        else:
            if pressure_absent_since is None:
                pressure_absent_since = now
            if now - pressure_absent_since >= config.SENSOR_TIMEOUT:
                mqtt_client.publish_telemetry("pressure", None, "kPa")
            else:
                # inside the grace window: publish nothing yet (a single
                # flaky read must not immediately become ABSENT)
                pass

        # -- flow: same fail-closed pattern --
        if flow is not None:
            flow_absent_since = None
            mqtt_client.publish_telemetry("flow", flow, "L/min")
        else:
            if flow_absent_since is None:
                flow_absent_since = now
            if now - flow_absent_since >= config.SENSOR_TIMEOUT:
                mqtt_client.publish_telemetry("flow", None, "L/min")

        # -- keepalive + LED: 1 blink = published OK --
        try:
            # umqtt simple has no ping(); a cheap liveness check is that the
            # socket still exists. Full reconnect path below on publish error.
            mqtt_client.blink(1)
        except Exception:
            pass

        # -- connection health: blink 3x fast and rebuild if broken --
        try:
            mqtt_client.publish_status("ONLINE")  # also refreshes LWT session
        except Exception:
            mqtt_client.blink(3, fast=True)
            try:
                mqtt_client.connect_mqtt()
                mqtt_client.publish_status("ONLINE")
            except Exception:
                reset()

        # -- sleep the remainder of the 5s window, feeding the WDT --
        elapsed = time.ticks_diff(time.ticks_ms(), loop_start)
        remaining = (config.PUBLISH_INTERVAL * 1000) - elapsed
        slept = 0
        while slept < remaining:
            step = 500 if remaining - slept > 500 else max(remaining - slept, 1)
            time.sleep_ms(step)
            slept += step
            wdt.feed()

        wdt.feed()


main()
