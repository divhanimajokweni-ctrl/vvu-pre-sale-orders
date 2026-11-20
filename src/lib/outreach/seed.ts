// ============================================================================
// OUTREACH · seed — real field-researched SA industrial contacts
// (Server only. Data embedded from the business-operations upload:
//  users.json + outreach_table.md — never read /tmp at runtime.)
// ============================================================================

import { db } from '@/lib/db'

interface SeedContact {
  company: string
  name: string
  title: string
  email: string | null
  emailConfidence: string
}

const SEED_CONTACTS: SeedContact[] = [
  { company: 'BMW Group South Africa', name: 'Tim Abbott', title: 'Managing Director, BMW South Africa (Pty) Ltd', email: null, emailConfidence: 'unverified' },
  { company: 'BMW Group South Africa', name: 'P J van Binsbergen', title: 'Chairman & CEO, BMW (South Africa) (Pty) Ltd', email: null, emailConfidence: 'published' },
  { company: 'Isuzu Motors South Africa', name: 'Billy Tom', title: 'CEO and Managing Director, Isuzu Motors South Africa', email: null, emailConfidence: 'published' },
  { company: 'Volkswagen Group Africa', name: 'Christiane Zorn', title: 'Chairperson and Managing Director, Volkswagen Group Africa', email: null, emailConfidence: 'published' },
  { company: 'Volkswagen Group Africa', name: 'Martina Biene', title: 'Chairperson and Managing Director (outgoing), Volkswagen Group Africa', email: null, emailConfidence: 'published' },
  { company: 'Toyota South Africa Motors', name: 'Andrew Kirby', title: 'President and Chief Executive Officer, Toyota South Africa Motors (Pty) Ltd', email: null, emailConfidence: 'published' },
  { company: 'Ford Motor Company of Southern Africa', name: 'Marcos S. Oliveira', title: 'Chief Executive Officer and Group Managing Director, Ford Motor Company of Southern Africa', email: null, emailConfidence: 'published' },
  { company: 'Ford Motor Company of Southern Africa', name: 'Neale Hill', title: 'President, Ford Africa; Member of the Board of Directors, Ford Motor Company of Southern Africa', email: null, emailConfidence: 'published' },
  { company: 'Kumba Iron Ore Sishen Mine', name: 'Ras', title: 'General Manager, Sishen Iron Ore Company (Kumba Iron Ore)', email: null, emailConfidence: 'unverified' },
  { company: 'Kumba Iron Ore Sishen Mine', name: 'Vincent Uren', title: 'Senior Vice President (CA(SA), CTA, ICMA), Anglo American / Kumba Iron Ore', email: null, emailConfidence: 'unverified' },
  { company: 'De Beers Venetia Mine', name: 'Ntokozo Ngema', title: 'Senior General Manager, De Beers Venetia Mine', email: null, emailConfidence: 'unverified' },
  { company: 'De Beers Venetia Mine', name: 'Benford Mokoatle', title: 'General Manager, De Beers Venetia Mine', email: null, emailConfidence: 'unverified' },
  { company: 'Garmin Southern Africa', name: 'Jennifer Van Niekerk', title: 'Managing Director, Garmin Sub Saharan Africa', email: null, emailConfidence: 'published' },
]

/** Buyer intelligence per company (from outreach_table.md — field research). */
export const BUYER_NOTES: Record<string, { why: string; touch: string }> = {
  'BMW Group South Africa': {
    why: 'Plant efficiency, quality, CAPEX for automation/IoT at Rosslyn plant; board-level sign-off on strategic automation investments.',
    touch: 'Email 3-line value prop referencing Rosslyn plant operations; LinkedIn InMail for the MD.',
  },
  'Isuzu Motors South Africa': {
    why: 'Plant throughput, supplier quality, continuous improvement, CAPEX.',
    touch: 'Email ROI angle (downtime reduction); LinkedIn InMail on production goals.',
  },
  'Volkswagen Group Africa': {
    why: 'MES, IIoT, data analytics digital roadmap; budget for transformation; transition period openness to new vendors.',
    touch: 'LinkedIn InMail: peer benchmark + 10-min call; email: technical whitepaper.',
  },
  'Toyota South Africa Motors': {
    why: 'Supplier performance, logistics, lean/TPM initiatives; lean budget holder.',
    touch: 'Email: lean operations case study + cost-of-inefficiency snapshot; follow-up call.',
  },
  'Ford Motor Company of Southern Africa': {
    why: 'Vehicle telematics, connected features, IT infrastructure; CAPEX; board-level influence on manufacturing & IT strategy.',
    touch: 'Email: connected vehicle architecture overview + integration guide; LinkedIn referencing Ford Africa strategy.',
  },
  'Kumba Iron Ore Sishen Mine': {
    why: 'Mine digitization, predictive maintenance, OT/IT convergence; safety uptime; senior financial oversight.',
    touch: 'Email: mine digital transformation brief + predictive maintenance ROI and safety/uptime impact.',
  },
  'De Beers Venetia Mine': {
    why: 'Processing plant efficiency, equipment uptime, automation; CAPEX; equipment procurement.',
    touch: 'Email: processing plant uptime case study + maintenance ROI.',
  },
  'Garmin Southern Africa': {
    why: 'Distribution tech, inventory systems, customer platforms; digital retail.',
    touch: 'Email: distribution tech stack overview + implementation timeline.',
  },
}

/** Insert the seed contacts if the table is empty. Returns count inserted. */
export async function seedContactsIfEmpty(): Promise<number> {
  const rows = await db.$queryRaw<{ n: number }[]>`SELECT COUNT(*) AS n FROM OutreachContact`
  if ((rows[0]?.n ?? 0) > 0) return 0
  for (const c of SEED_CONTACTS) {
    await db.$executeRaw`INSERT INTO OutreachContact
      (id, company, name, title, email, emailConfidence, region, stage, notes, createdAt, updatedAt)
      VALUES (${crypto.randomUUID()}, ${c.company}, ${c.name}, ${c.title}, ${c.email}, ${c.emailConfidence}, 'ZA', 'NEW', '', datetime('now'), datetime('now'))`
  }
  return SEED_CONTACTS.length
}
