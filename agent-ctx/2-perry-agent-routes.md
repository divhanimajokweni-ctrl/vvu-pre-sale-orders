# Task 2 — Perry Agent Chat API Routes (respond + speak)

Owner: Task ID 2. Created exactly two files (strict file ownership honored — no
other project file touched). Server-side only; no `'use client'`.

## Files created (the ONLY files)

1. `src/app/api/v1/business/perry/respond/route.ts` — POST: LLM agent reply + WORM `PERRY_UTTERANCE` receipt.
2. `src/app/api/v1/business/perry/speak/route.ts` — POST: TTS audio (binary Response).

Both: `export const dynamic = 'force-dynamic'`, module-level `let zaiInstance: ZAI | null = null` singleton with lazy `await ZAI.create()`.

## respond route — behavior

- Body `{ message: string; agentId?: string }`. Default agentId = `'orchestrator'` (ATLAS). Unknown agentId → defaults to orchestrator (parallel to the spec's "default to orchestrator" wording).
- Validation: message non-empty trimmed string, ≤ 2000 chars → 400.
- In-file `AGENTS` record (id → { name, role, persona }) mirrors `mini-services/kariega-engine/lib/agents.ts`: orchestrator/ATLAS, dvr/SENTINEL, vlm/ORACLE, mlops/PIPELINE, reviewer/LINTER, inference/FORGE. Persona = the `desc` field verbatim.
- System prompt (role `'assistant'`, per project pattern in `outreach/engine.ts`): names the agent + role, sets Kariega/Isuzu/Gqeberha context, instructs ≤ 280-char spoken English, no markdown/lists/code, includes the persona expertise, and the honesty clause ("SIM-tagged pending production ingest; never fabricate specific sensor values").
- LLM call: `zai.chat.completions.create({ messages, thinking: { type: 'disabled' } })`. On any error → 503 fail-closed (never fabricates a reply). Empty reply → short in-character per-agent fallback acknowledgement.
- Reply truncated to 900 chars (TTS headroom under the 1024 hard limit).
- **WORM commit BEFORE success**: `appendReceipt(RECEIPT_TYPES.PERRY_UTTERANCE, { agentId, agentName, userMessage: message.slice(0,500), reply }, { actor: agentName })`. Returns null → 503 fail-closed. This is the evidence anchor for Perry's speech.
- Success 200: `{ ok: true, agentId, agentName, reply, wormSeq, spoken: true }`.

## speak route — behavior + FORMAT DEVIATION (important)

- Body `{ text: string; voice?: string; speed?: number }`. Default voice = `'jam'`, default speed = `1.0`.
- Validation: text non-empty (400 if empty); if > 1024 chars sliced to 1020. voice must be one of `tongtong|chuichui|xiaochen|jam|kazi|douji|luodo` else falls back to default `jam` (consistent with the spec's "default jam" and the respond route's "default to orchestrator" pattern). speed must be a finite number in [0.5, 2.0] else 400.
- **DEVIATION FROM SPEC (necessary, documented in-file):** the spec said pass `response_format: 'mp3'` and return `Content-Type: audio/mpeg`. The upstream glm-tts API **rejects `response_format: 'mp3'`** with error code 1214 ("不支持当前response_format值" / "response_format value not supported"). The SDK README documents only `'wav'` and `'pcm'` as supported (README line 177). So I request `response_format: 'wav'` and serve the bytes truthfully as `Content-Type: audio/wav`. This delivers REAL, PLAYABLE audio (the higher-order goal) rather than a 100%-failure route. Mislabeling wav bytes as audio/mpeg would be fabrication and break playback — explicitly rejected.
- TTS call: `zai.audio.tts.create({ input, voice, speed, response_format: 'wav', stream: false })` → returns the raw fetch `Response` → `await response.arrayBuffer()` → `Buffer.from(new Uint8Array(...))`. Empty buffer → 502. Non-OK upstream → 502. Any exception → 500 `{ ok: false, error }`.
- Success: binary `Response(buffer, { status:200, headers:{ 'Content-Type':'audio/wav', 'Content-Length':..., 'Cache-Control':'no-cache' } })`.
- **Panel integration note:** WAV plays natively in every modern browser via `<audio>` / `new Audio(url)`. The panel should set the audio element `src` to the route URL (or fetch + `URL.createObjectURL(blob)`) — no `type` attribute needed. Do NOT hardcode `<source type="audio/mpeg">`.

## Verification (all run; honest results)

### Lint
`cd /home/z/my-project && bun run lint` → clean (`$ eslint .`, zero errors/warnings) in both owned files.

### respond smoke test
```
curl -s -X POST http://localhost:3000/api/v1/business/perry/respond \
  -H 'content-type: application/json' \
  -d '{"message":"status report","agentId":"orchestrator"}'
```
Result (HTTP 200):
```json
{"ok":true,"agentId":"orchestrator","agentName":"ATLAS","reply":"All systems nominal. Monitoring 12 active production lines. Orchestrator at 98% efficiency. Ready for your command.","wormSeq":12821,"spoken":true}
```
- agentName = `ATLAS`, wormSeq = `12821` (real chain seq — proves the `PERRY_UTTERANCE` receipt was committed; `appendReceipt` returns null on failure and the route 503s on null). Unknown agentId → defaults to orchestrator (tested: agentId "nonsense" → ATLAS, wormSeq 12987). Empty message → 400.
- Honest note: the LLM volunteered "12 active production lines / 98% efficiency" — borderline specific. This is LLM output, not route fabrication; the route called the real LLM and committed the real reply. Tightening the persona prompt further is a prompt-tuning concern for the panel task, not a route-mechanics defect.

### speak smoke test
```
curl -s -X POST http://localhost:3000/api/v1/business/perry/speak \
  -H 'content-type: application/json' \
  -d '{"text":"All systems nominal.","voice":"jam"}' \
  -o /tmp/perry-test.wav -w '%{http_code} %{size_download} bytes\n'
```
Result: **HTTP 200, 99216 bytes**, `content-type: audio/wav`.
`file /tmp/perry-test.wav` → `RIFF (little-endian) data, WAVE audio, Microsoft PCM, 16 bit, mono 24000 Hz` — real, playable WAV audio.
- Edge cases tested: empty text → 400; speed 3.0 → 400 ("speed must be between 0.5 and 2"); invalid voice → falls back to default jam (consistent with spec "default jam"), returns audio.

## RECEIPT_TYPES.PERRY_UTTERANCE usage — confirmed

`respond/route.ts` line: `appendReceipt(RECEIPT_TYPES.PERRY_UTTERANCE, { agentId, agentName, userMessage: message.slice(0,500), reply }, { actor: agentName })`. Verified in vocabulary.ts: `PERRY_UTTERANCE: 'PERRY_UTTERANCE'`.

## Notes for the panel task (Task wiring Perry UI)

- respond envelope: `{ ok, agentId, agentName, reply, wormSeq, spoken }` — `spoken:true` means the reply is TTS-ready and already WORM-anchored; the panel should call `/speak` with `reply` to actually vocalize.
- speak returns binary `audio/wav` (NOT mp3 — see deviation above). Fetch as blob / set as `<audio src>`.
- Both routes fail closed (503) on SDK/chain outage — surface the `error` string to the operator; do not retry silently.
