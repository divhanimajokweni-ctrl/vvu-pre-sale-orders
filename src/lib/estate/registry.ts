"use client";

import {
  Radar,
  FileCog,
  Fingerprint,
  Boxes,
  Building2,
  ShieldCheck,
  Radio,
  Workflow,
  FileText,
  Briefcase,
  Scale,
  Milestone,
  type LucideIcon,
} from "lucide-react";
import type { ComponentType } from "react";

import MissionWorkspace from "@/components/estate/workspaces/mission";
import ContractWorkspace from "@/components/estate/workspaces/contract";
import EvidenceWorkspace from "@/components/estate/workspaces/evidence";
import TwinWorkspace from "@/components/estate/workspaces/twin";
import MetroWorkspace from "@/components/estate/workspaces/metro";
import SafegridWorkspace from "@/components/estate/workspaces/safegrid";
import FieldkitWorkspace from "@/components/estate/workspaces/fieldkit";
import OpsWorkspace from "@/components/estate/workspaces/ops";
import DocsWorkspace from "@/components/estate/workspaces/docs";
import CommercialWorkspace from "@/components/estate/workspaces/commercial";
import TrustWorkspace from "@/components/estate/workspaces/trust";
import KariegaWorkspace from "@/components/estate/workspaces/kariega";

export interface WorkspaceDef {
  key: string; // hash route segment, e.g. "evidence" -> #/evidence
  title: string;
  short: string;
  icon: LucideIcon;
  group: "COMMAND" | "GROUND TRUTH" | "FIELD" | "ESTATE";
  shortcut?: string; // Ctrl+<digit>
  description: string;
  component: ComponentType;
}

export const WORKSPACES: WorkspaceDef[] = [
  {
    key: "mission",
    title: "Mission Control",
    short: "MISSION",
    icon: Radar,
    group: "COMMAND",
    shortcut: "1",
    description: "Estate-wide briefing, chain health, live ledger pulse",
    component: MissionWorkspace,
  },
  {
    key: "contract",
    title: "Edge Data Contract",
    short: "CONTRACT",
    icon: FileCog,
    group: "COMMAND",
    description: "Phase 0 gate: vvu.edge-event v1 schema, validator, golden vectors",
    component: ContractWorkspace,
  },
  {
    key: "evidence",
    title: "Evidence Ledger",
    short: "EVIDENCE",
    icon: Fingerprint,
    group: "GROUND TRUTH",
    shortcut: "2",
    description: "Capture, extract, gap-review, provenance, audit export",
    component: EvidenceWorkspace,
  },
  {
    key: "twin",
    title: "Sovereign Twin",
    short: "TWIN",
    icon: Boxes,
    group: "GROUND TRUTH",
    shortcut: "3",
    description: "Gqeberha 3D precinct extrusion engine (reference model)",
    component: TwinWorkspace,
  },
  {
    key: "metro",
    title: "Metro Massing",
    short: "METRO",
    icon: Building2,
    group: "GROUND TRUTH",
    shortcut: "4",
    description: "Struandale corridor massing, runoff coefficients, cadastre",
    component: MetroWorkspace,
  },
  {
    key: "safegrid",
    title: "SafeGrid Defense",
    short: "SAFEGRID",
    icon: ShieldCheck,
    group: "FIELD",
    shortcut: "5",
    description: "Acoustic press telemetry + perimeter tripwire monitors",
    component: SafegridWorkspace,
  },
  {
    key: "fieldkit",
    title: "FieldKit",
    short: "FIELDKIT",
    icon: Radio,
    group: "FIELD",
    shortcut: "6",
    description: "Edge node onboarding, ingest key, store-and-forward quickstart",
    component: FieldkitWorkspace,
  },
  {
    key: "ops",
    title: "Ops Sweep",
    short: "OPS",
    icon: Workflow,
    group: "FIELD",
    shortcut: "7",
    description: "Evidence workflow lifecycle + remediation queue",
    component: OpsWorkspace,
  },
  {
    key: "docs",
    title: "Estate Docs",
    short: "DOCS",
    icon: FileText,
    group: "ESTATE",
    shortcut: "8",
    description: "Edge daemon guide, audit schema v1, doctrine",
    component: DocsWorkspace,
  },
  {
    key: "commercial",
    title: "Commercial",
    short: "COMMERCIAL",
    icon: Briefcase,
    group: "ESTATE",
    shortcut: "9",
    description: "Gqeberha leave-behind, BOM, zero-capex pilot structure",
    component: CommercialWorkspace,
  },
  {
    key: "kariega",
    title: "Kariega Transfer",
    short: "KARIEGA",
    icon: Milestone,
    group: "ESTATE",
    description: "Kariega value map — N_ind, 11-step ledger, MMR proofs, RFC 8785, fail-closed",
    component: KariegaWorkspace,
  },
  {
    key: "trust",
    title: "Trust & Governance",
    short: "TRUST",
    icon: Scale,
    group: "ESTATE",
    shortcut: "0",
    description: "POPIA / ISO 27037 compliance matrix, doctrine gates",
    component: TrustWorkspace,
  },
];

export function parseHash(hash: string): string {
  const m = hash.replace(/^#\/?/, "").split(/[/?]/)[0];
  const found = WORKSPACES.find((w) => w.key === m);
  return found ? found.key : "mission";
}

export function buildHash(key: string): string {
  return `#/${key}`;
}
