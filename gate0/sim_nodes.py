#!/usr/bin/env python3
"""SIM node simulator — pre-hardware rehearsal of Gate 0 A1.

NOT A1 EVIDENCE. Boards arrive December; this script impersonates node-01 and
node-02 with the firmware's EXACT contract (firmware/c3-supermini/mqtt_client.py
publish_telemetry) so the broker -> capture -> check_telemetry chain is proven
before hardware lands. Real A1 evidence must come from real boards.

  python3 sim_nodes.py --minutes 5 --out a1_sim_5min.log
"""
import argparse, json, time
import paho.mqtt.client as mqtt

SITE, ASSET = "struandale", "pipe-01"
BROKER = "127.0.0.1", 1883

def payload(node, metric, value, unit):
    # byte-for-byte the firmware's publish_telemetry JSON
    if value is None:
        return (f'{{"node_id":"{node}","timestamp":{int(time.time())},'
                f'"metric":"{metric}","value":null,"unit":"{unit}",'
                f'"quality":"SENSOR_ABSENT"}}')
    return (f'{{"node_id":"{node}","timestamp":{int(time.time())},'
            f'"metric":"{metric}","value":{value},"unit":"{unit}",'
            f'"quality":"OK"}}')

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--minutes", type=float, default=5)
    ap.add_argument("--out", default="a1_sim_5min.log")
    a = ap.parse_args()

    logf = open(a.out, "w")

    sub = mqtt.Client(mqtt.CallbackAPIVersion.VERSION2, client_id="sim-capture")

    def on_message(c, u, m):
        logf.write(f"{time.time():.2f} {m.topic} {m.payload.decode()}\n")
        logf.flush()

    sub.on_message = on_message
    sub.connect(BROKER[0], BROKER[1])
    sub.subscribe("kariega/struandale/pipe-01/+/telemetry/+", qos=1)
    sub.loop_start()

    pub = mqtt.Client(mqtt.CallbackAPIVersion.VERSION2, client_id="sim-publisher")
    pub.connect(BROKER[0], BROKER[1])
    pub.loop_start()
    time.sleep(1)

    nodes = ["node-01", "node-02"]
    for n in nodes:  # status ONLINE, firmware connect() behaviour
        pub.publish(f"kariega/{SITE}/{ASSET}/{n}/status",
                    f'{{"node_id":"{n}","status":"ONLINE"}}', qos=1)

    t_end = time.time() + a.minutes * 60
    i = 0
    while time.time() < t_end:
        for n in nodes:
            for metric, unit, lo, hi in (("pressure", "kPa", 295, 320),
                                         ("flow", "L/min", 40, 50)):
                v = None if (n == "node-01" and metric == "flow" and i % 40 == 39) \
                    else round(lo + (hi - lo) * (0.5 + 0.5 * ((i * 7 + hash(n) % 13) % 10) / 10), 1)
                pub.publish(f"kariega/{SITE}/{ASSET}/{n}/telemetry/{metric}",
                            payload(n, metric, v, unit), qos=1)
        i += 1
        time.sleep(5)

    pub.loop_stop(); sub.loop_stop(); pub.disconnect(); sub.disconnect()
    logf.close()
    print(f"SIM complete: {i} cycles -> {a.out}")

if __name__ == "__main__":
    main()
