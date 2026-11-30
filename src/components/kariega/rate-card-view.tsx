'use client'

// ============================================================================
// KARIEGA · Rate Card & Fleet Lease — VVU-AGMT-2026-V1 (the printable page).
//
// The 1-page Master Rate Card & 90-Day Fleet Lease Agreement.
// Attached alongside the R1,499 Fixed 90-Day Shadow Pilot proposal.
//
// PRICES OF RECORD: VVU_RATE_CARD.md (VVU-AGMT-2026-V1) — never edit a price
// here without editing the agreement first. Contact of record: +27 62 350 6594.
// ============================================================================

import { Printer, MessageCircle, FileText, ShieldCheck } from 'lucide-react'

// The canonical pilot-activation link — the WhatsApp agent auto-sends this
// when a customer selects Business / Shop / Farm / Factory in discovery.
const PILOT_LINK =
  'https://wa.me/27623506594?text=' +
  encodeURIComponent('Hi VVU — I want the R1,499 Fixed 90-Day Shadow Pilot (VVU-AGMT-2026-V1).')

const PART_A = [
  {
    tier: '1. VVU Net · Voucher (Cash / Unbanked)',
    hardware: 'Board 2 Host Keypad Voucher Box (4×4 Matrix)',
    billing: '16-digit FibreTime PIN (* clear, # activate)',
    rate: 'R5.00 / day',
    pilot: 'Zero bank account, zero app, zero contract',
  },
  {
    tier: '2. VVU Net · Home (Rent-First Poster Offer)',
    hardware: 'Board 1 Edge Node + Board 2 Host Gateway',
    billing: 'Monthly EFT / Debit Order (All-in fleet lease)',
    rate: 'R350.00 / month',
    rateNote: 'or R500 once + R199/mo',
    pilot: '14-Day Free Take-Back Pilot ("Breaks = fixed; dislike = taken back")',
    strong: true,
  },
  {
    tier: '3. Business & Retail (Shops, Offices, Clinics)',
    hardware: '1× Board 1 + 1× Board 2 + WORM Uptime Receipts',
    billing: 'Monthly HaaS Lease + WhatsApp/Telegram alerts',
    rate: 'From R799.00 / month',
    pilot: 'R1,499 Fixed 90-Day Shadow Pilot (100% credited on conversion)',
  },
  {
    tier: '4. Surveillance & Farms (Perimeter & Irrigation)',
    hardware: 'Multi-node Board 1 Mesh (G1/4" pressure / perimeter) + Board 2',
    billing: 'Monthly HaaS Lease + ProofBridge Evidence Passports',
    rate: 'From R1,499.00 / month',
    pilot: 'R1,499 Fixed 90-Day Shadow Pilot (Read-only passive tap)',
  },
  {
    tier: '5. Industrial & OEM (Manufacturing & Plants)',
    hardware: 'High-frequency Vibration / Acoustic Nodes + RS485 Modbus PLC Tail',
    billing: '12–36 Month Hardware-as-a-Service (HaaS)',
    rate: 'From R2,499.00 / month',
    rateNote: 'up to R15k/node',
    pilot: 'R1,499 Fixed 90-Day Shadow Pilot (Zero-CapEx read-only)',
  },
  {
    tier: '6. Municipal & Enterprise (Water Corridors / Metros)',
    hardware: 'Multi-km Corridor Nodes (N1–N5) + HBK Particle Twin + WORM',
    billing: 'SLA / Concept Note / Custom Tender Scope',
    rate: 'Custom Quote',
    rateNote: 'Discovery call required',
    pilot: 'Governed by written MoA & independent verification protocol',
  },
]

export function RateCardView() {
  return (
    <div className="space-y-4">
      {/* ── Header + print control ─────────────────────────────────────────── */}
      <section className="k-panel p-5 sm:p-6 print:border-none print:bg-white print:p-0 print:text-black">
        <div className="flex flex-col justify-between gap-4 border-b border-[var(--k-border)] pb-4 sm:flex-row sm:items-center print:border-slate-300">
          <div>
            <p className="font-mono text-[10px] tracking-widest text-[var(--k-cyan)] uppercase print:text-emerald-700">
              VVU-AGMT-2026-V1 · CIPC 2026/259053/07 · Gqeberha, Eastern Cape, ZA
            </p>
            <h1 className="mt-1 text-lg font-bold tracking-wide text-[var(--k-text)] sm:text-xl print:text-black">
              Master Rate Card &amp; 90-Day Fleet Lease
            </h1>
            <p className="mt-1 text-[11px] text-[var(--k-muted)] print:text-slate-600">
              Venture Vision Ubuntu (Pty) Ltd · Product Lines: VVU Net · Kariega Hydro / Aero Edge · ProofBridge WORM Ledger · Ubuntu Pools
            </p>
          </div>
          <button
            onClick={() => window.print()}
            className="k-panel flex shrink-0 items-center gap-2 border-[var(--k-cyan)] px-4 py-2.5 font-mono text-[11px] font-bold text-[var(--k-cyan)] transition-colors hover:bg-[var(--k-cyan-t)] print:hidden"
          >
            <Printer className="h-4 w-4" aria-hidden /> PRINT / SAVE PDF
          </button>
        </div>

        {/* ── PART A — the ladder ─────────────────────────────────────────── */}
        <div className="mt-5">
          <h2 className="flex items-center gap-2 font-mono text-[11px] font-bold tracking-wide text-[var(--k-text)] uppercase print:text-black">
            <FileText className="h-3.5 w-3.5 text-[var(--k-cyan)] print:hidden" aria-hidden />
            Part A — Master Rate Card &amp; Commercial Ladder (ZAR, excl. VAT)
          </h2>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full border-collapse text-[12px]">
              <thead>
                <tr className="border-b border-[var(--k-border-hi)] text-left font-mono text-[9px] tracking-wide text-[var(--k-muted)] uppercase print:border-slate-400 print:text-slate-700">
                  <th className="py-2 pr-3">Tier / Segment</th>
                  <th className="px-3 py-2">Hardware Included (VVU-Owned Fleet)</th>
                  <th className="px-3 py-2">Billing &amp; Access Model</th>
                  <th className="px-3 py-2">Rate</th>
                  <th className="py-2 pl-3">Pilot / Guarantee Terms</th>
                </tr>
              </thead>
              <tbody>
                {PART_A.map((r) => (
                  <tr
                    key={r.tier}
                    className={`border-b border-dashed border-[var(--k-border)] align-top ${r.strong ? 'text-[var(--k-text)]' : 'text-[var(--k-muted)]'} print:border-slate-200`}
                  >
                    <td className={`py-2.5 pr-3 font-semibold ${r.strong ? 'text-[var(--k-cyan)] print:text-black' : ''}`}>{r.tier}</td>
                    <td className="px-3 py-2.5">{r.hardware}</td>
                    <td className="px-3 py-2.5">{r.billing}</td>
                    <td className="px-3 py-2.5 font-mono font-bold whitespace-nowrap text-[var(--k-text)] print:text-black">
                      {r.rate}
                      {r.rateNote && <span className="block text-[10px] font-normal text-[var(--k-muted)] print:text-slate-600">{r.rateNote}</span>}
                    </td>
                    <td className="py-2.5 pl-3">{r.pilot}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* ── PART B — pilot & fleet terms ───────────────────────────────── */}
        <div className="mt-5">
          <h2 className="flex items-center gap-2 font-mono text-[11px] font-bold tracking-wide text-[var(--k-text)] uppercase print:text-black">
            <ShieldCheck className="h-3.5 w-3.5 text-[var(--k-cyan)] print:hidden" aria-hidden />
            Part B — 90-Day Shadow Pilot &amp; Fleet Lease Terms
          </h2>
          <div className="mt-3 grid gap-4 md:grid-cols-2 print:grid-cols-2">
            <div className="k-panel border-[var(--k-border-hi)] p-4 print:border print:border-slate-300 print:bg-white">
              <h3 className="text-[12px] font-bold text-[var(--k-text)] print:text-black">1. Fixed 90-Day Shadow Pilot — R1,499 Once-Off</h3>
              <ul className="mt-2 space-y-2 text-[11px] leading-relaxed text-[var(--k-muted)] print:text-slate-800">
                <li><span className="font-semibold text-[var(--k-text)] print:text-black">Scope &amp; Deployment:</span> VVU deploys the scoped Two-Board Epistemic Edge Kit (Board 1 Field Node + Board 2 Host Gateway) on the Client's site for 90 calendar days.</li>
                <li><span className="font-semibold text-[var(--k-text)] print:text-black">Passive Read-Only Guarantee:</span> All VVU hardware operates strictly as a passive, read-only observer. VVU nodes do not write to, control, override, or interrupt existing Client PLCs, routers, SCADA, or electrical systems.</li>
                <li><span className="font-semibold text-[var(--k-text)] print:text-black">100% Fee Credit:</span> If the Client converts to a standard 12-to-36 month HaaS lease within 14 days of Day 90, the full R1,499 pilot fee is credited directly against the first monthly invoice.</li>
                <li><span className="font-semibold text-[var(--k-text)] print:text-black">Zero-Risk Take-Back:</span> If agreed pilot KPIs (e.g., 100% SHA-256 WORM chain continuity and anomaly/uptime capture) are not met — or if the Client declines to convert — VVU removes all hardware at zero additional cost.</li>
              </ul>
            </div>
            <div className="k-panel border-[var(--k-border-hi)] p-4 print:border print:border-slate-300 print:bg-white">
              <h3 className="text-[12px] font-bold text-[var(--k-text)] print:text-black">2. Fleet Ownership, Maintenance &amp; Epistemic Doctrine</h3>
              <ul className="mt-2 space-y-2 text-[11px] leading-relaxed text-[var(--k-muted)] print:text-slate-800">
                <li><span className="font-semibold text-[var(--k-text)] print:text-black">Retained Asset Ownership:</span> Under all Rent-First (R350/mo) and HaaS Fleet Lease tiers, all physical hardware (Board 1, Board 2, sensors, and enclosures) remains the sole capital property of Venture Vision Ubuntu (Pty) Ltd.</li>
                <li><span className="font-semibold text-[var(--k-text)] print:text-black">All-Inclusive Swap Warranty:</span> VVU covers all hardware faults, sensor drift, and firmware updates for the duration of an active lease. Faulty nodes are swapped on-site by VVU at no charge (excluding willful physical damage or theft).</li>
                <li><span className="font-semibold text-[var(--k-text)] print:text-black">No Invented Certainty &amp; POPIA Compliance:</span> VVU systems enforce fail-closed reporting (SENSOR_ABSENT on signal loss — never interpolated estimates). No biometric, facial, or personal customer surveillance data is stored; all telemetry is processed within South Africa in compliance with POPIA (Act 4 of 2013).</li>
              </ul>
            </div>
          </div>
        </div>

        {/* ── PART C — sign-off block ─────────────────────────────────────── */}
        <div className="mt-5">
          <h2 className="font-mono text-[11px] font-bold tracking-wide text-[var(--k-text)] uppercase print:text-black">Part C — Sign-Off &amp; Pilot Activation</h2>
          <div className="mt-3 grid gap-x-8 gap-y-3 text-[11px] text-[var(--k-muted)] sm:grid-cols-2 print:grid-cols-2 print:text-slate-800">
            <div className="grid grid-cols-[10rem_1fr] items-end gap-2">
              <span className="font-semibold text-[var(--k-text)] print:text-black">Client / Organization:</span>
              <span className="border-b border-dashed border-[var(--k-border-hi)] print:border-slate-400">&nbsp;</span>
              <span className="font-semibold text-[var(--k-text)] print:text-black">Authorized Signatory:</span>
              <span className="border-b border-dashed border-[var(--k-border-hi)] print:border-slate-400">&nbsp;</span>
              <span className="font-semibold text-[var(--k-text)] print:text-black">Signature &amp; Date:</span>
              <span className="border-b border-dashed border-[var(--k-border-hi)] print:border-slate-400">&nbsp;</span>
            </div>
            <div className="grid grid-cols-[10rem_1fr] items-end gap-2">
              <span className="font-semibold text-[var(--k-text)] print:text-black">Selected Tier / Pilot:</span>
              <span className="leading-relaxed">
                [ ] Home R350/mo &nbsp;&nbsp; [ ] R1,499 90-Day Business Pilot
              </span>
              <span className="font-semibold text-[var(--k-text)] print:text-black">Site / Node Count:</span>
              <span className="border-b border-dashed border-[var(--k-border-hi)] print:border-slate-400">&nbsp;</span>
              <span className="font-semibold text-[var(--k-text)] print:text-black">VVU Convener:</span>
              <span className="leading-relaxed">Mihle Iviwe Majokweni · Venture Vision Ubuntu</span>
            </div>
          </div>
        </div>

        {/* ── Footer CTA ──────────────────────────────────────────────────── */}
        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--k-border)] pt-4 text-[11px] print:border-slate-300">
          <span className="text-[var(--k-muted)] print:text-slate-600">
            Questions or custom enterprise scope? WhatsApp Desk:{' '}
            <strong className="text-[var(--k-text)] print:text-black">+27 62 350 6594</strong> · Gqeberha, Eastern Cape
          </span>
          <a
            href={PILOT_LINK}
            target="_blank"
            rel="noopener noreferrer"
            className="k-panel flex items-center gap-2 border-[var(--k-cyan)] px-4 py-2 font-bold text-[var(--k-cyan)] transition-colors hover:bg-[var(--k-cyan-t)] print:hidden"
          >
            <MessageCircle className="h-4 w-4" aria-hidden /> ACTIVATE PILOT ON WHATSAPP
          </a>
        </div>
      </section>

      <p className="font-mono text-[10px] text-[var(--k-muted)] print:hidden">
        Document of record: VVU_RATE_CARD.md (VVU-AGMT-2026-V1) · Prices of record: WHITEPAPER.md §6 + Part A ladder above · Never invent a price.
      </p>
    </div>
  )
}
