# PHASE 1 MQTT CLIENT — Wi-Fi + MQTT with auto-reconnect, Last Will, LED codes
#
# LED codes (SuperMini V2 onboard LED, active-low on GPIO8):
#   1 blink          = telemetry published OK
#   3 fast blinks    = Wi-Fi or MQTT error (recovering)
#
# Last Will: broker publishes {"status":"OFFLINE"} to the status topic if the
# node dies without a clean disconnect — the Twin sees honest absence.

import network
import time
from machine import Pin
from umqtt.simple import MQTTClient
import config

_led = Pin(8, Pin.OUT)
_led.value(1)  # off (active low)

_client: MQTTClient | None = None


def blink(times: int, fast: bool = False) -> None:
    for _ in range(times):
        _led.value(0)
        time.sleep_ms(80 if fast else 150)
        _led.value(1)
        time.sleep_ms(80 if fast else 150)


def _topic(suffix: str) -> str:
    return f"kariega/{config.SITE}/{config.ASSET}/{config.NODE_ID}/{suffix}"


# ── Wi-Fi ────────────────────────────────────────────────────────────────────

def connect_wifi() -> bool:
    """Auto-reconnect with WIFI_RETRIES attempts, then machine.reset().
    Returns True when an IP is held."""
    wlan = network.WLAN(network.STA_IF)
    if wlan.isconnected():
        return True
    wlan.active(True)
    if not wlan.isconnected():
        wlan.connect(config.WIFI_SSID, config.WIFI_PASS)
    for attempt in range(config.WIFI_RETRIES):
        for _ in range(20):  # 20 x 250ms = 5s per attempt
            if wlan.isconnected():
                return True
            time.sleep_ms(250)
        print(f"[WIFI] retry {attempt + 1}/{config.WIFI_RETRIES}")
        blink(3, fast=True)
        try:
            wlan.disconnect()
            wlan.connect(config.WIFI_SSID, config.WIFI_PASS)
        except Exception:
            pass
    # 10 failed retries: reboot the board — clean slate beats a stuck radio
    print("[WIFI] exhausted retries — rebooting")
    time.sleep_ms(500)
    import machine
    machine.reset()
    return False  # unreachable


# ── MQTT ─────────────────────────────────────────────────────────────────────

def connect_mqtt() -> MQTTClient:
    """Connect with Last Will. Raises on failure — caller blinks + retries."""
    global _client
    lwt = f'{{"node_id":"{config.NODE_ID}","status":"OFFLINE"}}'
    client = MQTTClient(
        client_id=f"lt-{config.NODE_ID}",
        server=config.MQTT_BROKER,
        port=config.MQTT_PORT,
        user=config.MQTT_USER,
        password=config.MQTT_PASS,
        keepalive=60,
        lw_topic=_topic("status").encode(),
        lw_msg=lwt.encode(),
        lw_qos=1,
        lw_retain=False,
    )
    client.connect(clean_session=False)
    _client = client
    return client


def publish_status(status: str) -> None:
    if _client is None:
        return
    payload = f'{{"node_id":"{config.NODE_ID}","status":"{status}"}}'
    _client.publish(_topic("status").encode(), payload.encode(), qos=1)


def publish_telemetry(metric: str, value, unit: str) -> None:
    """Publish one metric. value=None -> honest SENSOR_ABSENT payload —
    the Twin must never receive a fabricated number."""
    if _client is None:
        raise RuntimeError("MQTT_NOT_CONNECTED")
    if value is None:
        payload = (
            f'{{"node_id":"{config.NODE_ID}",'
            f'"timestamp":{int(time.time())},'
            f'"metric":"{metric}",'
            f'"value":null,'
            f'"unit":"{unit}",'
            f'"quality":"SENSOR_ABSENT"}}'
        )
    else:
        payload = (
            f'{{"node_id":"{config.NODE_ID}",'
            f'"timestamp":{int(time.time())},'
            f'"metric":"{metric}",'
            f'"value":{value},'
            f'"unit":"{unit}",'
            f'"quality":"OK"}}'
        )
    _client.publish(
        _topic(f"telemetry/{metric}").encode(), payload.encode(), qos=1)
