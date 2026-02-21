import { NextResponse } from "next/server";
import { buildCart } from "@/lib/cartBuilder";
import products from "@/data/products.json";

type ParsedItem = { query: string; qty: number };

type Product = {
  id: string | number;
  name?: string;
  price: number;
  sub_group?: string | null;
  in_stock?: boolean;
};

type CartLine = {
  query: string;
  qty: number;
  matched: boolean;
  product: Product | null;
  suggestions: Product[];
};

function normalize(s: string): string {
  return String(s ?? "")
    .toLowerCase()
    // הסרת ניקוד בעברית אם יש
    .replace(/[\u0591-\u05C7]/g, "")
    // החלפת תווי מפריד לרווח
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function parseLine(line: string): ParsedItem | null {
  const t = line.trim();
  if (!t) return null;

  let qty = 1;
  let query = t;

  // "מלפפון x2" / "מלפפון*2" (גם עם רווחים)
  const m1 = t.match(/(.+?)\s*(?:x|\*|X)\s*(\d+)\s*$/);
  if (m1) {
    query = m1[1].trim();
    qty = Math.max(1, Number(m1[2]) || 1);
    return { query, qty };
  }

  // "2 מלפפון"
  const m2 = t.match(/^(\d+)\s+(.+)$/);
  if (m2) {
    qty = Math.max(1, Number(m2[1]) || 1);
    query = m2[2].trim();
    return { query, qty };
  }

  return { query, qty };
}

/**
 * מפצל רשימה רצופה לפריטים: שורות/פסיקים, " ו " (ו' החיבור), ובמקרה של כמה מילים בלי מספרים — לפי רווח.
 */
function splitToListParts(raw: string): string[] {
  const trimmed = String(raw ?? "").trim();
  if (!trimmed) return [];

  const byNewlineCommaAnd = trimmed
    .split(/\n|,|\s+ו\s*/)
    .map((s) => s.trim().replace(/^ו(?=\S)/, "").trim())
    .filter(Boolean);

  const out: string[] = [];
  for (const part of byNewlineCommaAnd) {
    const hasNumber = /\d/.test(part);
    const words = part.split(/\s+/).filter(Boolean);
    if (!hasNumber && words.length >= 2) {
      for (const w of words) {
        if (w.length >= 2) out.push(w);
      }
    } else {
      out.push(part);
    }
  }
  return out;
}

function parseShoppingText(text: string): ParsedItem[] {
  const parts = splitToListParts(text);

  const items: ParsedItem[] = [];
  for (const p of parts) {
    const it = parseLine(p);
    if (it && normalize(it.query)) items.push(it);
  }

  // איחוד כפילויות לפי normalize(query)
  const map = new Map<string, { queryOriginal: string; qty: number }>();
  for (const it of items) {
    const key = normalize(it.query);
    const prev = map.get(key);
    if (!prev) {
      map.set(key, { queryOriginal: it.query, qty: it.qty });
    } else {
      map.set(key, { queryOriginal: prev.queryOriginal, qty: prev.qty + it.qty });
    }
  }

  return Array.from(map.values()).map((v) => ({ query: v.queryOriginal, qty: v.qty }));
}

/* ============================= */
/* 💰 מנוע חיסכון               */
/* ============================= */

const catalog = (products as unknown as Product[]).filter(
  (p) => p && typeof p.price === "number" && Number.isFinite(p.price)
);

function isInStock(p: Product): boolean {
  // ברירת מחדל: במלאי, אלא אם in_stock === false
  return p.in_stock !== false;
}

function findCheaperAlternatives(original: Product) {
  const group = original.sub_group ?? null;
  if (!group) return [];

  return catalog
    .filter(
      (p) =>
        p.sub_group === group &&
        p.id !== original.id &&
        isInStock(p) &&
        typeof p.price === "number" &&
        Number.isFinite(p.price)
    )
    .map((p) => {
      const unitDiffRaw = original.price - p.price;
      const unitDiff = Number(unitDiffRaw.toFixed(2));
      return { ...p, unitDiff };
    })
    .filter((p) => p.unitDiff > 0)
    .sort((a, b) => b.unitDiff - a.unitDiff)
    .slice(0, 2);
}

function calculateSavings(cartLines: CartLine[]) {
  const savingsList: Array<{
    query: string;
    qty: number;
    original: Product;
    alternatives: Array<Product & { unitDiff: number }>;
    bestAlternative: (Product & { unitDiff: number }) | null;
    savingsPerUnit: number;
    savingsTotal: number;
  }> = [];

  for (const line of cartLines) {
    const original = line.product;
    if (!original) continue;

    // אם אין sub_group אי אפשר להשוות "באופן הוגן"
    const alternatives = findCheaperAlternatives(original);
    if (alternatives.length === 0) continue;

    const qty = Math.max(1, Number(line.qty) || 1);
    const best = alternatives[0] ?? null;

    const savingsPerUnit = best ? best.unitDiff : 0;
    const savingsTotal = Number((savingsPerUnit * qty).toFixed(2));

    savingsList.push({
      query: line.query,
      qty,
      original,
      alternatives,
      bestAlternative: best,
      savingsPerUnit: Number(savingsPerUnit.toFixed(2)),
      savingsTotal,
    });
  }

  const totalSavings = Number(
    savingsList.reduce((sum, s) => sum + s.savingsTotal, 0).toFixed(2)
  );

  return { savingsList, totalSavings };
}

/* ============================= */
/* 🚀 API                        */
/* ============================= */

export async function POST(req: Request) {
  let body: any = {};
  try {
    body = await req.json();
  } catch {
    body = {};
  }

  const text = String(body?.text ?? "").trim();
  if (!text) {
    return NextResponse.json({ error: "חסרה רשימת קניות" }, { status: 400 });
  }

  const items = parseShoppingText(text);
  if (items.length === 0) {
    return NextResponse.json({ error: "לא נמצאו פריטים ברשימה" }, { status: 400 });
  }

  const plan = { items };

  // מצופה: buildCart מחזיר { cart: CartLine[], total: number, ... }
  const mapped = buildCart(plan as any) as { cart: CartLine[]; total: number };

  const { savingsList, totalSavings } = calculateSavings(mapped.cart);

  return NextResponse.json({
    rawText: text,
    items,
    cart: mapped.cart,
    total: mapped.total,
    savings: savingsList,
    totalSavings,
  });
}