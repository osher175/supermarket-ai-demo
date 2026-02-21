import { NextResponse } from "next/server";
import { buildCartFromText } from "@/lib/api/cartBuildHandler";

export async function POST(req: Request) {
  let body: { text?: string } = {};
  try {
    body = await req.json();
  } catch {
    body = {};
  }

  const text = String(body?.text ?? "").trim();
  if (!text) {
    return NextResponse.json(
      { error: "אין טקסט רשימת קניות" },
      { status: 400 }
    );
  }

  try {
    const response = await buildCartFromText({ text });
    return NextResponse.json(response);
  } catch (e) {
    const message = e instanceof Error ? e.message : "";
    if (message === "NO_VALID_ITEMS") {
      return NextResponse.json(
        { error: "לא נמצאו פריטים תקינים ברשימה" },
        { status: 400 }
      );
    }
    if (message === "MISSING_TEXT") {
      return NextResponse.json(
        { error: "אין טקסט רשימת קניות" },
        { status: 400 }
      );
    }
    throw e;
  }
}
