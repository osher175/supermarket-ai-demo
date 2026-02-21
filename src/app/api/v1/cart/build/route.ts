import { NextResponse } from "next/server";
import { buildCartFromText } from "@/lib/api/cartBuildHandler";

export const dynamic = "force-dynamic";

function generateTraceId(): string {
  if (typeof crypto !== "undefined" && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  const hex = "0123456789abcdef";
  let s = "";
  for (let i = 0; i < 32; i++) s += hex[Math.floor(Math.random() * 16)];
  return `${s.slice(0, 8)}-${s.slice(8, 12)}-4${s.slice(13, 16)}-a${s.slice(17, 20)}-${s.slice(20, 32)}`;
}

function getBearerToken(req: Request): string | null {
  const auth = req.headers.get("Authorization");
  if (!auth || !auth.startsWith("Bearer ")) return null;
  return auth.slice(7).trim() || null;
}

function validateBody(
  body: unknown
): { ok: true; branch_id: string; text: string } | { ok: false; error: string } {
  if (body == null || typeof body !== "object") {
    return { ok: false, error: "Body must be a JSON object" };
  }
  const o = body as Record<string, unknown>;
  if (typeof o.branch_id !== "string" || !o.branch_id.trim()) {
    return { ok: false, error: "branch_id is required and must be a non-empty string" };
  }
  if (typeof o.text !== "string" || !o.text.trim()) {
    return { ok: false, error: "text is required and must be a non-empty string" };
  }
  return {
    ok: true,
    branch_id: String(o.branch_id).trim(),
    text: String(o.text).trim(),
  };
}

export async function POST(req: Request) {
  const trace_id = generateTraceId();

  const token = getBearerToken(req);
  const apiKey = process.env.SMARTCART_API_KEY;
  if (!apiKey || token !== apiKey) {
    return NextResponse.json(
      { error: "Unauthorized", trace_id },
      { status: 401 }
    );
  }

  let body: unknown = {};
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON body", trace_id },
      { status: 400 }
    );
  }

  const validated = validateBody(body);
  if (!validated.ok) {
    return NextResponse.json(
      { error: validated.error, trace_id },
      { status: 400 }
    );
  }

  try {
    const result = await buildCartFromText({
      text: validated.text,
      branch_id: validated.branch_id,
    });
    return NextResponse.json({
      trace_id,
      cartLines: result.cartLines,
      summary: result.summary,
      savingsSuggestions: result.savingsSuggestions,
    });
  } catch (e) {
    const message = e instanceof Error ? e.message : "Internal Server Error";
    if (message === "MISSING_TEXT" || message === "NO_VALID_ITEMS") {
      return NextResponse.json(
        {
          error:
            message === "MISSING_TEXT"
              ? "text is required"
              : "No valid items parsed from text",
          trace_id,
        },
        { status: 400 }
      );
    }
    return NextResponse.json(
      { error: "Internal Server Error", trace_id },
      { status: 500 }
    );
  }
}
