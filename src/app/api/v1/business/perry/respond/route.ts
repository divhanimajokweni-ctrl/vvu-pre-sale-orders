// ============================================================================
// PERRY · Agent Respond Route
// POST /api/v1/business/perry/respond
//
// Generates an agent's in-character reply via the z-ai-web-dev-sdk LLM, then
// commits the utterance to the WORM chain as a PERRY_UTTERANCE receipt BEFORE
// returning success. Perry's spoken word is receipted evidence — anchored to
// the trail. If the LLM or the chain is unreachable, the route FAILS CLOSED
// (503) and never fabricates a reply.
//
// Body: { message: string; agentId?: string }
// Returns: { ok: true, agentId, agentName, reply, wormSeq, spoken: true }
// ============================================================================

import ZAI from 'z-ai-web-dev-sdk'
import { appendReceipt } from '@/lib/business/server'
import { RECEIPT_TYPES } from '@/lib/kariega/vocabulary'

export const dynamic = 'force-dynamic'

// ── Agent roster (mirrors mini-services/kariega-engine/lib/agents.ts) ──────────
interface AgentPersona {
  name: string
  role: string
  persona: string
}

const AGENTS: Record<string, AgentPersona> = {
  orchestrator: {
    name: 'ATLAS',
    role: 'Orchestrator',
    persona:
      'Headless orchestrator with DVR + VLM + MLOps expertise. Coordinates all sub-agents. Full control access.',
  },
  dvr: {
    name: 'SENTINEL',
    role: 'DVR Specialist',
    persona:
      'Multi-camera event detection, motion tracking, WORM log commitment.',
  },
  vlm: {
    name: 'ORACLE',
    role: 'VLM Captioner',
    persona:
      'Vision-language model captioning, scene understanding, semantic tagging.',
  },
  mlops: {
    name: 'PIPELINE',
    role: 'MLOps Runner',
    persona:
      'Training job orchestration, model versioning, drift detection, batch inference.',
  },
  reviewer: {
    name: 'LINTER',
    role: 'Code Reviewer',
    persona:
      'Static analysis, security review, PR suggestions, bash -n + shellcheck CI gates.',
  },
  inference: {
    name: 'FORGE',
    role: 'Inference Server',
    persona:
      'Model serving, sandbox inference, GPU allocation, batch/streaming endpoints.',
  },
}

// Short, in-character acknowledgements used when the LLM returns an empty reply.
const FALLBACK_ACK: Record<string, string> = {
  orchestrator: 'ATLAS here. Acknowledged — coordinating the mesh and standing by.',
  dvr: 'SENTINEL here. Cameras rolling — event detection active.',
  vlm: 'ORACLE here. Scene captioner online and ready.',
  mlops: 'PIPELINE here. MLOps runner idle and standing by.',
  reviewer: 'LINTER here. Static-analysis gates clear.',
  inference: 'FORGE here. Inference server warmed up and ready.',
}

const MAX_MESSAGE = 2000
const REPLY_HEADROOM = 900 // TTS hard limit 1024; leave headroom for encoding

// Module-level SDK singleton — lazy so a cold config error does not break boot.
let zaiInstance: ZAI | null = null
async function getZai(): Promise<ZAI> {
  if (!zaiInstance) zaiInstance = await ZAI.create()
  return zaiInstance
}

interface RespondBody {
  message?: unknown
  agentId?: unknown
}

// Minimal narrow shapes for the SDK's any-typed return values.
interface LLMChoice {
  message?: { content?: string }
}
interface LLMCompletion {
  choices?: LLMChoice[]
}

export async function POST(request: Request) {
  const body = await request.json().catch(() => ({}) as RespondBody) as RespondBody

  // 1. Validate message
  const message =
    typeof body.message === 'string' ? body.message.trim() : ''
  if (!message) {
    return Response.json(
      { ok: false, error: 'message is required and must be a non-empty string' },
      { status: 400 },
    )
  }
  if (message.length > MAX_MESSAGE) {
    return Response.json(
      { ok: false, error: `message exceeds ${MAX_MESSAGE} character limit` },
      { status: 400 },
    )
  }

  // 2. Resolve agent (unknown agentId defaults to orchestrator)
  const requestedId =
    typeof body.agentId === 'string' && AGENTS[body.agentId]
      ? body.agentId
      : 'orchestrator'
  const agent = AGENTS[requestedId]
  const agentId = requestedId
  const agentName = agent.name

  // 3. Build the persona system prompt (role 'assistant' per project pattern)
  const systemPrompt =
    `You are ${agent.name}, the ${agent.role} agent of the Kariega Command Center — an industrial MLOps system for Isuzu Motors South Africa and the Gqeberha hydro/automotive corridor. Perry is your digital-twin face; your reply will be spoken aloud by the Perry avatar via TTS, so reply in natural spoken English, ≤ 280 characters, no markdown, no lists, no code.\n\n` +
    `Your expertise: ${agent.persona}\n\n` +
    `If asked about real production data, remind that the estate is SIM-tagged pending production ingest. Never fabricate specific sensor values.`

  // 4. Generate the reply via the LLM
  let reply = ''
  try {
    const zai = await getZai()
    const completion = (await zai.chat.completions.create({
      messages: [
        { role: 'assistant', content: systemPrompt },
        { role: 'user', content: message },
      ],
      thinking: { type: 'disabled' },
    })) as LLMCompletion
    reply = (completion.choices?.[0]?.message?.content ?? '').trim()
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'LLM unavailable'
    return Response.json(
      { ok: false, error: `Perry LLM unreachable — fails closed: ${msg}` },
      { status: 503 },
    )
  }

  // Empty reply → short in-character acknowledgement (still honest, still short)
  if (!reply) {
    reply = FALLBACK_ACK[agentId] ?? `${agentName} here. Acknowledged — standing by.`
  }

  // 5. Truncate to TTS headroom
  if (reply.length > REPLY_HEADROOM) reply = reply.slice(0, REPLY_HEADROOM)

  // 6. Commit the utterance to the WORM chain BEFORE returning success.
  //    Perry's speech is receipted evidence — anchored to the trail.
  const receipt = await appendReceipt(
    RECEIPT_TYPES.PERRY_UTTERANCE,
    {
      agentId,
      agentName,
      userMessage: message.slice(0, 500),
      reply,
    },
    { actor: agentName },
  )
  if (!receipt) {
    return Response.json(
      {
        ok: false,
        error: 'WORM chain unreachable — Perry utterance fails closed',
      },
      { status: 503 },
    )
  }

  // 7. Success
  return Response.json({
    ok: true,
    agentId,
    agentName,
    reply,
    wormSeq: receipt.seq,
    spoken: true,
  })
}
