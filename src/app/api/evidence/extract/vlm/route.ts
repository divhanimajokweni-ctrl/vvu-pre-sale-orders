import { NextRequest, NextResponse } from "next/server";
import fs from "node:fs";
import path from "node:path";

/**
 * VVU ESTATE — In-sandbox VLM extraction route.
 *
 * Uses z-ai-web-dev-sdk (server-side only) to run vision extraction over a
 * field-note page image. The SDK is lazy-loaded inside the handler so it
 * compiles in its own chunk (lower peak memory) and only when the route is
 * actually called.
 *
 * Accepts a data URL, a raw base64 string, or a path relative to /public
 * (e.g. "/field-notes/page-01.png"). The route reads the file server-side
 * and converts it to a data URL before calling the model.
 *
 * Fail-closed: if the SDK is not configured, returns 503 VLM_NOT_CONFIGURED.
 * No fallback provider. No silent degradation.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const DEFAULT_PROMPT =
  "Extract all visible text, titles, source accounts, key concepts, and any diagrams from this page. " +
  "Return JSON with fields: { title, source, category, key_terms: string[], summary, relates_to: string[] }. " +
  "If a field is not present in the image, use null or an empty array. Do not invent content.";

interface VlmRequestBody {
  image?: string;
  prompt?: string;
}

function extToMime(ext: string): string {
  const e = ext.toLowerCase().replace(/^\./, "");
  if (e === "jpg" || e === "jpeg") return "image/jpeg";
  if (e === "webp") return "image/webp";
  if (e === "gif") return "image/gif";
  if (e === "bmp") return "image/bmp";
  return "image/png";
}

/** Resolve an incoming `image` value to a data URL the SDK accepts. */
async function resolveImageDataUrl(image: string): Promise<string> {
  if (image.startsWith("data:")) return image;

  // Server-side file path relative to /public (e.g. "/field-notes/page-01.png")
  if (image.startsWith("/")) {
    const publicRoot = path.resolve(process.cwd(), "public");
    // Strip leading slash so path.resolve treats it as relative to publicRoot
    // (otherwise an absolute-looking segment would escape the public dir).
    const resolved = path.resolve(publicRoot, image.replace(/^\//, ""));
    if (!resolved.startsWith(publicRoot + path.sep) && resolved !== publicRoot) {
      throw new Error("INVALID_PATH");
    }
    if (!fs.existsSync(resolved)) throw new Error("FILE_NOT_FOUND");
    const buf = fs.readFileSync(resolved);
    const mime = extToMime(path.extname(resolved));
    return `data:${mime};base64,${buf.toString("base64")}`;
  }

  // Assume raw base64 — default to png unless a jpeg header is detectable.
  const looksJpeg = /^\/9j\//.test(image);
  const mime = looksJpeg ? "image/jpeg" : "image/png";
  return `data:${mime};base64,${image}`;
}

export async function POST(req: NextRequest) {
  let body: VlmRequestBody;
  try {
    body = (await req.json()) as VlmRequestBody;
  } catch {
    return NextResponse.json(
      { ok: false, error: "INVALID_JSON" },
      { status: 400 }
    );
  }

  const { image, prompt } = body;
  if (!image || typeof image !== "string") {
    return NextResponse.json(
      { ok: false, error: "MISSING_IMAGE" },
      { status: 400 }
    );
  }

  let dataUrl: string;
  try {
    dataUrl = await resolveImageDataUrl(image);
  } catch (e) {
    const msg = e instanceof Error ? e.message : "RESOLVE_FAILED";
    return NextResponse.json(
      { ok: false, error: msg === "INVALID_PATH" ? "INVALID_PATH" : "IMAGE_NOT_READABLE", detail: msg },
      { status: 400 }
    );
  }

  let zai: { chat: { completions: { createVision: (args: unknown) => Promise<unknown> } } };
  try {
    const mod = (await import("z-ai-web-dev-sdk")) as unknown as {
      default: { create: () => Promise<typeof zai> };
    };
    zai = await mod.default.create();
  } catch {
    return NextResponse.json(
      { ok: false, error: "VLM_NOT_CONFIGURED", detail: "z-ai-web-dev-sdk not initialised" },
      { status: 503 }
    );
  }

  try {
    const response = (await zai.chat.completions.createVision({
      messages: [
        {
          role: "user",
          content: [
            { type: "text", text: prompt || DEFAULT_PROMPT },
            { type: "image_url", image_url: { url: dataUrl } },
          ],
        },
      ],
      thinking: { type: "disabled" },
    })) as { choices?: { message?: { content?: string } }[] };

    const content: string = response.choices?.[0]?.message?.content ?? "";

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

    return NextResponse.json({
      ok: true,
      raw: content,
      structured,
      model: "zai-vlm",
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "VLM_CALL_FAILED";
    return NextResponse.json(
      { ok: false, error: "VLM_UPSTREAM_ERROR", detail: msg.slice(0, 500) },
      { status: 502 }
    );
  }
}
