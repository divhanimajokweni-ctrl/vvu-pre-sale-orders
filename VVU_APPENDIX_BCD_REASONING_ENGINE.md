# APPENDIX B+C+D — VVU REASONING ENGINE: FIELD, MODELS, WATER, SECURITY

*Venture Vision Ubuntu (VVU) — Kariega Epoch 1*
*Author of Record: Mihle Iviwe Majokweni, Director & CEO*
*Vaguely Vanity (Pty) Ltd t/a Venture Vision Ubuntu*
*Prices of Record: WHITEPAPER §6. 0% Debt / 100% Founder Ownership.*

*Core Law:* VVU never just alerts. Every alert must carry 4 numbers:
*How much? How fast? How long till disaster? How much money?*

> Monitoring says "leak" / "intrusion." Reasoning says "how long, how
> much, how much money, what we do first."

---

# PART B — MODEL JUSTIFICATION + FIELD THEORY

## B.1 The Gaussian — Why The Threshold Is Not Magic

*Figure B.1 — Gaussian Shell Proof*

Peel $e^{-(x^2+y^2)}$ into thin cylindrical shells. At radius $r$,
circumference $2\pi r$, height $e^{-r^2}$. Unroll one shell:

$$dA = 2\pi r\, e^{-r^2}\, dr$$

Sum all shells:

$$\int_0^{\infty} 2\pi r\, e^{-r^2}\, dr = \pi$$

But that double integral is the 1D integral squared:

$$\left( \int_{-\infty}^{\infty} e^{-x^2} dx \right)^2 = \pi \quad\Rightarrow\quad \int_{-\infty}^{\infty} e^{-x^2} dx = \sqrt{\pi}$$

Stopping shells at $r = 3.5$ gives $\pi(1 - e^{-12.25}) \approx 3.14158$.
The tail beyond 3.5 is less than 5 parts per million. Gaussian tails die
fast. This is why Kariega VAE V2 threshold **6.1449** is a principled tail
cutoff, not a tuned magic number.

*Validation:* Threshold 6.1449, frozen. Held-out false positives *0 / 30*.
System tests *13 / 13* green.

## B.2 Vector Operators — The Physics Between Field And Model

Let $p$ = pressure / threat scalar field, $\vec{v}$ = velocity / movement
vector field.

| Operator | Formula | VVU Meaning | VVU Feature |
|---|---|---|---|
| **Gradient** | $\nabla p = \frac{\partial p}{\partial x}\vec{x} + \frac{\partial p}{\partial y}\vec{y} + \frac{\partial p}{\partial z}\vec{z}$ | Steepest drop, points to leak / breach | `grad_p_mag`, `grad_p_dir` |
| **Divergence** | $\nabla \cdot \vec{v} = \frac{\partial v_x}{\partial x} + \frac{\partial v_y}{\partial y} + \frac{\partial v_z}{\partial z}$ | Source / sink. $\nabla \cdot \vec{v} < 0$ = fluid leaving = leak, or person entering = breach | `div_v` — primary leak / breach feature |
| **Curl** | $\nabla \times \vec{v} = \left(\frac{\partial v_z}{\partial y} - \frac{\partial v_y}{\partial z}\right)\vec{x} + \left(\frac{\partial v_x}{\partial z} - \frac{\partial v_z}{\partial x}\right)\vec{y} + \left(\frac{\partial v_y}{\partial x} - \frac{\partial v_x}{\partial y}\right)\vec{z}$ | Rotation / vorticity. Bearing wear, cavitation, or loitering / circling | `curl_v_mag` — bearing / loitering feature |
| **Laplacian** | $\nabla^2 p = \frac{\partial^2 p}{\partial x^2} + \frac{\partial^2 p}{\partial y^2} + \frac{\partial^2 p}{\partial z^2}$ | Diffusion. How pressure / threat spreads. $\nabla^2 p = \nabla \cdot (\nabla p)$ | `lap_p` — burst / coordinated breach feature |

*Cycle:* Scalar $p$ → Gradient → Vector $\vec{v}$ → Curl → Vector →
Divergence → Scalar. That loop is the field.

*Signatures:*
- *Leak / Breach:* $\nabla p$ spikes toward point + $\nabla \cdot \vec{v}$ strongly negative
- *Bearing wear / Loitering:* $|\nabla \times \vec{v}|$ rises, $\nabla \cdot \vec{v} \approx 0$
- *Burst / Coordinated breach:* $\nabla^2 p$ large negative, spreads to neighbours in next window

## B.3 Model Map — Why Each Model, And What It Must Beat

| Stage | Model | Tier | Role |
|---|---|---|---|
| Feature Shrink | Ridge / Lasso / Elastic Net | Often very useful | Kill collinear sensors, keep edge model light |
| Clustering | DBSCAN + K-Means | Often very useful | DBSCAN finds arbitrary leak / breach shapes, ignores noise |
| Baseline | XGBoost / Gradient Boosting | Use in almost every project | Auditable baseline. VAE must beat it or it does not ship |
| Core Anomaly | Kariega VAE V2 (BPNN MLP) + Gaussian Mixture | Specialized but powerful | Reconstruction error > 6.1449 = anomaly |
| Second Opinion | Isolation Forest | Specialized but powerful | Label-free. If VAE = PASS but IF = SUSPECT → SUSPECT |
| Sequence | Hidden Markov Model | Specialized but powerful | Gate: closed → open → still-open 45s → breach. Anne Gate 15s correlation |
| Vision | CNN YOLOv8n + Transformer | Specific scenarios | Loiter / sprint / wall-climb / dropped-bag. Correlate gate + vision + vibration in 15s → CRITICAL_BREACH_CORRELATED |
| Narrative | Transformer LoRA Qwen2.5-0.5B | Specific scenarios | Summary only. `validate_narrative.py` enforced. Can change how evidence is told, never what it is |
| Rejected On Purpose | SVM, Naive Bayes, Single Decision Tree | — | SVM too slow for streaming. Naive Bayes assumes independence — sensors are not independent. Single tree overfits |

## B.4 Complete E2E Construct — Bird St → Struandale

**Stage 0: Field**
30× VVU Box Rev B.1, 12 km uPVC corridor. Dual ESP32-C3, 100×100 mm PVC
box, sub-R300 BOM. Board A signs with mbedTLS HMAC-SHA256 inside box.
Board B verifies constant-time, anti-replay, crossed UART GPIO 20/21.
No wireless replay surface.

**Stage 1: Field Calculus**
Per 1 s window, compute from raw $p, \vec{v}$: $p$, $\vec{v}$, $\nabla p$,
$\nabla \cdot \vec{v}$, $\nabla \times \vec{v}$, $\nabla^2 p$. 6 physics
features + raw pressure / vibration = 10-dim vector to ML.

**Stage 2: Feature + Baseline + Anomaly**
Ridge / Lasso → DBSCAN → XGBoost baseline → VAE V2 → Isolation Forest
second opinion. Fail-closed on disagreement.

**Stage 3: Sequence + Vision**
HMM gate sequence + CNN / Transformer Sentinel correlation. All events
timestamped, `sim:true` only for synthetic tests.

**Stage 4: WORM Evidence Spine**
RFC 8785 JCS canonicalisation. `source_hash = SHA256(VVU-SOURCE-v1 ||
canonical(payload))`. `chain_hash = SHA256(VVU-CHAIN-v1 || prev ||
source_hash || seqBE64)`. Dual-sign Ed25519 + ECDSA-P384-SHA384, policy
HYBRID_AND_BOTH_REQUIRED. Append-only JSONL, single writer, dedup 15-min
window, Merkle checkpoints every 1000. Offline verifier: `chain.jsonl +
identity.json + epoch.json + verify-chain.js`. No API key, no account,
no internet.

**Stage 5: Twin + Decision**
Life-Twin :8000 — PyTorch LeakNet + 3D twin, $\nabla p$ as arrows,
$\nabla \cdot \vec{v}$ as red sink. Console :3000 — LEDGER, HYDRO,
PIPELINE, AGENTS. Comms-Bridge :3021 — WhatsApp agent, <200-byte
directive, deterministic rule first.

**Stage 6: Commercial — 0% Debt**
Pre-paid only. Option A: 90-Day Shadow Pilot R1,499 fixed, 100% credit
to Year-1 if converted in 14 days. Option B: Factory Annual R4,990/year,
pay 10 get 12, locked 36 months. 4× Factory = R19,960 OR 14× Pilots =
R20,986 — 30-box corridor fully funded. No loans, no RBF, no
profit-share debt, no convertible notes, no equity at seed. Grants only
if non-repayable. MFMA 30% net recovered water share only — if no water
recovered, zero paid.

## B.5 Laws Of The House

1. *No-Primitives Law:* Never invent a physical value. If sensor is
   silent, write SENSOR_ABSENT. Absence is a receipt.
2. *Fail-Closed:* 15 s SENSOR_ABSENT → alarm. 60 s → FAIL_CLOSED. Never
   interpolate, never smooth a gap.
3. *Keys Never In Source:* NVS + 0600 vault only.
4. *Single Writer:* Engine only, fork-guarded, dedup-enforced.
5. *Publication Firewall:* IP dossier + unpatented firmware stay local
   until CIPC provisional lodgement.
6. *No Public Push Until Poggi, Mtimka, And Odendaal Sign.*

## B.6 CS vs Programming — Lippert In VVU

Eric Lippert, *Fabulous Adventures in Data Structures and Algorithms*:
Computer Science focuses on minimal, formal abstractions — Turing
machines, lambda calculus, Big-O. Computer Programming deals with
physical machine constraints — memory, cache, runtime, maintainability.

VVU lives in both:

- *Computer Science proves:* VAE threshold is correct, Merkle chain is
  $O(\log n)$, JCS is canonical.
- *Computer Programming proves:* It still works at 02:00 in Struandale
  when power flickers, sensor goes silent, and Board B must verify in
  <80 ms on a sub-R300 box.
- *Asymptotic vs Constant:* CS ignores constants. Programming lives in
  them. <200-byte WhatsApp directive. 15 s gate↔camera correlation.
  45 s still-open reminder. Append-only JSONL + single writer was chosen
  not because it is asymptotically best, but because the constant lets
  it run on a Pi Zero with no internet.
- *Formal Proof vs Maintainable System:* CS proves
  `chain_hash = SHA256(prev || source_hash || seqBE64)`. Programming
  asks: who runs `verify-chain.js`? What if power dies mid-append?
  Answer: fork-guarded single writer, offline verifier with just
  `chain.jsonl + identity.json + epoch.json`, 0600 vault, keys never in
  source.
- *Persistent Structures:* Lippert's persistent, immutable structures —
  Hughes lists — are VVU's WORM. You never mutate history. You only
  append. You never rewrite a receipt. It is CS and programming in the
  same file.

> *Computer science proves the VAE threshold is correct. Computer
> programming proves it still works at 02:00 in Struandale when the
> power flickers and the sensor goes silent.*

## B.7 The 7 Equations

| # | Equation | Original Use | What It Does In VVU |
|---|---|---|---|
| **6. Euler Polyhedra** | $V - E + F = 2$ | Secret code of 3D shapes | **Topology check for your twin.** Pipe mesh + 30 nodes must satisfy Euler. If $V-E+F \neq 2$, mesh is broken / node missing. Missing node is not a visual glitch — it is a SENSOR_ABSENT receipt. In security: fence + camera coverage must satisfy Euler, or you have a blind spot. |
| **3. Calculus** | $\frac{df}{dt} = \lim_{h\to 0} \frac{f(t+h)-f(t)}{h}$ | Math of change | **Rate of leak / intruder.** $dp/dt$ = how fast pressure falls. Slow = micro-leak. Fast = burst. Your 1 s window is the $h$. You do not need $h\to 0$, you need $h = 1\,s$ and fail-closed if you do not get it. |
| **2. Logarithms** | $\log xy = \log x + \log y$ | Multiplication → addition | **Why evidence spine works.** SHA256 + log-likelihood turn multiplication into addition. VAE loss is log-likelihood. Decibels for ultrasonic leak are log scale. Logs let a tiny ESP32 add instead of multiply. |
| **15. Information Theory** | $H = -\sum p(x) \log p(x)$ | Math of knowledge | **Entropy = surprise.** Normal pipe = low entropy, predictable. Leak = high entropy, surprising. VAE reconstruction error *is* surprise. High $H$ → investigate. Low $H$ → PASS. In security: high entropy patrol = unpredictable, no pattern to exploit. |
| **10. Navier-Stokes** | $\rho\left(\frac{\partial \mathbf{v}}{\partial t} + \mathbf{v}\cdot\nabla\mathbf{v}\right) = -\nabla p + \nabla\cdot\mathbf{T} + \mathbf{f}$ | Physics of fluids | **Master equation of your pipe.** It contains B.2: $-\nabla p$ = gradient, $\mathbf{v}\cdot\nabla\mathbf{v}$ = advection, $\nabla\cdot\mathbf{T}$ = divergence of stress. You do not solve full Navier-Stokes on an ESP32 — you use it to justify your 6 features. |
| **9. Fourier Transform** | $f(\omega) = \int_{-\infty}^{\infty} f(x) e^{-2\pi i x \omega} dx$ | Messy signals → clean frequencies | **Bearing + leak fingerprint.** FFT a worn bearing → spike at fault frequency. Ultrasonic micro-leak → spike at 40 kHz. In security: footsteps = low freq thump, cutting fence = high freq screech, glass = broadband spike. |
| **7. Normal Distribution** | $\Phi(x) = \frac{1}{\sqrt{2\pi}\sigma} e^{-\frac{(x-\mu)^2}{2\sigma^2}}$ | Bell curve that governs nature | **Your threshold.** VAE latent space is assumed Gaussian. 6.1449 is how many sigmas out you call anomaly. 0/30 false positives = far enough out in tail that normal pipes never get there. $r=3.5$ shells → 3.14158 → $\sqrt{\pi}$ → this bell. Same math, full circle. |

*Chain:* *Calculus* gives $dp/dt$ → *Navier-Stokes* tells you $dp/dt$ must
obey $\nabla p + \nabla\cdot\vec{v}$ → *Fourier* tells you what frequency
→ *Normal* tells you if surprising → *Information Theory* measures how
surprising → *Logarithms* let you add it on a tiny chip → *Euler* proves
your twin mesh is whole.

---

# PART C — WATER: REASONING ENGINE

*Signal Processing — how you hear the pipe:*
- *Sampling:* $x[n] = x(nT_s)$, $f_s > 2B$. 1 Hz sampling only sees leaks
  slower than 0.5 Hz. Burst needs 10 Hz on vibration.
- *Convolution:* $y[n] = \sum_k x[k]h[n-k]$. Smooth noise without
  inventing data. Never smooth a gap.
- *Fourier:* $X[k] = \sum_n x[n] e^{-j2\pi kn/N}$. Bearing vs leak vs
  cavitation lives in frequency, not time.
- *Z-Transform:* $H(z) = \sum h[n]z^{-n}$, stable if $|p| < 1$. Unstable
  filter invents oscillation.
- *Correlation:* $r_{xy}[\ell] = \sum_n x[n]y[n+\ell]$. Peak at lag $\ell$
  = delay. Leak location = time delay × wave speed.
- *Linear Algebra:* $y = Ax$. 30 nodes → 30 equations, solve for leak
  position.

*Physics 50 — how you calculate the pipe:*
$v = d/t$, $a = \Delta v / \Delta t$, $F = ma$, $p = mv$, $W = Fd$,
$P = W/t$, $KE = \frac{1}{2}mv^2$, $GPE = mgh$, $\rho = m/V$, $P = F/A$,
$v = f\lambda$, $f = 1/T$, $V = IR$, $P = VI$,
Efficiency $= \frac{\text{Useful}}{\text{Total}} \times 100\%$.

## C.1 Time-To-Disaster — Burst

$$Q = A_{hole} \sqrt{\frac{2\Delta p}{\rho}}, \quad V_{lost}(t) = Q\,t, \quad t_{disaster} = \frac{V_{critical}}{Q}$$

*Example:* $\Delta p = 300$ kPa, hole 20 mm → $A = 3.14 \times 10^{-4}\,m^2$,
$Q = 0.0077\,m^3/s = 7.7$ L/s. Road undermines at $V_{critical} = 5{,}000$ L,
$t_{disaster} = 5000 / 7.7 = 649$ s = **10.8 minutes**. Alert:
*"BURST Node 14. 7.7 L/s. Road undermined in ~11 min. Close valve NOW."*

## C.2 Leak Location — Correlation

$$d = \frac{v_{wave} \cdot \Delta t}{2}$$

$v_{wave}$ in uPVC ≈ 350 m/s. Node 12 hears leak 0.4 s before Node 13 →
$d = 350 \times 0.4 / 2 = 70$ m from Node 12 toward Node 13. No digging
blind.

## C.3 How Much Water Lost — Integration

$$V_{total} = \int_0^{T} Q(t)\, dt$$

0.5 L/s micro-leak for 30 days = $0.5 \times 2{,}592{,}000 = 1{,}296{,}000$ L
= 1,296 kL.

## C.4 How Much Money Saved — Profit

$$\text{Revenue}_{saved} = V_{saved}\,(\text{kL}) \times \text{Tariff}\,(R/\text{kL})$$
$$\text{Profit}_{VVU} = 30\% \times (\text{Revenue}_{saved} - \text{Cost}_{repair}), \quad \text{Profit}_{Municipality} = 70\% \times (\cdots)$$

*Example:* Save 1,296 kL at R25/kL = R32,400. Repair R5,000. Net =
R27,400. VVU 30% = **R8,220**. Municipality = R19,180. One micro-leak
pays for 1.6× Factory Annuals.

*Inverse:* $V_{needed} = \frac{\text{Profit}_{target}/0.30 +
\text{Cost}_{repair}}{\text{Tariff}}$. Want R20,986 for the 30-box
corridor? $V_{needed} = (69953 + 5000)/25 = 2{,}998$ kL ≈ 2.3
micro-leaks. "Find 3 leaks, corridor pays for itself."

## C.5 Pump Energy Wasted By Leak

$$P = \frac{\rho g Q H}{\eta}$$

$Q_{leak} = 0.0077$, $H = 40$ m, $\eta = 0.65$: $P_{wasted} = 4{,}648$ W.
24 h = 111 kWh/day. At R2.50/kWh = **R278/day** to pump water into the
ground.

## C.6 Time-To-Empty — Reservoir / Tank

$$t_{empty} = \frac{V_{tank}}{Q_{out} - Q_{in}}$$

Tank 50 kL, outflow 5 L/s, inflow 2 L/s, net 3 L/s → $t_{empty} =
50{,}000/3 = 16{,}666$ s = 4.6 h. "Tank empty by 15:30 if leak not
closed."

## C.7 Pressure At Any Point — Bernoulli + GPE

$$p_2 = p_1 - \rho g (h_2 - h_1) - \Delta p_{friction}$$

Bird St high, Struandale low. $GPE = mgh$ means downhill nodes see higher
pressure. VVU corrects for elevation so it does not false-alarm downhill
as burst.

## C.8 Remaining Useful Life — Bearing / Pump

$$A(t) = A_0 e^{kt}, \quad t_{failure} = \frac{\ln(A_{critical}/A_0)}{k}$$

Vibration doubles every 14 days, critical is 4× now → $t_{failure} = 28$
days. "Replace bearing in 21 days, before failure, during planned
shutdown."

## C.9 Priority Score — Which Leak First?

$$\text{Score} = \frac{Q \times \text{Tariff} + P_{wasted} \times \text{ElecPrice}}{\text{Distance}_{to\_critical} \times t_{disaster}}$$

Big leak near school / hospital / road scores higher than big leak in
field. Sort worklist by money + risk, not who shouted loudest.

## C.10 ROI — Payback

$$\text{Payback(days)} = \frac{\text{Cost}_{VVU}}{\text{DailySaving}}$$

Cost R4,990 Factory. Daily saving from 0.5 L/s leak = 43.2 kL/day × R25
= R1,080/day. Payback = **4.6 days**.

*Water Reasoning Alert — NEW:*
> `BURST Node 14. Q=7.7 L/s. Location 70m toward Node 15. Road undermined
> in 11 min. Water lost so far 412L. If not closed in 1h, loss = 27.7kL =
> R693. Pump waste R278/day. Close valve V-14. VVU share if fixed today:
> R8,220.`

*OLD:* `ALERT: LEAK Node 14`

---

# PART D — PRIVATE SECURITY: SAME ENGINE, PEOPLE INSTEAD OF WATER

*Rule:* Security never just alerts "intrusion." Every alert must carry:
*Where? How fast? How long till they reach the asset? What does it cost
if we're late?*

Same spine: Sensor → Field Calculus → Model → WORM → Twin → Decision.
Only the field changes: $p$ becomes *threat*, $\vec{v}$ becomes *intruder
velocity*.

## Translation Table

| VVU Water Concept | Private Security Translation |
|---|---|
| Pipe pressure $p$ | Threat level at a zone |
| Flow $\vec{v}$ | Intruder / crowd velocity |
| Leak $\nabla \cdot \vec{v} < 0$ | Breach — person entering through fence |
| Bearing wear $\nabla \times \vec{v}$ | Loitering / circling / probing |
| Burst $\nabla^2 p$ | Coordinated breach — multiple points at once |
| SENSOR_ABSENT | Camera / gate offline = blind spot. 15 s → alarm, 60 s → FAIL_CLOSED |
| VAE threshold 6.1449 | Anomaly threshold for behaviour. Same Gaussian, same 0/30 logic |
| WORM chain | Evidence chain for court. Same SHA256 + dual-sign, offline verifiable |
| MFMA 30% share | Loss prevented share / insurance saving |

## D.0 Signal Processing — Now It Hears People

- *Sampling:* Camera 25 fps = $f_s = 25$. Footsteps 2 Hz, sprint 4 Hz.
  Gate reed at 1 Hz misses a 0.5 s climb-over.
- *Fourier:* Footsteps = low freq thump. Cutting fence = high freq metal
  screech. Breaking glass = broadband spike.
- *Correlation:* Gunshot at Mic A 0.12 s before Mic B.
  $d = v_{sound} \Delta t / 2$. $v_{sound} = 343$ m/s. $\Delta t = 0.12$ →
  $d = 20.6$ m. Gunshot location, no guesswork.
- *Convolution:* Smooth camera jitter without inventing a person. Offline
  camera stays OFFLINE.
- *Z-Transform:* Filter must be stable $|p| < 1$, or tracker invents a
  ghost intruder.
- *Linear Algebra:* 10 cameras, 4 gates, 6 beams → solve for intruder
  position.

## D.1 Time-To-Asset

$$t_{asset} = \frac{d_{asset}}{v_{intruder}}$$

Fence to house 45 m. Sprint $v = 6$ m/s → $t_{asset} = 45/6 =$
**7.5 seconds**. Guard ETA 90 s. You are 82.5 s too late if you only
alert on breach. Walk 1.4 m/s → $t_{asset} = 32$ s. Speed changes the
plan.

## D.2 Breach Location — Correlation

$$d = \frac{v_{sound} \cdot \Delta t}{2}$$

Fence cut heard at East 0.08 s before West → $d = 343 \times 0.08 / 2 =
13.7$ m from East. Guard goes to exact 13.7 m, not "somewhere on east
fence."

## D.3 How Many Intruders? — Divergence + Fourier

$\nabla \cdot \vec{v} < 0$ at 2 fence points at same time = 2 entry
points = coordinated. Two distinct footstep frequencies = 2 people. "2
intruders, not 1. Do not send 1 guard."

## D.4 Loitering vs Passing — Curl

Passing: $\nabla \times \vec{v} \approx 0$, straight line. Probing:
$|\nabla \times \vec{v}|$ high, circles fence 3× in 10 min, stops at
cameras.

$$\text{Score}_{probe} = \frac{\text{Loops} \times \text{Dwell Time}}{d_{fence}}$$

Score > threshold → pre-breach alert *before* they cut. Catch them in
probe phase.

## D.5 Guard Payback — Profit

$$\text{Loss}_{prevented} = \text{Value}_{asset} \times P_{theft\_if\_no\_VVU}$$
$$\text{Saving} = \text{Loss}_{prevented} - \text{Cost}_{guard}$$

Warehouse R2,000,000. Without VVU, $P_{theft} = 15\%$ = R300,000
expected loss. With VVU, $P_{theft} = 2\%$ = R40,000. Saving = R260,000.
VVU Factory R4,990. Payback = **7 days**. Insurance drops 20% = another
R24,000/year. Inverse: R19,960 for 4 sites needs $\text{Loss}_{needed} =
19960/0.30 = R66{,}533$ expected loss prevented. One prevented break-in
pays it.

## D.6 Response Time Gap — The Killer Number

$$\text{Gap} = t_{guard\_arrival} - t_{asset}$$

Gap > 0 = intruder wins. Gap < 0 = guard wins. Intruder 7.5 s, guard
90 s → Gap = **+82.5 s = LOSS**. Solution is not "faster guard."
Solution is delay: second fence + lights + locked doors add 60 s, dog
adds 30 s. New $t_{asset} = 97.5$ s, Gap = **−7.5 s = WIN**. VVU tells
you *how much delay you need to buy*.

## D.7 Patrol Optimisation — Work + Power

$$W = Fd, \quad P = W/t$$

Guard walks 2 km in 30 min = $v = 1.1$ m/s. VVU sees guard skipped Zone 3
twice. That is a pattern intruders will learn. VVU randomises patrol
using entropy: $H = -\sum p \log p$. High entropy patrol =
unpredictable.

## D.8 Camera Blind Spot — Euler

$$V - E + F = 2$$

Fence mesh + camera coverage must satisfy Euler. If $V-E+F \neq 2$, you
have a hole. That hole is not a visual glitch — it is a SENSOR_ABSENT
receipt. Intruder will find it in 2 nights.

## D.9 False Alarm Cost — Efficiency

$$\text{Efficiency} = \frac{\text{Useful}}{\text{Total}} \times 100\%$$

100 alarms, 5 real = 5% efficiency. Guard stops responding. VAE +
Isolation Forest + HMM correlation cuts false alarms: Gate + Vision +
Vibration in 15 s = real. Vision alone = maybe cat. Cost of false alarm:
Guard dispatch R350 + 20 min. 95 false alarms = R33,250 wasted + guard
stops caring. Cutting false alarms *is* profit.

## D.10 Time-To-Empty — Crowd / Evacuation

$$t_{evac} = \frac{N_{people}}{Q_{exit}}$$

$Q_{exit} = \text{door width} \times \text{flow rate}$. 200 people,
2 exits, 1.5 persons/s per exit → $t_{evac} = 200/3 = 67$ s. If fire
reaches exit in 50 s, you need a third exit. VVU calculates it before
the event, not during.

*Security Reasoning Alert — NEW:*
> `BREACH Gate 2. 2 intruders, entry 13.7m from East sensor. Sprint 6
> m/s. House in 7.5s. Guard ETA 90s. GAP +82.5s = LOSS unless doors
> locked + lights on. Delay needed: 83s. Lockdown triggered. WORM
> receipt #4821 sealed.`

*OLD:* `ALERT: INTRUSION Gate 2`

---

# FINAL LAW

> *Field Calculus + VAE + WORM = Signed Truth.*
>
> *Monitoring says "leak" / "intrusion." Reasoning says "how long, how
> much, how much money, what do we do first."*
>
> *Water leaks, people leak through fences the same way. Divergence
> finds the hole, Fourier finds the fingerprint, Calculus gives you
> time, Logarithms let you add it on a tiny chip, Euler proves you have
> no blind spot.*

---

*Sources of record: `WHITEPAPER.md` §5 (Kariega V2 validation,
threshold 6.1449), §6 (prices of record), `CAPITAL_RAISING_STRATEGY.md`
Rev 2 (0% Debt / 100% Founder Ownership), `VVU-LEGEND.md` (Appendix A —
the legend of the workspace).*

© 2026 Venture Vision Ubuntu — Vaguely Vanity (Pty) Ltd. Confidential.
