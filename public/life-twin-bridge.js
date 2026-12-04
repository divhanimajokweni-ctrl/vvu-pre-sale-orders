// ============================================================================
// LIFE TWIN - Backend bridge.
// Wires the 3D pipeline twin to the FastAPI + PyTorch infer service so the
// ML model is the source of truth for node pressures / flows / status.
//
// Gateway routing: the page is served through the Caddy gateway (:81) which
// forwards ?XTransformPort=8000 to the FastAPI service on :8000. When the
// backend is offline, the twin falls back to its built-in physics (baseline).
//
// Loop:  GET /api/telemetry?XTransformPort=8000  (every 2s)
//        POST /api/fault?XTransformPort=8000     (on scenario apply)
// ============================================================================
(function () {
  'use strict';
  const TELEMETRY_URL = '/api/telemetry?XTransformPort=8000';
  const FAULT_URL = '/api/fault?XTransformPort=8000';

  // Backend node km positions (N1..N5) for nearest-node mapping to the
  // twin's 6 visual nodes (HG-01..HG-06).
  const LIVE = { nodes: null, faultType: 'nominal', model_status: 'OFFLINE', at: 0 };

  async function fetchTelemetry() {
    try {
      const res = await fetch(TELEMETRY_URL, { cache: 'no-store' });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const data = await res.json();
      LIVE.nodes = data.nodes;
      LIVE.faultType = data.faultType;
      LIVE.model_status = data.model_status || 'LIVE';
      LIVE.at = Date.now();
      setIndicator('LIVE');
    } catch (e) {
      LIVE.nodes = null;
      LIVE.model_status = 'OFFLINE';
      setIndicator('OFFLINE');
    }
  }

  async function postFault(faultType, leakRateLs, faultKm) {
    try {
      const res = await fetch(FAULT_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ faultType: faultType, leakRateLs: leakRateLs, faultKm: faultKm }),
      });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const data = await res.json();
      LIVE.nodes = data.nodes;
      LIVE.faultType = data.faultType;
      LIVE.model_status = data.model_status || 'LIVE';
      LIVE.at = Date.now();
      setIndicator('LIVE');
    } catch (e) {
      setIndicator('OFFLINE');
    }
  }

  // Map a scenario key to a backend fault type.
  function scenarioToFaultType(key) {
    if (!key) return 'nominal';
    if (key.indexOf('leak') >= 0) return 'leak';
    if (key.indexOf('drop') >= 0) return 'cavitation_pressure';
    return 'nominal';
  }

  // Find the nearest backend node by km to a given km.
  function nearestBackendNode(km) {
    if (!LIVE.nodes || !LIVE.nodes.length) return null;
    let best = LIVE.nodes[0], bestD = Math.abs(km - best.km);
    for (let i = 1; i < LIVE.nodes.length; i++) {
      const d = Math.abs(km - LIVE.nodes[i].km);
      if (d < bestD) { best = LIVE.nodes[i]; bestD = d; }
    }
    return best;
  }

  // After the twin's physics tick, override each visual node's P/F/status
  // with the backend's predicted values (backend = source of truth). The
  // twin's acoustic (A) + HBK visualization keep running on scenario params.
  function applyBackendOverride() {
    if (!LIVE.nodes) return;
    if (typeof appState === 'undefined' || !appState.nodes) return;
    appState.nodes.forEach(function (node) {
      const bn = nearestBackendNode(node.km);
      if (!bn) return;
      // Backend pressure (bar) -> twin P scale (~5.8 nominal). Direct map.
      node.P = bn.p;
      // Backend flow (L/s) -> twin F scale.
      node.F = bn.f;
      // Backend status -> twin online/flag.
      if (bn.status === 'CANDIDATE') node.flagged = true;
      else node.flagged = false;
    });
  }

  // --- indicator badge ---
  let badgeEl = null;
  function setIndicator(state) {
    if (!badgeEl) {
      badgeEl = document.createElement('div');
      badgeEl.id = 'life-twin-backend-badge';
      badgeEl.style.cssText = 'position:fixed;top:10px;right:12px;z-index:9999;' +
        'font:700 10px/1.4 "IBM Plex Mono",ui-monospace,monospace;letter-spacing:.08em;' +
        'padding:6px 10px;border-radius:6px;border:1px solid;pointer-events:none;' +
        'backdrop-filter:blur(6px);background:rgba(8,12,16,.78);';
      document.body.appendChild(badgeEl);
    }
    let label, color;
    if (state === 'LIVE') {
      const ms = LIVE.model_status || 'LIVE';
      label = 'BACKEND · ' + (ms === 'LIVE' ? 'MODEL LIVE' : ms.replace('BASELINE_', 'BASELINE·'));
      color = ms === 'LIVE' ? '#34d399' : '#fbbf24';
    } else {
      label = 'BACKEND · OFFLINE (baseline)';
      color = '#94a3b8';
    }
    badgeEl.textContent = label;
    badgeEl.style.borderColor = color + '66';
    badgeEl.style.color = color;
  }

  // --- wrap stepSimulation (apply backend override after each tick) ---
  function wrapStepSimulation() {
    if (typeof window.stepSimulation !== 'function') return false;
    const orig = window.stepSimulation;
    window.stepSimulation = function () {
      const out = orig.apply(this, arguments);
      try { applyBackendOverride(); } catch (e) { /* never break the sim */ }
      return out;
    };
    return true;
  }

  // --- wrap applyScenario (POST the fault to the backend) ---
  function wrapApplyScenario() {
    if (typeof window.applyScenario !== 'function') return false;
    const orig = window.applyScenario;
    window.applyScenario = function (key) {
      const out = orig.apply(this, arguments);
      // read the scenario's resulting leak params from appState
      try {
        const ft = scenarioToFaultType(key);
        const leak = (typeof appState !== 'undefined' && appState.leakRate) ? appState.leakRate : 0;
        const km = (typeof appState !== 'undefined' && appState.leakKm) ? appState.leakKm : 4.6;
        postFault(ft, leak, km);
      } catch (e) { /* never break the scenario */ }
      return out;
    };
    return true;
  }

  // --- boot ---
  function boot() {
    // wrap once the globals exist (they're hoisted, so usually immediate)
    let tries = 0;
    const iv = setInterval(function () {
      tries++;
      const a = wrapStepSimulation();
      const b = wrapApplyScenario();
      if ((a && b) || tries > 40) clearInterval(iv);
    }, 100);

    fetchTelemetry();
    setInterval(fetchTelemetry, 2000); // 0.5 Hz poll for live learning
    setIndicator('OFFLINE');
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
