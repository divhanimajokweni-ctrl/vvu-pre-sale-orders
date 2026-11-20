/**
 * VVU ESTATE — Oracle OCI Generative AI VLM client (production path).
 *
 * OpenAI-compatible endpoint at
 *   https://inference.generativeai.<REGION>.oci.oraclecloud.com/openai/v1
 *
 * Fail-closed: if OCI_GENAI_KEY is absent, every call returns
 * { ok: false, error: "VLM_NOT_CONFIGURED" }. No fallback to another
 * provider. No silent degradation. This is the same discipline the WORM
 * engine applies to its append token.
 *
 * This module is for deployments OUTSIDE the sandbox (where the
 * z-ai-web-dev-sdk route is unavailable). Inside the sandbox, prefer
 * /api/evidence/extract/vlm which uses the bundled SDK.
 */

const REGION = process.env.OCI_GENAI_REGION; // e.g. "us-chicago-1"
const API_KEY = process.env.OCI_GENAI_KEY; // the secret from API Keys (not the key ID)
const MODEL = process.env.OCI_VLM_MODEL || "google.gemini-2.5-flash";

function baseUrl(): string {
  if (!REGION) throw new Error("OCI_GENAI_REGION not set");
  return `https://inference.generativeai.${REGION}.oci.oraclecloud.com/openai/v1`;
}

export interface VLMUsage {
  prompt_tokens?: number;
  completion_tokens?: number;
  total_tokens?: number;
}

export interface VLMResult {
  ok: boolean;
  content?: string;
  structured?: unknown;
  error?: string;
  detail?: string;
  model?: string;
  usage?: VLMUsage;
}

export interface VLMExtractOptions {
  model?: string;
  maxTokens?: number;
  temperature?: number;
  timeoutMs?: number;
}

/**
 * Run VLM extraction on a single base64-encoded image.
 * `imageBase64` must be a raw base64 string (no data: prefix).
 */
export async function vlmExtract(
  imageBase64: string,
  prompt: string,
  opts: VLMExtractOptions = {}
): Promise<VLMResult> {
  if (!API_KEY) {
    return { ok: false, error: "VLM_NOT_CONFIGURED" };
  }
  if (!REGION) {
    return { ok: false, error: "VLM_NOT_CONFIGURED", detail: "OCI_GENAI_REGION not set" };
  }

  const model = opts.model || MODEL;
  let res: Response;
  try {
    res = await fetch(`${baseUrl()}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${API_KEY}`,
      },
      body: JSON.stringify({
        model,
        messages: [
          {
            role: "user",
            content: [
              { type: "text", text: prompt },
              { type: "image_url", image_url: { url: `data:image/png;base64,${imageBase64}` } },
            ],
          },
        ],
        max_tokens: opts.maxTokens ?? 2048,
        temperature: opts.temperature ?? 0.1,
      }),
      signal: AbortSignal.timeout(opts.timeoutMs ?? 90_000),
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "NETWORK_ERROR";
    return { ok: false, error: "VLM_TIMEOUT_OR_NETWORK", detail: msg };
  }

  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    return {
      ok: false,
      error: `OCI_UPSTREAM_${res.status}`,
      detail: detail.slice(0, 500),
      model,
    };
  }

  const data = await res.json().catch(() => null);
  if (!data) {
    return { ok: false, error: "OCI_BAD_RESPONSE", model };
  }

  const content: string = data.choices?.[0]?.message?.content ?? "";
  let structured: unknown = null;
  if (content) {
    try {
      structured = JSON.parse(content);
    } catch {
      const match = content.match(/\{[\s\S]*\}/);
      if (match) {
        try {
          structured = JSON.parse(match[0]);
        } catch {
          structured = null;
        }
      }
    }
  }

  return {
    ok: true,
    content,
    structured,
    model,
    usage: data.usage,
  };
}

export interface VLMBatchImage {
  name: string;
  base64: string;
}

export interface VLMBatchResult {
  name: string;
  result: VLMResult;
}

/**
 * Batch VLM extraction with a concurrency limit.
 * Returns one result per input image; failures do not abort the batch.
 */
export async function vlmBatch(
  images: VLMBatchImage[],
  prompt: string,
  concurrency = 3
): Promise<VLMBatchResult[]> {
  const results: VLMBatchResult[] = [];
  for (let i = 0; i < images.length; i += concurrency) {
    const batch = images.slice(i, i + concurrency);
    const settled = await Promise.allSettled(
      batch.map((img) =>
        vlmExtract(img.base64, prompt).then((r) => ({ name: img.name, result: r }))
      )
    );
    for (const s of settled) {
      if (s.status === "fulfilled") {
        results.push(s.value);
      } else {
        results.push({
          name: "unknown",
          result: {
            ok: false,
            error: "BATCH_REJECTED",
            detail: s.reason instanceof Error ? s.reason.message : String(s.reason),
          },
        });
      }
    }
  }
  return results;
}

/** True when OCI credentials are present (does not validate them). */
export function ociVlmConfigured(): boolean {
  return Boolean(API_KEY && REGION);
}
