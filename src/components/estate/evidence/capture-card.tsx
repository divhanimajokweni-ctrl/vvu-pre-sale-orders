"use client";

import { useMemo, useState } from "react";
import { Loader2, MapPin, Smartphone } from "lucide-react";

import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

import { SectionCard } from "./section-card";
import { ApiError, formatEventValue, sealEvent, sourceChipClass, zaTime } from "./api";
import type { DeviceMotionPermissionBridge, EdgeEvent, EdgeKind } from "./types";

const KINDS: EdgeKind[] = [
  "acoustic.db",
  "flow.lpm",
  "vibration.hz",
  "device.gps",
  "operator.note",
];

const KIND_HINT: Record<EdgeKind, string> = {
  "acoustic.db": "sound pressure level — dB(A)",
  "flow.lpm": "flow rate — litres per minute",
  "vibration.hz": "vibration frequency / IMU magnitude delta",
  "device.gps": "device position — sealed raw",
  "operator.note": "free-text field note (extract via 02)",
};

interface SealOutcome {
  kind: "sealed" | "failclosed" | "error";
  seq?: number;
  hash?: string;
  code?: string;
  reason?: string;
}

interface DeviceSealedItem {
  seq: number;
  kind: string;
  detail: string;
}

interface DeviceFailedItem {
  kind: string;
  code: string;
  reason: string;
}

interface DeviceOutcome {
  kind: "ok" | "absent" | "error";
  message: string;
  sealed: DeviceSealedItem[];
  failed: DeviceFailedItem[];
}

const SENSOR_ABSENT_MSG =
  "SENSOR_ABSENT — browser refused geolocation/motion; nothing sealed";

function parseNumeric(raw: string): number | null {
  const t = raw.trim();
  if (t === "") return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function CaptureCard({
  events,
  total,
  syncing,
  onMutate,
}: {
  events: EdgeEvent[];
  total: number;
  syncing: boolean;
  onMutate: () => void;
}) {
  /* ---------------- manual form state ---------------- */
  const [nodeId, setNodeId] = useState("OPERATOR-01");
  const [kind, setKind] = useState<EdgeKind>("acoustic.db");
  const [valueRaw, setValueRaw] = useState("");
  const [calibrated, setCalibrated] = useState(false);
  const [channel, setChannel] = useState("");
  const [latRaw, setLatRaw] = useState("");
  const [lonRaw, setLonRaw] = useState("");
  const [accuracyRaw, setAccuracyRaw] = useState("");
  const [note, setNote] = useState("");
  const [sealing, setSealing] = useState(false);
  const [outcome, setOutcome] = useState<SealOutcome | null>(null);

  /* ---------------- device capture state ---------------- */
  const [deviceBusy, setDeviceBusy] = useState(false);
  const [deviceOutcome, setDeviceOutcome] = useState<DeviceOutcome | null>(null);

  const sortedEvents = useMemo(
    () => [...events].sort((a, b) => b.seq - a.seq),
    [events]
  );

  function buildPayload(): { payload?: Record<string, unknown>; error?: string } {
    if (kind === "operator.note") {
      if (!note.trim()) return { error: "note text is required for operator.note" };
      return { payload: { note: note.trim() } };
    }
    if (kind === "device.gps") {
      const lat = parseNumeric(latRaw);
      const lon = parseNumeric(lonRaw);
      if (lat === null || lon === null) {
        return { error: "lat and lon must both be numeric" };
      }
      const payload: Record<string, unknown> = { lat, lon };
      const acc = parseNumeric(accuracyRaw);
      if (acc !== null) payload.accuracy = acc;
      return { payload };
    }
    const value = parseNumeric(valueRaw);
    if (value === null) return { error: "value must be numeric" };
    const payload: Record<string, unknown> = { value, calibrated };
    const ch = channel.trim();
    if (ch) payload.channel = ch;
    return { payload };
  }

  async function sealManual() {
    setOutcome(null);
    const built = buildPayload();
    if (built.error || !built.payload) {
      setOutcome({
        kind: "error",
        code: "VALIDATION",
        reason: built.error ?? "invalid payload",
      });
      return;
    }
    setSealing(true);
    try {
      const res = await sealEvent({
        node_id: nodeId.trim() || "OPERATOR-01",
        kind,
        payload: built.payload,
      });
      setOutcome({ kind: "sealed", seq: res.seq, hash: res.chain_hash });
      setValueRaw("");
      setNote("");
      setLatRaw("");
      setLonRaw("");
      setAccuracyRaw("");
      onMutate();
    } catch (err) {
      if (err instanceof ApiError && err.status === 422) {
        setOutcome({
          kind: "failclosed",
          code: err.code,
          reason: err.reason || "sensor absent — reading not synthesized",
        });
      } else if (err instanceof ApiError) {
        setOutcome({
          kind: "error",
          code: err.code,
          reason: err.reason || `HTTP ${err.status}`,
        });
      } else {
        setOutcome({ kind: "error", code: "NETWORK_ERROR", reason: "" });
      }
    } finally {
      setSealing(false);
    }
  }

  async function captureDevice() {
    setDeviceBusy(true);
    setDeviceOutcome(null);
    try {
      if (typeof navigator === "undefined" || !navigator.geolocation) {
        setDeviceOutcome({
          kind: "absent",
          message: SENSOR_ABSENT_MSG,
          sealed: [],
          failed: [],
        });
        return;
      }

      /* iOS motion gate — must run inside the click gesture. */
      try {
        const bridge = (window as unknown as {
          DeviceMotionEvent?: DeviceMotionPermissionBridge;
        }).DeviceMotionEvent;
        if (bridge && typeof bridge.requestPermission === "function") {
          await bridge.requestPermission();
        }
      } catch {
        /* motion stays optional — geolocation governs fail-closed */
      }

      /* Collect acceleration magnitudes while geolocation resolves. */
      const mags: number[] = [];
      const onMotion = (e: DeviceMotionEvent) => {
        const a = e.accelerationIncludingGravity ?? e.acceleration;
        if (!a) return;
        const { x, y, z } = a;
        if (x === null || y === null || z === null) return;
        mags.push(Math.sqrt(x * x + y * y + z * z));
      };
      window.addEventListener("devicemotion", onMotion);

      const position = await new Promise<GeolocationPosition | null>((resolve) => {
        navigator.geolocation.getCurrentPosition(resolve, () => resolve(null), {
          enableHighAccuracy: true,
          timeout: 9000,
          maximumAge: 20000,
        });
      });

      /* Give the IMU a fair sample window even if GPS resolves instantly. */
      await sleep(1500);
      window.removeEventListener("devicemotion", onMotion);

      if (!position) {
        setDeviceOutcome({
          kind: "absent",
          message: SENSOR_ABSENT_MSG,
          sealed: [],
          failed: [],
        });
        return;
      }

      const sealed: DeviceSealedItem[] = [];
      const failed: DeviceFailedItem[] = [];
      const node = nodeId.trim() || "OPERATOR-01";
      const lat = position.coords.latitude;
      const lon = position.coords.longitude;

      const gpsPayload: Record<string, unknown> = { lat, lon };
      const acc = position.coords.accuracy;
      if (typeof acc === "number" && Number.isFinite(acc)) {
        gpsPayload.accuracy = acc;
      }
      try {
        const gps = await sealEvent({
          node_id: node,
          kind: "device.gps",
          payload: gpsPayload,
          source: "hardware-attested",
        });
        sealed.push({
          seq: gps.seq,
          kind: "device.gps",
          detail: `${lat.toFixed(5)}, ${lon.toFixed(5)}`,
        });
      } catch (err) {
        if (err instanceof ApiError) {
          failed.push({ kind: "device.gps", code: err.code, reason: err.reason });
        } else {
          failed.push({ kind: "device.gps", code: "NETWORK_ERROR", reason: "" });
        }
      }

      if (mags.length > 0) {
        const delta = Math.max(...mags) - Math.min(...mags);
        const rounded = Math.round(delta * 100) / 100;
        try {
          const vib = await sealEvent({
            node_id: node,
            kind: "vibration.hz",
            payload: {
              value: rounded,
              channel: "phone-IMU",
              calibrated: false,
              basis: "acceleration-magnitude-delta",
            },
            source: "hardware-attested",
          });
          sealed.push({
            seq: vib.seq,
            kind: "vibration.hz",
            detail: `mag delta ${rounded} · ${mags.length} samples`,
          });
        } catch (err) {
          if (err instanceof ApiError) {
            failed.push({ kind: "vibration.hz", code: err.code, reason: err.reason });
          } else {
            failed.push({ kind: "vibration.hz", code: "NETWORK_ERROR", reason: "" });
          }
        }
      }

      onMutate();
      setDeviceOutcome({
        kind: "ok",
        message:
          sealed.length > 0
            ? mags.length > 0
              ? "hardware-attested events sealed"
              : "device.gps sealed — no motion samples detected, vibration not sealed"
            : "geolocation resolved but no events were sealed",
        sealed,
        failed,
      });
    } finally {
      setDeviceBusy(false);
    }
  }

  return (
    <SectionCard
      num="01"
      title="LIVE CAPTURE"
      aside={
        <span className="vvu-chip">
          REAL READINGS ONLY · NO SYNTHETIC FALLBACK
        </span>
      }
    >
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* ---------------- manual reading form ---------------- */}
        <div className="rounded-lg border border-[var(--ground-line)] bg-[var(--ground-panel2)] p-4">
          <div className="vvu-label mb-3">MANUAL READING</div>

          <div className="grid gap-3">
            <div>
              <label htmlFor="cap-node" className="vvu-label mb-1 block">
                NODE ID
              </label>
              <input
                id="cap-node"
                className="vvu-input mono"
                value={nodeId}
                onChange={(e) => setNodeId(e.target.value)}
                placeholder="OPERATOR-01"
                autoComplete="off"
              />
            </div>

            <div>
              <label htmlFor="cap-kind" className="vvu-label mb-1 block">
                KIND
              </label>
              <Select value={kind} onValueChange={(v) => setKind(v as EdgeKind)}>
                <SelectTrigger
                  id="cap-kind"
                  className="vvu-input w-full border-[var(--ground-line2)] bg-[var(--ground-panel2)] text-[13px]"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="border-[var(--ground-line2)] bg-[var(--ground-panel2)] text-[var(--ground-text)]">
                  {KINDS.map((k) => (
                    <SelectItem
                      key={k}
                      value={k}
                      className="mono text-[12px] focus:bg-[rgba(200,255,0,0.08)] focus:text-[var(--ground-lime)]"
                    >
                      {k}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="mono mt-1 text-[10px] text-[var(--ground-dim)]">
                {KIND_HINT[kind]}
              </p>
            </div>

            {kind === "operator.note" ? (
              <div>
                <label htmlFor="cap-note" className="vvu-label mb-1 block">
                  NOTE
                </label>
                <textarea
                  id="cap-note"
                  className="vvu-input mono min-h-[92px] resize-y"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="e.g. pump B sounding smooth, no cavitation, flow gauge reads 98 lpm…"
                />
              </div>
            ) : kind === "device.gps" ? (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="cap-lat" className="vvu-label mb-1 block">
                    LATITUDE
                  </label>
                  <input
                    id="cap-lat"
                    className="vvu-input mono"
                    inputMode="decimal"
                    value={latRaw}
                    onChange={(e) => setLatRaw(e.target.value)}
                    placeholder="-33.9581"
                  />
                </div>
                <div>
                  <label htmlFor="cap-lon" className="vvu-label mb-1 block">
                    LONGITUDE
                  </label>
                  <input
                    id="cap-lon"
                    className="vvu-input mono"
                    inputMode="decimal"
                    value={lonRaw}
                    onChange={(e) => setLonRaw(e.target.value)}
                    placeholder="25.6192"
                  />
                </div>
                <div className="col-span-2">
                  <label htmlFor="cap-acc" className="vvu-label mb-1 block">
                    ACCURACY (m — optional)
                  </label>
                  <input
                    id="cap-acc"
                    className="vvu-input mono"
                    inputMode="decimal"
                    value={accuracyRaw}
                    onChange={(e) => setAccuracyRaw(e.target.value)}
                    placeholder="12.5"
                  />
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="cap-value" className="vvu-label mb-1 block">
                    VALUE
                  </label>
                  <input
                    id="cap-value"
                    className="vvu-input mono"
                    inputMode="decimal"
                    value={valueRaw}
                    onChange={(e) => setValueRaw(e.target.value)}
                    placeholder="74.2"
                  />
                </div>
                <div>
                  <label htmlFor="cap-channel" className="vvu-label mb-1 block">
                    CHANNEL (optional)
                  </label>
                  <input
                    id="cap-channel"
                    className="vvu-input mono"
                    value={channel}
                    onChange={(e) => setChannel(e.target.value)}
                    placeholder="pump-A / mic-01"
                  />
                </div>
                <label
                  htmlFor="cap-calibrated"
                  className="col-span-2 flex cursor-pointer items-center gap-2"
                >
                  <Checkbox
                    id="cap-calibrated"
                    checked={calibrated}
                    onCheckedChange={(v) => setCalibrated(v === true)}
                    className="border-[var(--ground-line2)] bg-[var(--ground-panel2)] data-[state=checked]:border-[var(--ground-lime)] data-[state=checked]:bg-[var(--ground-lime)] data-[state=checked]:text-[var(--ground)]"
                  />
                  <span className="vvu-label">CALIBRATED</span>
                </label>
              </div>
            )}

            <button
              className="vvu-btn vvu-btn-primary mt-1 w-full"
              onClick={() => void sealManual()}
              disabled={sealing}
            >
              {sealing ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <MapPin className="h-3.5 w-3.5" />
              )}
              SEAL READING
            </button>

            {outcome?.kind === "sealed" ? (
              <div className="rounded-md border border-[rgba(200,255,0,0.35)] bg-[rgba(200,255,0,0.06)] px-3 py-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="vvu-chip vvu-chip-lime">
                    SEALED SEQ {outcome.seq}
                  </span>
                  <span className="vvu-hash">
                    {outcome.hash ? outcome.hash.slice(0, 12) : ""}…
                  </span>
                  <span className="vvu-label ml-auto">WORM · IMMUTABLE</span>
                </div>
              </div>
            ) : null}

            {outcome?.kind === "failclosed" ? (
              <div className="rounded-md border border-[rgba(248,113,113,0.4)] bg-[rgba(248,113,113,0.06)] px-3 py-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="vvu-chip vvu-chip-red">{outcome.code}</span>
                  <span className="mono text-[10px] tracking-[0.1em] text-[var(--ground-red)]">
                    FAIL-CLOSED · NOTHING SYNTHESIZED
                  </span>
                </div>
                <p className="mono mt-1.5 text-[11px] leading-relaxed text-[var(--ground-text2)]">
                  {outcome.reason}
                </p>
              </div>
            ) : null}

            {outcome?.kind === "error" ? (
              <div className="rounded-md border border-[rgba(248,113,113,0.4)] bg-[rgba(248,113,113,0.06)] px-3 py-2">
                <span className="vvu-chip vvu-chip-red">{outcome.code}</span>
                {outcome.reason ? (
                  <p className="mono mt-1.5 text-[11px] text-[var(--ground-text2)]">
                    {outcome.reason}
                  </p>
                ) : null}
              </div>
            ) : null}
          </div>
        </div>

        {/* ---------------- device motion + gps ---------------- */}
        <div className="vvu-panel vvu-scan p-4">
          <div className="flex flex-wrap items-center gap-2">
            <Smartphone className="h-3.5 w-3.5 text-[var(--ground-lime)]" />
            <span className="vvu-label">DEVICE MOTION + GPS</span>
            <span className="vvu-chip vvu-chip-lime ml-auto">
              HARDWARE-ATTESTED
            </span>
          </div>

          <p className="mono mt-3 text-[11px] leading-relaxed text-[var(--ground-text2)]">
            Uses the browser Geolocation API + DeviceMotion/DeviceOrientation.
            On success one device.gps event is sealed; if motion samples arrive,
            one vibration.hz event is derived from the acceleration magnitude
            delta (channel phone-IMU). If permission is refused or sensors are
            unavailable, nothing is sealed — fail-closed, no synthetic fallback.
          </p>

          <button
            className="vvu-btn vvu-btn-primary mt-3 w-full"
            onClick={() => void captureDevice()}
            disabled={deviceBusy}
          >
            {deviceBusy ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <MapPin className="h-3.5 w-3.5" />
            )}
            CAPTURE DEVICE GPS &amp; MOTION
          </button>

          {deviceOutcome?.kind === "ok" ? (
            <div className="mt-3 rounded-md border border-[rgba(200,255,0,0.35)] bg-[rgba(200,255,0,0.06)] px-3 py-2">
              <div className="flex flex-wrap items-center gap-2">
                {deviceOutcome.sealed.map((s) => (
                  <span key={`${s.kind}-${s.seq}`} className="vvu-chip vvu-chip-lime">
                    SEALED SEQ {s.seq} · {s.kind}
                  </span>
                ))}
                {deviceOutcome.failed.map((f) => (
                  <span key={`fail-${f.kind}`} className="vvu-chip vvu-chip-red">
                    {f.kind}: {f.code}
                  </span>
                ))}
              </div>
              <div className="mt-2 space-y-1">
                {deviceOutcome.sealed.map((s) => (
                  <p key={`d-${s.kind}-${s.seq}`} className="mono text-[11px] text-[var(--ground-text2)]">
                    {s.kind} — {s.detail}
                  </p>
                ))}
                <p className="mono text-[10px] text-[var(--ground-dim)]">
                  {deviceOutcome.message}
                </p>
              </div>
            </div>
          ) : null}

          {deviceOutcome?.kind === "absent" ? (
            <div className="mt-3 rounded-md border border-[rgba(251,191,36,0.35)] bg-[rgba(251,191,36,0.06)] px-3 py-2">
              <span className="vvu-chip vvu-chip-amber">SENSOR_ABSENT</span>
              <p className="mono mt-1.5 text-[11px] leading-relaxed text-[var(--ground-text2)]">
                {deviceOutcome.message}
              </p>
            </div>
          ) : null}

          {deviceOutcome?.kind === "error" ? (
            <div className="mt-3 rounded-md border border-[rgba(248,113,113,0.4)] bg-[rgba(248,113,113,0.06)] px-3 py-2">
              <span className="vvu-chip vvu-chip-red">CAPTURE ERROR</span>
              <p className="mono mt-1.5 text-[11px] text-[var(--ground-text2)]">
                {deviceOutcome.message}
              </p>
            </div>
          ) : null}

          <p className="mono mt-3 text-[10px] leading-relaxed text-[var(--ground-dim)]">
            POPIA: coordinates are stored raw — purpose-limited field capture,
            never interpolated or back-filled.
          </p>
        </div>
      </div>

      {/* ---------------- recent sealed events ---------------- */}
      <div className="mt-5">
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <span className="vvu-label">RECENT SEALED EVENTS</span>
          <span className="vvu-chip">AUTO-REFRESH 15S</span>
          <span className="vvu-chip">{total} TOTAL</span>
        </div>
        <div className="max-h-72 overflow-auto rounded-lg border border-[var(--ground-line)] vvu-scroll">
          <table className="w-full min-w-[780px] border-collapse text-left">
            <thead>
              <tr className="border-b border-[var(--ground-line)] bg-[var(--ground-panel2)]">
                {["SEQ", "NODE", "KIND", "VALUE", "SOURCE", "RECEIVED", "HASH"].map(
                  (h) => (
                    <th
                      key={h}
                      scope="col"
                      className="vvu-label px-3 py-2 font-medium"
                    >
                      {h}
                    </th>
                  )
                )}
              </tr>
            </thead>
            <tbody>
              {sortedEvents.length === 0 ? (
                <tr>
                  <td
                    colSpan={7}
                    className="mono px-3 py-6 text-center text-[11px] text-[var(--ground-dim)]"
                  >
                    {syncing
                      ? "SYNCING LEDGER…"
                      : "LEDGER EMPTY — SEAL THE FIRST READING TO CREATE GENESIS"}
                  </td>
                </tr>
              ) : (
                sortedEvents.map((ev) => (
                  <tr
                    key={ev.seq}
                    className="border-b border-[var(--ground-line)] transition-colors last:border-b-0 hover:bg-[var(--ground-panel2)]"
                  >
                    <td className="mono px-3 py-2 text-[11px] font-semibold text-[var(--ground-lime)]">
                      #{ev.seq}
                    </td>
                    <td className="mono px-3 py-2 text-[11px] text-[var(--ground-text)]">
                      {ev.nodeId}
                    </td>
                    <td className="mono px-3 py-2 text-[11px] text-[var(--ground-text2)]">
                      {ev.kind}
                    </td>
                    <td className="mono px-3 py-2 text-[11px] text-[var(--ground-text)]">
                      {formatEventValue(ev)}
                    </td>
                    <td className="px-3 py-2">
                      <span className={sourceChipClass(ev.source)}>
                        {ev.source || "UNKNOWN"}
                      </span>
                    </td>
                    <td className="mono px-3 py-2 text-[10px] text-[var(--ground-text2)]">
                      {zaTime(ev.receivedAt)}
                    </td>
                    <td className="px-3 py-2">
                      <span className="vvu-hash" title={ev.chainHash}>
                        {ev.chainHash ? `${ev.chainHash.slice(0, 10)}…` : "—"}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </SectionCard>
  );
}

export default CaptureCard;
