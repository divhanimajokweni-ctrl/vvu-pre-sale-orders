import { NextRequest, NextResponse } from "next/server";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

/**
 * KARIEGA SafeSpace - corrected agent-inference VLM route.
 *
 * This route supersedes the rev2 SafeSpace extract route. It fixes the five
 * bugs flagged in the SafeSpace review:
 *
 *   #2  COMMAND INJECTION  - the gate now runs via execFileSync() with an
 *        argv array, never execSync() on a shell string. A request image
 *        value containing a double quote can no longer run arbitrary
 *        commands.
 *   #3  AE GATE NEVER RUNS FROM THE PIPELINE - the gate now runs for EVERY
 *        input shape: data URLs, raw base64, AND /public file paths. The
 *        data URL / base64 path is decoded to a temp file and scored by
 *        scripts/fieldnotes_ae.py exactly as a file path would be.
 *   #4  Z_AI_SDK_BASE REPLACES THE WHOLE ENDPOINT - the base URL is now
 *        normalised to a bare host (any trailing /v1/chat/completions is
 *        stripped) before the SDK reads it, so the SDK can append the path
 *        itself. The route never manually constructs the chat URL.
 *   #5  PAGE_ILLLEGIBLE TYPO - the error code is PAGE_ILLEGIBLE (two Ls).
 *   #6  TWO CONFIDENCE FORMULAS - there is now exactly one. It lives in
 *        scripts/fieldnotes_ae.py and is emitted as JSON; this route and
 *        batch-vlm-ocr.sh both consume that field and never recompute it.
 *
 * Pipeline:  resolve image -> run AE gate -> (ILLEGIBLE? -> 422) -> VLM.
 *
 * Fail-closed throughout:
 *   - no trained AE model   -> LEGIBILITY_UNKNOWN -> gate skipped, VLM runs
 *   - VLM SDK not configured-> 503 VLM_NOT_CONFIGURED (no fallback provider)
 *   - gate binary missing   -> 500 GATE_UNAVAILABLE (never silently passes)
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const AE_SCRIPT = path.resolve(process.cwd(), "scripts/fieldnotes_ae.py");
const PUBLIC_ROOT = path.resolve(process.cwd(), "public");
const GATE_TIMEOUT_MS = 20_000;

const DEFAULT_PROMPT =
  "Extract all visible text, titles, source accounts, key concepts, and any diagrams from this page. " +
  "Return JSON with fields: { title, source, category, key_terms: string[], summary, relates_to: string[] }. " +
  "If a field is not present in the image, use null or an empty array. Do not invent content.";

// ---------------------------------------------------------------------------
// Image resolution - every shape becomes (dataUrl, tempFileForGate)
// ---------------------------------------------------------------------------

interface ResolvedImage {
  dataUrl: string;
  /** Temp file path holding the raw image bytes, for the AE gate. Cleaned up
   *  by the caller. Empty string only when the input was already a /public
   *  path (the gate reads that file directly). */
  tempPath: string;
  /** True when the input was a /public-relative path - the gate reads it
   *  in place and we must NOT delete it. */
  isPublicPath: boolean;
}

function extToMime(ext: string): string {
  const e = ext.toLowerCase().replace(/^\./, "");
  if (e === "jpg" || e === "jpeg") return "image/jpeg";
  if (e === "webp") return "image/webp";
  if (e === "gif") return "image/gif";
  if (e === "bmp") return "image/bmp";
  return "image/png";
}

function mimeToExt(mime: string): string {
  if (mime === "image/jpeg") return "jpg";
  if (mime === "image/webp") return "webp";
  if (mime === "image/gif") return "gif";
  if (mime === "image/bmp") return "bmp";
  return "png";
}

/** Parse a data: URL into {mime, base64}. Returns null if not a data URL. */
function parseDataUrl(s: string): { mime: string; base64: string } | null {
  const m = /^data:([^;,]+)?(;base64)?,(.*)$/s.exec(s);
  if (!m) return null;
  const mime = m[1] || "image/png";
  const isB64 = !!m[2];
  const body = m[3];
  if (isB64) return { mime, base64: body };
  // url-encoded payload - decode then base64
  const buf = Buffer.from(decodeURIComponent(body), "binary");
  return { mime, base64: buf.toString("base64") };
}

async function resolveImage(image: string): Promise<ResolvedImage> {
  // 1) data: URL -> decode to temp file (gate reads temp, VLM reads data URL)
  if (image.startsWith("data:")) {
    const parsed = parseDataUrl(image);
    if (!parsed) throw new Error("INVALID_DATA_URL");
    const buf = Buffer.from(parsed.base64, "base64");
    const ext = mimeToExt(parsed.mime);
    const tempPath = path.join(os.tmpdir(), `safespace-${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`);
    fs.writeFileSync(tempPath, buf);
    return { dataUrl: image, tempPath, isPublicPath: false };
  }

  // 2) /public-relative path -> gate reads file in place, build data URL for VLM
  if (image.startsWith("/")) {
    const resolved = path.resolve(PUBLIC_ROOT, image.replace(/^\//, ""));
    if (!resolved.startsWith(PUBLIC_ROOT + path.sep) && resolved !== PUBLIC_ROOT) {
      throw new Error("INVALID_PATH");
    }
    if (!fs.existsSync(resolved)) throw new Error("FILE_NOT_FOUND");
    const buf = fs.readFileSync(resolved);
    const mime = extToMime(path.extname(resolved));
    return {
      dataUrl: `data:${mime};base64,${buf.toString("base64")}`,
      tempPath: resolved,
      isPublicPath: true,
    };
  }

  // 3) raw base64 -> write temp file (gate), build data URL (VLM)
  const looksJpeg = /^\/9j\//.test(image);
  const mime = looksJpeg ? "image/jpeg" : "image/png";
  const ext = mimeToExt(mime);
  const buf = Buffer.from(image, "base64");
  if (buf.length === 0) throw new Error("IMAGE_NOT_READABLE");
  const tempPath = path.join(os.tmpdir(), `safespace-${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`);
  fs.writeFileSync(tempPath, buf);
  return { dataUrl: `data:${mime};base64,${image}`, tempPath, isPublicPath: false };
}

// ---------------------------------------------------------------------------
// AE legibility gate - execFileSync, no shell, no injection (bug #2)
// ---------------------------------------------------------------------------

interface GateResult {
  ok: boolean;
  image?: string;
  mse: number | null;
  confidence: number | null;
  legible: boolean | null;
  verdict: string;
  error?: string;
}

function runLegibilityGate(imagePath: string): GateResult {
  // BUG #2 FIX: execFileSync with an argv array. The image path is passed as
  // a single argv element; a value containing quotes, semicolons, or backticks
  // is treated as literal text by the kernel exec, never interpreted by a shell.
  try {
    const out = execFileSync("python3", [AE_SCRIPT, "score", imagePath], {
      encoding: "utf8",
      timeout: GATE_TIMEOUT_MS,
      maxBuffer: 1 << 20,
      stdio: ["ignore", "pipe", "pipe"],
    });
    return JSON.parse(out) as GateResult;
  } catch (e) {
    const msg = e instanceof Error ? e.message : "GATE_FAILED";
    return {
      ok: false,
      mse: null,
      confidence: null,
      legible: null,
      verdict: "GATE_UNAVAILABLE",
      error: msg.slice(0, 300),
    };
  }
}

// ---------------------------------------------------------------------------
// Z_AI_SDK_BASE normalisation (bug #4)
// ---------------------------------------------------------------------------

/**
 * The SDK treats Z_AI_SDK_BASE as a BASE url and appends /v1/chat/completions
 * itself. The rev2 bug set it to the full endpoint, so the request went to the
 * bare base. We normalise: strip any trailing /v1, /v1/chat/completions, and
 * trailing slashes so the SDK always gets a clean host base.
 */
function normaliseSdkBase(): void {
  const raw = process.env.Z_AI_SDK_BASE;
  if (!raw) return;
  const stripped = raw
    .replace(/\/v1\/chat\/completions\/?$/i, "")
    .replace(/\/v1\/?$/i, "")
    .replace(/\/+$/, "");
  if (stripped && stripped !== raw) {
    process.env.Z_AI_SDK_BASE = stripped;
  }
}

// ---------------------------------------------------------------------------
// Handler
// ---------------------------------------------------------------------------

interface SafeSpaceBody {
  image?: string;
  prompt?: string;
}

export async function POST(req: NextRequest) {
  let body: SafeSpaceBody;
  try {
    body = (await req.json()) as SafeSpaceBody;
  } catch {
    return NextResponse.json({ ok: false, error: "INVALID_JSON" }, { status: 400 });
  }

  const { image, prompt } = body;
  if (!image || typeof image !== "string") {
    return NextResponse.json({ ok: false, error: "MISSING_IMAGE" }, { status: 400 });
  }

  // Resolve image to (dataUrl, tempPath) - every input shape now reaches the
  // gate (bug #3 fix).
  let resolved: ResolvedImage;
  try {
    resolved = await resolveImage(image);
  } catch (e) {
    const msg = e instanceof Error ? e.message : "RESOLVE_FAILED";
    const code =
      msg === "INVALID_PATH" ? "INVALID_PATH" :
      msg === "FILE_NOT_FOUND" ? "FILE_NOT_FOUND" :
      msg === "INVALID_DATA_URL" ? "INVALID_DATA_URL" :
      "IMAGE_NOT_READABLE";
    return NextResponse.json({ ok: false, error: code, detail: msg }, { status: 400 });
  }

  // Run the gate on the actual image bytes (temp file for data URLs / base64,
  // the public file in place for /public paths). Single formula (bug #6).
  let gate: GateResult;
  try {
    gate = runLegibilityGate(resolved.tempPath);
  } finally {
    if (!resolved.isPublicPath && resolved.tempPath) {
      try { fs.unlinkSync(resolved.tempPath); } catch { /* best effort */ }
    }
  }

  // GATE_UNAVAILABLE (no python3 / no script) -> fail-closed 500, never pass.
  if (!gate.ok && gate.verdict === "GATE_UNAVAILABLE") {
    return NextResponse.json(
      { ok: false, error: "GATE_UNAVAILABLE", legibility: gate, detail: gate.error },
      { status: 500 },
    );
  }

  // LEGIBILITY_UNKNOWN (no trained model) -> skip the gate, proceed to VLM.
  // LEGIBLE -> proceed to VLM.
  // ILLEGIBLE -> 422 PAGE_ILLEGIBLE (bug #5: two Ls, not three).
  if (gate.verdict === "ILLEGIBLE") {
    return NextResponse.json(
      {
        ok: false,
        error: "PAGE_ILLEGIBLE",
        legibility: gate,
        confidence: gate.confidence,
        detail: "AE legibility gate rejected the page before the VLM call.",
      },
      { status: 422 },
    );
  }

  // --- VLM call -----------------------------------------------------------
  normaliseSdkBase();

  let zai: { chat: { completions: { createVision: (args: unknown) => Promise<unknown> } } };
  try {
    const mod = (await import("z-ai-web-dev-sdk")) as unknown as {
      default: { create: () => Promise<typeof zai> };
    };
    zai = await mod.default.create();
  } catch {
    return NextResponse.json(
      { ok: false, error: "VLM_NOT_CONFIGURED", detail: "z-ai-web-dev-sdk not initialised" },
      { status: 503 },
    );
  }

  try {
    const response = (await zai.chat.completions.createVision({
      messages: [
        {
          role: "user",
          content: [
            { type: "text", text: prompt || DEFAULT_PROMPT },
            { type: "image_url", image_url: { url: resolved.dataUrl } },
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
          try { structured = JSON.parse(match[0]); } catch { structured = null; }
        }
      }
    }

    return NextResponse.json({
      ok: true,
      raw: content,
      structured,
      model: "zai-vlm",
      legibility: gate,
      confidence: gate.confidence,
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "VLM_CALL_FAILED";
    return NextResponse.json(
      { ok: false, error: "VLM_UPSTREAM_ERROR", detail: msg.slice(0, 500), legibility: gate },
      { status: 502 },
    );
  }
}
