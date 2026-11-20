import { NextRequest, NextResponse } from "next/server";
import { vlmExtract, vlmBatch, ociVlmConfigured } from "@/lib/vlm/oci-client";

/**
 * VVU ESTATE — Production VLM extraction route (Oracle OCI Generative AI).
 *
 * Accepts either a single image or a batch (max MAX_IMAGES_PER_CALL).
 * Fail-closed: returns 503 VLM_NOT_CONFIGURED when OCI creds are absent.
 *
 * Single-image shape:
 *   POST { image: "<base64>", prompt?: string } -> { ok, content, structured, ... }
 *
 * Batch shape:
 *   POST { images: [{name, base64}], prompt?: string } -> { ok, partial, results[] }
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_IMAGES_PER_CALL = 10;

interface SingleBody {
  image?: string;
  images?: { name: string; base64: string }[];
  prompt?: string;
}

const DEFAULT_PROMPT =
  "Extract all text, titles, key concepts. Return JSON: { title, source, category, key_terms: string[], summary }.";

export async function POST(req: NextRequest) {
  if (!ociVlmConfigured()) {
    return NextResponse.json(
      {
        ok: false,
        error: "VLM_NOT_CONFIGURED",
        detail: "OCI_GENAI_KEY and/or OCI_GENAI_REGION not set",
      },
      { status: 503 }
    );
  }

  let body: SingleBody;
  try {
    body = (await req.json()) as SingleBody;
  } catch {
    return NextResponse.json({ ok: false, error: "INVALID_JSON" }, { status: 400 });
  }

  const prompt = body.prompt || DEFAULT_PROMPT;

  // Batch path
  if (Array.isArray(body.images)) {
    if (body.images.length === 0) {
      return NextResponse.json({ ok: false, error: "MISSING_IMAGES" }, { status: 400 });
    }
    if (body.images.length > MAX_IMAGES_PER_CALL) {
      return NextResponse.json(
        { ok: false, error: "TOO_MANY_IMAGES", max: MAX_IMAGES_PER_CALL },
        { status: 400 }
      );
    }
    const results = await vlmBatch(body.images, prompt);
    const allOk = results.every((r) => r.result.ok);
    const someOk = results.some((r) => r.result.ok);
    return NextResponse.json(
      { ok: allOk, partial: !allOk && someOk, results },
      { status: allOk ? 200 : 207 }
    );
  }

  // Single-image path
  if (typeof body.image !== "string" || body.image.length === 0) {
    return NextResponse.json({ ok: false, error: "MISSING_IMAGE" }, { status: 400 });
  }
  const result = await vlmExtract(body.image, prompt);
  return NextResponse.json(result, { status: result.ok ? 200 : 502 });
}
