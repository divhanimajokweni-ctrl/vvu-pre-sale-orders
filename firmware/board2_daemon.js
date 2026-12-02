// (c) 2026 Vaguely Vanity (Pty) Ltd t/a Venture Vision Ubuntu.
// All Rights Reserved. Confidential, Proprietary, and Trade Secret.
// Unauthorized copying, decompilation, or distribution is strictly prohibited.
//
// VVU Epistemic Edge - Board 2 Host Daemon (Puter.js & Webhook Integration)
// Proprietary protocol: see VVU_IP_PROTECTION.md (VVU-IP-2026-V1).

const fs = require('fs');
const crypto = require('crypto');
const https = require('https');
const readline = require('readline');

const DEVICE_PORT = process.env.BOARD2_PORT || '/dev/ttyACM0';
const HMAC_KEY = process.env.VVU_HMAC_KEY || 'KARIEGA_EPISTEMIC_KEY_2026';
const WEBHOOK_URI = process.env.VVU_WEBHOOK_URL || '';

const lastSequenceMap = new Map();

function verifyTelemetry(jsonPayload) {
    try {
        const payload = typeof jsonPayload === 'string' ? JSON.parse(jsonPayload) : jsonPayload;
        const { sig, node, seq, ts, p_bar, t_c, db, state } = payload;
        
        if (!sig || !node || seq === undefined) {
            return { isValid: false, reason: 'Missing mandatory telemetry fields' };
        }

        const prevSeq = lastSequenceMap.get(node) || -1;
        if (seq <= prevSeq) {
            return { isValid: false, reason: `Replay sequence detected (${seq} <= ${prevSeq})` };
        }

        const canonicalCore = JSON.stringify({ node, seq, ts, p_bar, t_c, db, state });
        const expectedSig = crypto.createHmac('sha256', HMAC_KEY).update(canonicalCore).digest('hex');

        if (sig !== expectedSig) {
            return { isValid: false, reason: 'HMAC signature verification failed' };
        }

        lastSequenceMap.set(node, seq);
        return { isValid: true, payload };
    } catch (err) {
        return { isValid: false, reason: err.message };
    }
}

async function publishToPuterKV(nodeId, record) {
    const postData = JSON.stringify({
        key: `vvu:node:${nodeId}:telemetry`,
        value: JSON.stringify({ ...record, timestamp: new Date().toISOString() })
    });

    const reqOpts = {
        hostname: 'api.puter.com',
        path: '/v2/kv/set',
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'Content-Length': Buffer.byteLength(postData)
        }
    };

    return new Promise((resolve) => {
        const req = https.request(reqOpts, (res) => {
            let body = '';
            res.on('data', chunk => body += chunk);
            res.on('end', () => resolve({ status: res.statusCode, body }));
        });
        req.on('error', err => resolve({ status: 500, error: err.message }));
        req.write(postData);
        req.end();
    });
}

function sendWebhookAlert(url, alertData) {
    if (!url) return;
    const body = JSON.stringify({
        text: `[VVU Alert] Node ${alertData.node} - Pressure: ${alertData.p_bar} bar, State: ${alertData.state}`
    });

    const parsed = new URL(url);
    const req = https.request(parsed, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' }
    });
    req.write(body);
    req.end();
}

console.log("VVU Board 2 Host Daemon started.");
console.log(`Listening on ${DEVICE_PORT}...`);
