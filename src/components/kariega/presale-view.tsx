'use client'

// ============================================================================
// KARIEGA · Pre-Sale One-Pager — the customer-facing quick view.
//
// The 1-page version of WHITEPAPER.md: prices + Kariega V2 proof + QR.
// Customers don't have to read the full whitepaper to buy.
//
// PRICES OF RECORD: WHITEPAPER.md §6. Never invent a price here.
// Products: VVU Telemetry (water/farm/factory/software) + VVU Net (WiFi).
// ============================================================================

import { QrCode, MessageCircle, ShieldCheck, Wifi, Droplets, Factory, Server, Home, Users, ScrollText } from 'lucide-react'
import { SectionTitle } from './shared'
import { useCommandCenter } from '@/store/command-center'
import { VvuBox3D } from './vvu-box-3d'

const POOLS_LINK =
  'https://wa.me/27623506594?text=' +
  encodeURIComponent('Ubuntu Pools waiting list — add me (stokvel model). Name + location + what my pool wants to run (WiFi / water / farm / machine).')

const HARDWARE = [
  { item: 'Field Node (Ear)', price: 'R399', note: 'once-off, you own it' },
  { item: 'Host Dongle (Mouth)', price: 'R299', note: 'once-off, you own it' },
  { item: 'Bundle — 1 Field + 1 Host', price: 'R649', note: 'once-off, you own it', strong: true },
]

const TIERS = [
  { tier: 'Starter', price: 'R99/mo', annual: 'R990/yr', for: '1 Field + 1 Host, WhatsApp alerts, daily summary' },
  { tier: 'Farm', price: 'R199/mo', annual: 'R1,990/yr', for: '1–3 Field Nodes, cattle / soil / sprinkler, CCTV snapshot link' },
  { tier: 'DevOps / Software', price: 'R299/mo', annual: 'R2,990/yr', for: '1–5 Software Nodes, Discord agent, verified restart log' },
  { tier: 'Factory / Isuzu', price: 'R499/mo', annual: 'R4,990/yr', for: '1–5 Field Nodes, Telegram agent, MMR audit log' },
  { tier: 'VVU Net', price: 'R199/mo', annual: 'R1,990/yr', for: 'WiFi extender + VPN + WhatsApp controls, speed proof, guest codes', strong: true },
  { tier: 'FibreTime Voucher', price: 'R5/day', annual: '—', for: '1 day of VVU Net WiFi — pay-as-you-go, 16-digit code on the Board 2 keypad, no contract, no bank account' },
]

const KARIEGA = [
  { label: 'Detection threshold', value: '6.1449' },
  { label: 'Held-out false positives', value: '0 / 30' },
  { label: 'System tests passed', value: '13 / 13' },
]

const COMMANDS = {
  telemetry: ['STATUS', 'WHERE ARE MY CATTLE?', 'SOIL?', 'MACHINE?', 'UPTIME?'],
  net: ['SPEED', 'WHO', 'BOOST', 'GUEST 1H', 'BLOCK TIKTOK', 'KIDS OFF 9PM'],
}

function Chip({ children }: { children: string }) {
  return (
    <span className="rounded-full border border-[var(--k-border-hi)] bg-[var(--k-panel-hi)] px-2 py-0.5 font-mono text-[10px] text-[var(--k-cyan)] whitespace-nowrap">
      {children}
    </span>
  )
}

export function PreSaleView() {
  const setView = useCommandCenter((s) => s.setView)
  return (
    <div className="space-y-4">
      {/* Hero — the one-liner */}
      <section className="k-panel p-5 sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="max-w-2xl">
            <h1 className="text-lg font-bold tracking-wide text-[var(--k-text)] sm:text-xl">
              VVU — Signed Truth, Not Sensors
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-[var(--k-muted)]">
              Two boards, one agent — you text it on WhatsApp. Your phone number is the controls.
              No IT guy needed. <span className="text-[var(--k-cyan)]">Passive, read-only proof — we never control your machine, valve, or pump.</span>
            </p>
            <p className="mt-3 text-sm text-[var(--k-text)]">
              Internet slow? One board grabs WiFi, one boosts it. You text it to control it.
            </p>
          </div>
          <div className="k-panel flex shrink-0 flex-col items-center gap-2 border-[var(--k-border-hi)] p-3">
            <img src="/qr-wa.png" alt="WhatsApp QR — scan to start a pre-order chat with VVU" width={116} height={116} className="rounded-md" />
            <p className="font-mono text-[10px] text-[var(--k-muted)]">SCAN TO START · wa.me/27623506594</p>
          </div>
        </div>
      </section>

      {/* Two products, one system */}
      <section className="k-panel p-5 sm:p-6">
        <SectionTitle>Two Products, One System</SectionTitle>
        <div className="mt-3 grid gap-4 md:grid-cols-2">
          <div className="k-panel border-[var(--k-border-hi)] p-4">
            <h3 className="flex items-center gap-2 text-sm font-bold text-[var(--k-text)]">
              <Droplets className="h-4 w-4 text-[var(--k-cyan)]" aria-hidden /> VVU Telemetry
            </h3>
            <p className="mt-2 text-[13px] leading-relaxed text-[var(--k-muted)]">
              Water / farm / factory / software. Did the tank fill? Did the machine stop? Is the server up?
              Agent replies with signed proof: PASS / SUSPECT / SENSOR_ABSENT + timestamp + hash.
            </p>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {COMMANDS.telemetry.map((c) => <Chip key={c}>{c}</Chip>)}
            </div>
            <p className="mt-3 flex items-center gap-1.5 font-mono text-[10px] text-[var(--k-muted)]">
              <Factory className="h-3 w-3" aria-hidden /> Isuzu · <Droplets className="h-3 w-3" aria-hidden /> Water · <Server className="h-3 w-3" aria-hidden /> DevOps
            </p>
          </div>
          <div className="k-panel border-[var(--k-border-hi)] p-4">
            <h3 className="flex items-center gap-2 text-sm font-bold text-[var(--k-text)]">
              <Wifi className="h-4 w-4 text-[var(--k-cyan)]" aria-hidden /> VVU Net
            </h3>
            <p className="mt-2 text-[13px] leading-relaxed text-[var(--k-muted)]">
              WiFi / house / shop / school. Board 1 grabs fibre / LTE / public WiFi. Board 2 becomes your
              private WiFi + VPN + Agent. Public WiFi mode: 1 voucher, shared safely to the whole house.
              No budget? <span className="text-[var(--k-text)]">FibreTime voucher — R5 buys 1 day.</span> Cash buys
              WiFi, like airtime — no contract, no bank account.
            </p>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {COMMANDS.net.map((c) => <Chip key={c}>{c}</Chip>)}
            </div>
            <p className="mt-3 flex items-center gap-1.5 font-mono text-[10px] text-[var(--k-muted)]">
              <Home className="h-3 w-3" aria-hidden /> House · spaza · classroom · taxi rank
            </p>
          </div>
        </div>
      </section>

      {/* VVU Box v1 — the single-enclosure product, turning in 3D */}
      <VvuBox3D />

      {/* Prices */}
      <section className="k-panel p-5 sm:p-6">
        <SectionTitle>Prices — Real Prices, Never Invented</SectionTitle>
        <div className="mt-3 grid gap-4 lg:grid-cols-3">
          <div className="lg:col-span-1">
            <h4 className="font-mono text-[11px] tracking-wide text-[var(--k-muted)] uppercase">Hardware — once-off, you own it</h4>
            <ul className="mt-2 space-y-1.5">
              {HARDWARE.map((h) => (
                <li key={h.item} className={`flex items-baseline justify-between gap-2 border-b border-dashed border-[var(--k-border)] pb-1.5 text-[13px] ${h.strong ? 'text-[var(--k-text)]' : 'text-[var(--k-muted)]'}`}>
                  <span>{h.item}</span>
                  <span className={`font-mono font-bold whitespace-nowrap ${h.strong ? 'text-[var(--k-cyan)]' : 'text-[var(--k-text)]'}`}>{h.price}</span>
                </li>
              ))}
            </ul>
            <p className="mt-2 text-[11px] text-[var(--k-muted)]">Hardware is yours. No rental. If it breaks, replace the box.</p>
          </div>
          <div className="lg:col-span-2">
            <h4 className="font-mono text-[11px] tracking-wide text-[var(--k-muted)] uppercase">Subscription — hosting + agent + ledger</h4>
            <div className="mt-2 overflow-x-auto">
              <table className="w-full border-collapse text-[13px]">
                <thead>
                  <tr className="border-b border-[var(--k-border-hi)] text-left font-mono text-[10px] tracking-wide text-[var(--k-muted)] uppercase">
                    <th className="py-1.5 pr-2">Tier</th>
                    <th className="py-1.5 pr-2">Monthly</th>
                    <th className="py-1.5 pr-2">Annual (pay 10, get 12)</th>
                    <th className="py-1.5">For</th>
                  </tr>
                </thead>
                <tbody>
                  {TIERS.map((t) => (
                    <tr key={t.tier} className={`border-b border-dashed border-[var(--k-border)] ${t.strong ? 'text-[var(--k-text)]' : 'text-[var(--k-muted)]'}`}>
                      <td className={`py-2 pr-2 font-semibold whitespace-nowrap ${t.strong ? 'text-[var(--k-cyan)]' : ''}`}>{t.tier}</td>
                      <td className="py-2 pr-2 font-mono font-bold whitespace-nowrap">{t.price}</td>
                      <td className="py-2 pr-2 font-mono whitespace-nowrap">{t.annual}</td>
                      <td className="py-2">{t.for}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
        <div className="mt-4 k-panel border-[var(--k-cyan)]/40 p-3">
          <p className="text-[13px] text-[var(--k-text)]">
            <span className="font-mono font-bold text-[var(--k-cyan)]">90-Day Shadow Pilot — R1,499 fixed.</span>{' '}
            1 Bundle (R649 value) + 3 months hosting (up to R499 × 3 value) + install + WhatsApp agent setup.
            After 90 days: hardware is yours, subscription drops to normal monthly — or return the bundle and pay R0 more.
          </p>
          <p className="mt-1.5 text-[11px] text-[var(--k-muted)]">
            Passive, read-only tap only · POPIA / MNDA signed before install · pilot payment: bank transfer only, receipted under WORM chain.
          </p>
          <button
            onClick={() => setView('ratecard')}
            className="k-panel mt-3 inline-flex items-center gap-2 border-[var(--k-border-hi)] px-3 py-2 font-mono text-[11px] font-bold text-[var(--k-text)] transition-colors hover:border-[var(--k-cyan)] hover:text-[var(--k-cyan)]"
          >
            <ScrollText className="h-3.5 w-3.5" aria-hidden /> VIEW THE RATE CARD &amp; FLEET LEASE AGREEMENT (VVU-AGMT-2026-V1)
          </button>
        </div>
      </section>

      {/* Kariega V2 proof */}
      <section className="k-panel p-5 sm:p-6">
        <SectionTitle>Kariega V2 — Proven, Not Promised</SectionTitle>
        <div className="mt-3 grid gap-3 sm:grid-cols-3">
          {KARIEGA.map((k) => (
            <div key={k.label} className="k-panel border-[var(--k-border-hi)] p-4 text-center">
              <p className="font-mono text-2xl font-bold text-[var(--k-cyan)]">{k.value}</p>
              <p className="mt-1 text-[11px] text-[var(--k-muted)]">{k.label}</p>
            </div>
          ))}
        </div>
        <p className="mt-3 flex items-start gap-2 text-[12px] leading-relaxed text-[var(--k-muted)]">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[var(--k-cyan)]" aria-hidden />
          Threshold 6.1449, tested on 30 cases it had never seen — zero false alarms, 13/13 system tests passed.
          Every reading is signed and written to a WORM ledger: hash-chained, cannot be edited. Tamper = SUSPECT, never PASS.
        </p>
      </section>

      {/* Ubuntu Pools — the stokvel waiting list */}
      <section className="k-panel p-5 sm:p-6">
        <SectionTitle>Ubuntu Pools — Join The Waiting List</SectionTitle>
        <div className="mt-3 flex flex-col gap-4 sm:flex-row sm:items-center">
          <div className="k-panel flex shrink-0 flex-col items-center gap-2 border-[var(--k-border-hi)] p-3">
            <img src="/qr-pools.png" alt="WhatsApp QR — scan to join the Ubuntu Pools waiting list" width={116} height={116} className="rounded-md" />
            <p className="font-mono text-[10px] text-[var(--k-muted)]">SCAN TO JOIN · Ubuntu Pools</p>
          </div>
          <div className="max-w-2xl">
            <h3 className="flex items-center gap-2 text-sm font-bold text-[var(--k-text)]">
              <Users className="h-4 w-4 text-[var(--k-cyan)]" aria-hidden /> A community pool buys what one family can't afford.
            </h3>
            <p className="mt-2 text-[13px] leading-relaxed text-[var(--k-muted)]">
              Ubuntu Pools is the stokvel model for VVU: the pool saves together, buys the two-board kit once, and members share the
              signed proof — one pool, one WhatsApp agent, every member sees the truth. Water committee, burial society, school SGB,
              spaza block, taxi association — the pool is the customer.
            </p>
            <p className="mt-2 text-[13px] text-[var(--k-text)]">
              Waiting list is open now. Scan the QR or tap below — send your <span className="text-[var(--k-cyan)]">name + location + what your pool wants to run</span> (WiFi / water / farm / machine).
            </p>
            <a
              href={POOLS_LINK}
              target="_blank"
              rel="noopener noreferrer"
              className="k-panel mt-3 inline-flex items-center gap-2 border-[var(--k-cyan)] px-4 py-2.5 text-[13px] font-bold text-[var(--k-cyan)] transition-colors hover:bg-[var(--k-cyan-t)]"
            >
              <Users className="h-4 w-4" aria-hidden /> Join Ubuntu Pools Waiting List
            </a>
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="k-panel p-5 sm:p-6">
        <div className="flex flex-col items-start justify-between gap-3 sm:flex-row sm:items-center">
          <div>
            <h3 className="flex items-center gap-2 text-sm font-bold text-[var(--k-text)]">
              <MessageCircle className="h-4 w-4 text-[var(--k-cyan)]" aria-hidden /> Book the 90-day pilot
            </h3>
            <p className="mt-1 text-[13px] text-[var(--k-muted)]">
              Send <span className="text-[var(--k-text)]">Name + Location + what you want to monitor</span> (water / farm / machine / WiFi / software) on WhatsApp.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <a
              href="https://wa.me/27623506594"
              target="_blank"
              rel="noopener noreferrer"
              className="k-panel flex items-center gap-2 border-[var(--k-cyan)] px-4 py-2.5 text-[13px] font-bold text-[var(--k-cyan)] transition-colors hover:bg-[var(--k-cyan-t)]"
            >
              <QrCode className="h-4 w-4" aria-hidden /> 1:1 — +27 62 350 6594
            </a>
            <a
              href="https://chat.whatsapp.com/HcncFfDYrWb3G2ZiBx8BYL"
              target="_blank"
              rel="noopener noreferrer"
              className="k-panel flex items-center gap-2 border-[var(--k-border-hi)] px-4 py-2.5 text-[13px] font-bold text-[var(--k-text)] transition-colors hover:border-[var(--k-cyan)] hover:text-[var(--k-cyan)]"
            >
              Join Preorder Pilot Group
            </a>
          </div>
        </div>
        <p className="mt-3 font-mono text-[10px] text-[var(--k-muted)]">
          X: @divhVVU · Instagram: @mino_enchilotto · Discord: divhanimajokwenictrl_21197 · LinkedIn: Divhani Majokweni · Prices of record: WHITEPAPER.md §6
        </p>
      </section>
    </div>
  )
}
