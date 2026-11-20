# business logic101

## Kariega Command Center — Business Logic & Technical Specification

**Status:** Production-Grade Design Specification  
**Subject:** Kariega Command Center — an Operating System for Business  
**Philosophy:** Zero-trust, state-driven, WORM-ledger backed, Trust Gate progression  
**Ethos:** VVU (visible verification builds trust)

---

## 1. Executive Summary

The Kariega Command Center is not a dashboard in the conventional sense. It is a **Complex Enterprise System** — an Operating System for a Business. Every user interaction is a state transition. Every button click appends to the WORM (Write Once Read Many) ledger. Every widget respects the `isSimulation` flag. The user journey is gated by the Constitution of Kariega through a strict Trust Gate progression (3A, 3B, 3C) until the terminal control state `STEADY_STATE_LOCKED` is reached.

The system operates across three layers:

| Layer | Responsibility |
|-------|----------------|
| **State Machine** | Boot sequence, system status, user role, trust gates, WORM head hash |
| **Data Contracts** | Node records, payment webhooks, integration statuses, MLOps health |
| **Behavioral Logic** | WORM Doctrine, Simulation vs. Live Reality, Fail-Closed Protocol |

---

## 2. System State Machine (FSM)

### 2.1 Boot Sequence States

```
BOOTING → CONNECTING → SYNCING → READY
```

| State | Meaning | UI Behavior |
|-------|---------|-------------|
| `BOOTING` | Auth check in progress | Terminal Boot Log streams handshake |
| `CONNECTING` | WORM + Edge + VLM handshake | Terminal Boot Log continues |
| `SYNCING` | Data synchronization | Terminal Boot Log continues |
| `READY` | System operational | Full dashboard renders |

### 2.2 System Statuses

```typescript
type SystemStatus =
  | 'BOOTING'
  | 'STEADY_STATE'
  | 'STEADY_STATE_LOCKED'
  | 'FAIL_CLOSED'
  | 'DEGRADED';
```

### 2.3 User Roles

| Role | Label | Privileges |
|------|-------|------------|
| `FOUNDER_CLASS_A` | Class A (Founder/CEO) | Full access. Toggle `SIMULATION_MODE`. Edit MOI Voting Algebra weights. Trigger FAIL_CLOSED override via TOTP. |
| `TRUST_CLASS_B` | Class B (Trust/ESD) | Read-only MRR/Financials and Trust Gates. No live security feeds. No WORM log edits. |
| `PUBLIC_VIEW` / `OPERATOR` | Operator (Security/MLOps) | Drag/drop camera feeds. Edit MLOps pipeline nodes. Financial and MOI data hidden from DOM. |

### 2.4 Trust Gate States

```typescript
type TrustGateStatus = 'LOCKED' | 'PENDING' | 'CERTIFIED';

interface TrustGates {
  '3A': TrustGateStatus; // Identity & First R5k Invoice
  '3B': TrustGateStatus; // R50k MRR
  '3C': TrustGateStatus; // Telemetry / 3 Nodes at Steady State
}
```

### 2.5 Global Store Shape (Zustand / Redux)

```typescript
interface KariegaState {
  systemStatus: SystemStatus;
  isSimulation: boolean;
  userRole: UserRole;
  trustGates: TrustGates;
  wormHeadHash: string;

  setSystemStatus: (status: SystemStatus) => void;
  appendWormEvent: (event: string) => Promise<void>;
}
```

---

## 3. Boot Sequence (System Initialization)

When a user logs in, the system must **not** display `0` or `null`. It transitions through a visible initialization state to build trust per the VVU ethos.

### 3.1 State Flow

`BOOTING → CONNECTING → SYNCING → READY`

### 3.2 UI/UX

- **No standard spinner.**
- Use a **Terminal Boot Log** (monospaced text) that streams the actual connection handshake.

### 3.3 Boot Process

| Step | Log Entry | Result |
|------|-----------|--------|
| 1 | Auth Check: Verify JWT/TOTP | `[AUTH] VERIFIED` |
| 2 | WORM Sync: Verifying SHA-256 hash chain | `[SYS] Verifying SHA-256 hash chain... [VALID]` |
| 3 | Edge Connection: Connecting to Gqeberha Edge Nodes | `[NET] Connecting to Gqeberha Edge Nodes... [3/3 ONLINE]` |
| 4 | VLM Initialization: Loading YOLO V8 Nano & LLaVA | `[AI] Loading YOLO V8 Nano & LLaVA... [READY]` |

### 3.4 Graceful Degradation

If the VLM is down:
- Boot log stops at `[AI] DEGRADED`.
- UI renders normally.
- **"Live Context" widgets are disabled.**

---

## 4. Empty State (Day 0: New Account)

State: `IS_EMPTY = true`

The dashboard acts as an **Onboarding Funnel**, not a blank canvas. Data visualizations are replaced with **Call to Action (CTA) Blocks**.

| Widget | Empty State Rendering | CTA |
|--------|----------------------|-----|
| GIS / Spatial Map | Wireframe globe | "Upload CAD or connect OpenFreeMap to initialize Spatial Twin." |
| Camera Feeds | Camera icon | "Connect RTSP Stream or Run Edge Simulation." |
| MRR / Financials | Capability Dossier prompt | "Complete Operator Profile to generate your first Capability Statement." |

---

## 5. Onboarding Pipeline — The "Kariega Protocol"

The dashboard guides the user through the Constitution via **Trust Gates (3A, 3B, 3C)**.

### Phase 1: Identity (Gate 3A Prep)
- User inputs: CIPC Reg Number, B-BBEE Level, VAT status.
- Dashboard fetches from **ProofBridge API** to auto-verify.
- If verified, UI unlocks the **Compliance** module.

### Phase 2: Evidence (Gate 3A)
- User uploads: "Pilot Invoice" and "Proof of Payment".
- Drag-and-drop file uploader.
- On upload, system creates a WORM event `INVOICE_VERIFIED` and updates Trust Gate 3A progress bar.

### Phase 3: Telemetry (Gate 3C)
- User spins up 3 physical or simulated nodes.
- Live countdown: `71.9h / 72.0h`.
- If a node drops below `STEADY_STATE`, the timer resets.

---

## 6. Constitution of Kariega (Immutable Business Rules)

### Rule 1: The WORM Doctrine (Immutability)
- **No DELETE button anywhere in the UI.**
- Removal actions = "Retire" or "Archive" only.
- UI sends only **POST** requests to append to the ledger. Never DELETE.
- UI renders state as of the latest WORM hash.

### Rule 2: Simulation vs. Live Reality
- System must never deceive the user.
- Synthetic data (e.g., Hazen-Williams model) → UI displays **[SIMULATION MODE] badge**.
- `SystemModeContext` sets `isSimulation: boolean`.
- CSS conditionally renders an **amber border and badge** on all widgets when `true`.

### Rule 3: The Fail-Closed Protocol
- If **APU Temp > 85°C** or **Churn > 40%**, the system locks.
- API returns `{ status: "FAIL_CLOSED" }`.
- UI triggers full-screen red overlay:
  > "System Locked: Thermal/Financial threshold breached. Preserving POPIA compliance."
- Only **CEO (Class A)** can unlock via TOTP.

---

## 7. Core Developer Architecture (React / Next.js)

### 7.1 State Management
Global store for FSM and user role (Zustand or Redux). See Section 2.5.

### 7.2 Data Fetching

| Data Type | Transport | Polling / Interval |
|-----------|-----------|-------------------|
| Sentinel AI camera feeds (bounding boxes) | WebSocket (Socket.io) | < 50ms latency, event-driven |
| GIS spatial data | React Query / SWR | `refetchInterval` |
| Financial MRR | React Query / SWR | `refetchInterval` |
| MLOps Health | React Query / SWR | 5000ms |

**MLOps Health Hook Example:**

```typescript
const useMLOpsHealth = () => {
  return useQuery({
    queryKey: ['mlops-health'],
    queryFn: () => fetch('/api/v1/mlops/health').then(res => res.json()),
    refetchInterval: 5000,
    placeholderData: { status: 'PROBING' },
  });
};
```

### 7.3 Component Hierarchy

```
<AppLayout>
  <GlobalHeader>        (FSM State, WORM Ticker, Simulation Toggle)
  <SidebarNavigation>  (Conditionally rendered based on userRole)
  <MainGrid>
    <OnboardingFunnel gates={trustGates} />           // if is_empty
    <SentinelAIWidget feed={wsData} />
    <SpatialTwinWidget mapData={gisData} />
    <MOIAlgebraWidget votes={votingData} />
    <MLOpsPipelineWidget health={healthData} />
  </MainGrid>
</AppLayout>
```

### 7.4 Widget States (Mandatory per Widget)

Every widget must implement four distinct states:

1. **Loading** — `<SkeletonLoader />` (shimmer effect).
2. **Empty** — `<EmptyState icon="camera-off" cta="Connect Camera" />`.
3. **Error** — `<ErrorState code="503" message="Edge node unreachable" retry={refetch} />`.
4. **Success** — Render actual data (e.g., YOLO bounding boxes).

---

## 8. Operational Data Grid — The "Spreadsheet Narrative"

The Data Grid is not a separate page; it is a **view toggle** in the top right: `[ Widget View ] | [ Spreadsheet View ]`.

- **Widget View**: Passive monitoring (cameras, 3D map, WORM ticker).
- **Spreadsheet View**: Active management (Sales, Ops use cases).

### 8.1 Data Contract — KariegaNodeRecord

```typescript
interface KariegaNodeRecord {
  id: string;
  wormHash: string;       // Pinned Column (Immutable)
  nodeName: string;
  status: 'STEADY_STATE' | 'FAIL_CLOSED' | 'DEGRADED';
  mrrContribution: number;
  consentBasis: 'OPT_IN' | 'EXISTING_CUSTOMER' | 'NONE';
  lastTelemetry: string;
}
```

### 8.2 Grid Features

| Feature | Implementation |
|---------|---------------|
| Drag & Drop Columns | Users reorder columns (e.g., Security Admin: CAM_ID, CONFIDENCE; Finance Admin: MRR, CHURN) |
| Row Selection & Bulk Actions | Checkboxes + bulk actions: "Send Pilot Email," "Archive Nodes," "Export CSV to WORM" |
| Inline Editing | Double-click cell → input field. On save: optimistic UI + API PATCH + WORM event `PROFILE_UPDATED` |
| Column Pinning | `wormHash` / Record ID pinned left (never scrolls off-screen) |
| View Presets | Saved layouts: `[ Default View ] \| [ Security Audit View ] \| [ Financial MRR View ]` |

### 8.3 RBAC Matrix for Columns

| Column | Class A | Class B | Operator |
|--------|---------|---------|----------|
| WORM Hash | Visible | Visible | Visible |
| Node Name | Visible | Visible | Visible |
| FSM Status | Visible | Visible | Visible |
| MRR (ZAR) | Visible | Read-only | **Hidden from DOM** |
| Consent Basis | Visible | Hidden | Hidden |

### 8.4 Layout Customization

- CSS Grid layout engine (e.g., `react-grid-layout`).
- Users drag entire widgets (e.g., move "Trust Gates" above "MLOps").
- Layout saved to user profile.

---

## 9. Accessibility (a11y) & Inclusive Design

### 9.1 Keyboard-First Navigation
- Tab to navigate cells.
- Space or Enter to edit a cell.
- Alt + Arrow Keys to reorder rows/columns.
- Every drag/drop action has a keyboard equivalent.
- Command Palette: `Cmd + K` / `Ctrl + K`.

### 9.2 ARIA Live Regions
- WORM ledger ticker and VLM Context Feed wrapped in `aria-live="polite"`.
- Toggle provided: **[ 🔇 Mute Live Feed ]**.

### 9.3 Visual Modes

| Mode | Description |
|------|-------------|
| **Cyberpunk Mode** (Default) | Dark mode, high neon contrast, scanlines |
| **High Contrast Mode** | Pure black background, pure white text, stark borders |
| **Focus Mode** | Dims all widgets except the one being interacted with |
| **Motion Reduction** | Toggles off pulsing dots, scanlines, live ticker scrolling (respects `prefers-reduced-motion`) |

---

## 10. Integration Hub

### 10.1 Financial Rails (Stitch & Paystack)

**Inbound Webhook Flow:**

1. User clicks "Pay Pilot Invoice" in dashboard.
2. Paystack / Stitch processes payment.
3. Provider fires POST webhook to `https://api.vvu.co.za/webhooks/payments`.
4. Backend verifies **HMAC SHA-512 signature** using provider secret key.
5. **Idempotency:** Check `event_id` against WORM ledger to prevent double-counting MRR on duplicated webhooks.
6. State Change: Append `PAYMENT_SUCCESS` to WORM → React Dashboard updates Trust Gate 3A progress bar to 100%.

**Payload Contract (Paystack):**

```json
{
  "event": "charge.success",
  "data": {
    "id": "pay_12345abcde",
    "amount": 500000,
    "currency": "ZAR",
    "customer": { "email": "ops@buffelsdraai.coop" },
    "metadata": { "trust_gate": "3A", "node_id": "N01" }
  }
}
```

### 10.2 Messaging & Alerting

**WhatsApp Business API (Meta / Twilio):**
- VLM detects intruder → WhatsApp template to Security Manager.
- Use pre-approved templates (e.g., `alert_critical_security`).
- CIPC / B-BBEE verification alerts via ProofBridge.

**Discord Webhooks:**
- Internal DevOps / MLOps alerting.
- POST JSON payload with `content` or `embeds`.

**Discord Payload (Outbound):**

```json
{
  "username": "Kariega Sentinel",
  "embeds": [{
    "title": "⚠️ MLOps Pipeline Degraded",
    "color": 16776960,
    "fields": [
      { "name": "Model", "value": "llava-1.5-7b", "inline": true },
      { "name": "Status", "value": "QUEUE_BACKLOG (3)", "inline": true }
    ],
    "footer": { "text": "WORM Hash: d866ebca99..." }
  }]
}
```

### 10.3 OAuth 2.0 (Third-Party Access)

- Provider: Auth0, Clerk, or NextAuth.js.
- Scopes: `openid profile email`, `xero.read invoices`, `github.repo`.
- **Connect Flow:**
  1. Settings > Integrations > [Connect Xero].
  2. Popup (OAuth 2.0 Authorization Code Flow with PKCE).
  3. User grants permission. Redirect: `https://api.vvu.co.za/oauth/callback?code=xyz`.
  4. Backend exchanges code for `access_token` + `refresh_token`.
  5. Tokens encrypted at rest (AWS KMS), linked to `tenant_id`.

### 10.4 Integration Hub UI

```
[ SETTINGS > INTEGRATIONS ]

PAYMENTS (Gate 3A / 3B)
[ Paystack Logo ] Status: CONNECTED (Webhook: 200 OK) [Disconnect]
[ Stitch Logo ]   Status: CONNECTED (Webhook: 200 OK) [Disconnect]

MESSAGING & ALERTS
[ WhatsApp API ]  Status: PENDING_TEMPLATE_APPROVAL [Configure]
[ Discord ]       Webhook URL: https://discord.com/api/webhooks/... [Test Message]

ACCOUNTING & IDENTITY
[ Xero ]          Status: CONNECTED (Last sync: 2 mins ago) [Sync Now]
[ Google OAuth ]  Status: ACTIVE (Enforced for all Class A users)
```

- Each card fetches status from `/api/v1/integrations/status`.
- [Test Message] → POST to webhook → toast notification.
- Failed webhook → red alert: "Discord Webhook failed. Please update the URL."

### 10.5 Constitution Rule for Integrations

Every integration fire is a state transition:

```typescript
app.post('/webhooks/paystack', async (req, res) => {
  const signature = req.headers['x-paystack-signature'];

  // 1. Verify Security
  if (!verifyPaystackSignature(req.body, signature)) return res.status(401).send('Invalid');

  const event = req.body;

  // 2. Append to WORM (The Immutable Truth)
  const wormHash = await appendToWORM({
    type: 'INBOUND_PAYMENT',
    source: 'PAYSTACK',
    payload: event,
    timestamp: Date.now()
  });

  // 3. Update React Dashboard via WebSocket
  io.emit('system_event', {
    type: 'PAYMENT_RECEIVED',
    amount: event.data.amount,
    wormHash: wormHash
  });

  // 4. Trigger Trust Gate Logic
  if (event.data.metadata.trust_gate === '3A') {
     await unlockTrustGate('3A');
  }

  res.status(200).send('OK');
});
```

**Rules:**
- Idempotent (dedupe by `event_id` against WORM ledger).
- Secure (HMAC verification).
- Append cryptographically verifiable event to WORM ledger.

---

## 11. Developer Mandate Summary

You are building a **data-dense, zero-trust, state-driven application**. The dashboard is not just a view; it is a **verification engine**.

| Mandate | Requirement |
|---------|-------------|
| Every button click | Appends to WORM ledger |
| Every widget | Respects `isSimulation` flag |
| User journey | Strictly follows Trust Gate progression to `STEADY_STATE_LOCKED` |
| Data | Backed by immutable WORM ledger |
| UI | Four states per widget (Loading, Empty, Error, Success) |
| Accessibility | Keyboard-first, ARIA live regions, visual modes, motion reduction |
| Integrations | Idempotent, secure, WORM-appended |

**Terminal Control:** `STEADY_STATE_LOCKED` — the state in which the business operates under full constitutional governance.

---

*End of Report — business logic101*