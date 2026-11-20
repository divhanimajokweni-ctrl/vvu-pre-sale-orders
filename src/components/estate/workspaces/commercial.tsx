"use client";

import { Briefcase, ExternalLink, MapPin, Printer } from "lucide-react";

import { SectionHead } from "@/components/estate/command/bits";

// ── Static grounded content (commercial draft — not evidence) ────────────────

const BOM: { component: string; role: string; doctrine: string }[] = [
  {
    component: "NVIDIA Jetson Orin NX 16GB (alt: NXP i.MX 8M Plus SOM)",
    role: "Edge inference + local chain sealing — verdicts computed on-prem",
    doctrine: "no cloud dependency; WAN loss never blocks sealing",
  },
  {
    component: "Infineon OPTIGA TPM 2.0 (PKCS#11 signing)",
    role: "Hardware signing of every chain link at ingest",
    doctrine: "hardware-attested source class — keys never leave the secure element",
  },
  {
    component: "24-bit ADC / DSP front-end",
    role: "Signal conditioning for acoustic + vibration channels",
    doctrine: "calibration metadata sealed alongside every reading",
  },
  {
    component: "Ultrasonic acoustic-flow transducers (clamp-on)",
    role: "flow.lpm telemetry without cutting the pipe",
    doctrine: "zero process interruption during install",
  },
  {
    component: "Piezoelectric vibration pickups",
    role: "vibration.hz — pump resonance + fence-cut band detection",
    doctrine: "cut signature band 400–430 hz; breach confidence ≥96% ≥430 hz",
  },
  {
    component: "Dual isolated CAN bus",
    role: "PLC / vehicle bus tap for machine-state context",
    doctrine: "galvanic isolation protects plant electronics",
  },
  {
    component: "RS-485 Modbus RTU",
    role: "Legacy SCADA integration",
    doctrine: "read-only taps — no write-back into plant control paths",
  },
  {
    component: "LTE-M fallback uplink",
    role: "Store-and-forward when the primary link drops",
    doctrine: "no silent data loss; EDGE_INGEST_KEY authenticated ingest",
  },
  {
    component: "DIN-rail enclosure IP67",
    role: "Industrial mounting in plant rooms / perimeter boxes",
    doctrine: "rated −20°C to +60°C; dust and washdown sealed",
  },
  {
    component: "systemd watchdog",
    role: "Daemon supervision + automatic recovery",
    doctrine: "fail-closed restart; boot gaps logged to workflow remediation",
  },
];

const PILOT_TERMS: { head: string; body: string }[] = [
  {
    head: "ZERO CAPITAL EXPENDITURE",
    body: "30-day shadow node pilot — VVU supplies the DIN-rail node and transducers at no capex; client exposes power + mounting only.",
  },
  {
    head: "SHADOW MODE",
    body: "Node reads parallel to existing instrumentation; no coupling into plant control paths for the pilot duration.",
  },
  {
    head: "EXIT CRITERIA",
    body: "Verified cavitation reduction or confirmed downtime prevention — else full removal at VVU cost, no strings.",
  },
  {
    head: "DATA OWNERSHIP",
    body: "Data stays with the client — POPIA operator/processor clause; VVU processes strictly on documented instruction.",
  },
  {
    head: "AUDIT RECEIPTS",
    body: "Tamper-evident WORM audit receipts issued monthly, bound to the terminal chain hash of the pilot ledger.",
  },
];

const PRECINCTS: {
  name: string;
  sector: string;
  threat: string;
  nodes: number;
  exposure?: string;
}[] = [
  {
    name: "Struandale",
    sector: "Automotive Tier-1 stamping",
    threat: "acoustic cavitation + press downtime",
    nodes: 4,
    exposure: "R45k–R120k/hr unplanned downtime exposure",
  },
  {
    name: "Markman",
    sector: "Light manufacturing & warehousing",
    threat: "motor degradation (vibration) + gate tamper",
    nodes: 3,
  },
  {
    name: "Neave",
    sector: "Industrial & rail-adjacent yards",
    threat: "fence-cut 415 Hz + cable theft",
    nodes: 2,
  },
  {
    name: "Deal Party",
    sector: "Logistics & bonded warehousing",
    threat: "yard perimeter breach + dock tamper",
    nodes: 3,
  },
  {
    name: "Walmer / Fairview",
    sector: "Private security perimeters (residential estates)",
    threat: "fence-cut 415 Hz signature",
    nodes: 6,
  },
  {
    name: "Coega IDZ",
    sector: "Port-adjacent heavy industry",
    threat: "pipeline flow anomaly + perimeter breach",
    nodes: 5,
  },
];

/* Print overrides: the leave-behind prints dark-on-white for client handout.
   Scoped to .cp-print so other workspaces are unaffected. */
const PRINT_CSS = `
@media print {
  header, footer, nav, .no-print { display: none !important; }
  body, .vvu-estate { background: #ffffff !important; }
  .cp-print, .cp-print * { color: #161616 !important; }
  .cp-print .vvu-panel { background: #ffffff !important; border-color: #c4c4c4 !important; box-shadow: none !important; }
  .cp-print .vvu-chip, .cp-print .vvu-chip-lime, .cp-print .vvu-chip-amber,
  .cp-print .vvu-chip-cyan, .cp-print .vvu-chip-red {
    background: #f3f3f3 !important; border-color: #9d9d9d !important; color: #333333 !important;
  }
  .cp-print table th, .cp-print table td { border-color: #dddddd !important; }
}
`;

export default function CommercialWorkspace() {
  return (
    <div className="cp-print max-w-[1200px] mx-auto px-4 py-6 pb-28 md:pb-10 space-y-6">
      <style dangerouslySetInnerHTML={{ __html: PRINT_CSS }} />

      {/* HEADER */}
      <SectionHead
        label="COMMERCIAL"
        title="GQEBERHA LEAVE-BEHIND"
        chips={
          <>
            <span className="vvu-chip vvu-chip-lime">ZERO-CAPEx · 30-DAY SHADOW NODE PILOT</span>
            <span className="vvu-chip vvu-chip-amber">COMMERCIAL DRAFT — not evidence</span>
          </>
        }
      />

      {/* ACTION BAR */}
      <div className="no-print flex flex-wrap gap-2">
        <button className="vvu-btn vvu-btn-primary" onClick={() => window.print()}>
          <Printer className="h-3.5 w-3.5" />
          PRINT LEAVE-BEHIND
        </button>
        <a
          className="vvu-btn"
          href="/api/evidence/audit/certificate"
          target="_blank"
          rel="noreferrer"
        >
          <ExternalLink className="h-3.5 w-3.5" />
          OPEN AUDIT CERTIFICATE
        </a>
      </div>

      {/* BOM */}
      <section className="vvu-panel p-4" aria-label="Edge node bill of materials">
        <div className="flex flex-wrap items-center gap-2">
          <span className="vvu-label" style={{ color: "var(--ground-lime-dim)" }}>
            EDGE NODE BOM (INDUSTRIAL DIN-RAIL)
          </span>
          <span className="vvu-chip vvu-chip-lime ml-auto">hardware-attested source class</span>
        </div>
        <div className="mt-3 max-h-[430px] overflow-y-auto vvu-scroll">
          <table className="w-full border-collapse">
            <thead className="sticky top-0 bg-[var(--ground-panel)]">
              <tr>
                <th className="vvu-label pb-2 pr-3 text-left">COMPONENT</th>
                <th className="vvu-label pb-2 pr-3 text-left">ROLE</th>
                <th className="vvu-label pb-2 text-left">DOCTRINE NOTE</th>
              </tr>
            </thead>
            <tbody>
              {BOM.map((row) => (
                <tr key={row.component} className="border-t border-[var(--ground-line)] align-top">
                  <td className="mono py-2 pr-3 text-[11px] font-semibold text-[var(--ground-text)]">
                    {row.component}
                  </td>
                  <td className="mono py-2 pr-3 text-[11px] text-[var(--ground-text2)]">{row.role}</td>
                  <td className="mono py-2 text-[10.5px] text-[var(--ground-cyan)]">{row.doctrine}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="mono mt-2 text-[9.5px] text-[var(--ground-dim)]">
          single-node BOM — every reading sealed at ingest with TPM 2.0 hardware signature
        </div>
      </section>

      {/* PILOT CONTRACT STRUCTURE */}
      <section className="vvu-panel p-4" aria-label="Pilot contract structure">
        <div className="flex flex-wrap items-center gap-2">
          <span className="vvu-label" style={{ color: "var(--ground-lime-dim)" }}>
            PILOT CONTRACT STRUCTURE
          </span>
          <span className="vvu-chip vvu-chip-lime ml-auto">30-DAY SHADOW NODE</span>
        </div>
        <div className="mt-3 grid gap-2.5 md:grid-cols-2">
          {PILOT_TERMS.map((t) => (
            <div
              key={t.head}
              className="rounded border border-[var(--ground-line)] bg-[var(--ground-panel2)] p-3"
            >
              <div className="mono text-[11px] font-semibold tracking-[0.1em] text-[var(--ground-lime)]">{t.head}</div>
              <div className="mono mt-1 text-[11px] leading-relaxed text-[var(--ground-text2)]">{t.body}</div>
            </div>
          ))}
        </div>
      </section>

      {/* TARGET PRECINCTS */}
      <section aria-label="Target precincts">
        <div className="flex flex-wrap items-center gap-2">
          <span className="vvu-label" style={{ color: "var(--ground-lime-dim)" }}>
            TARGET PRECINCTS — NELSON MANDELA BAY
          </span>
          <span className="vvu-chip ml-auto">GQ · ZA-EC-NMB</span>
        </div>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {PRECINCTS.map((p) => (
            <div key={p.name} className="vvu-panel p-4">
              <div className="flex items-center gap-2">
                <MapPin className="h-3.5 w-3.5 shrink-0" style={{ color: "var(--ground-lime)" }} />
                <span className="mono text-[12.5px] font-semibold tracking-[0.08em] text-[var(--ground-text)]">
                  {p.name.toUpperCase()}
                </span>
                <span className="vvu-chip vvu-chip-lime ml-auto">{p.nodes} NODE{p.nodes === 1 ? "" : "S"}</span>
              </div>
              <div className="mono mt-2 text-[11px] text-[var(--ground-text2)]">
                <Briefcase className="mr-1.5 inline h-3 w-3 text-[var(--ground-dim)]" />
                {p.sector}
              </div>
              <div className="mt-2">
                <span className="vvu-chip vvu-chip-amber">THREAT VECTOR</span>
                <div className="mono mt-1 text-[10.5px] text-[var(--ground-amber)]">{p.threat}</div>
              </div>
              {p.exposure ? (
                <div className="mono mt-2 text-[10px] text-[var(--ground-red)]">{p.exposure}</div>
              ) : null}
            </div>
          ))}
        </div>
      </section>

      {/* FOOTER NOTE */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="vvu-chip vvu-chip-amber">COMMERCIAL DRAFT — not evidence</span>
        <span className="mono text-[9.5px] text-[var(--ground-dim)]">
          all operational claims remain bound to sealed ledger verdicts — this page is a leave-behind, not a
          compliance artifact
        </span>
      </div>
    </div>
  );
}
