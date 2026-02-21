import { NextResponse } from "next/server";
import { buildCart } from "@/lib/cartBuilder";
import products from "@/data/products.json";
import {
  parseLineSemantics,
  getSpecificityLevel,
  getReasonNeedsChoice,
  isEquivalent,
  filterCandidatesByParsed,
  sortAndSliceOptions,
} from "@/lib/smartCartEngine";
import type {
  CartBuildResponse,
  CartLineResponse,
  CartBuildSummary,
  SavingsSuggestion,
  CartLineProduct,
  CartLineOption,
  ParsedLine,
} from "@/lib/demoCartTypes";

type Product = {
  id: string | number;
  name?: string;
  price: number;
  sub_group?: string | null;
  in_stock?: boolean;
  brand?: string;
  category?: string;
  size?: string;
};

type CartLine = {
  query: string;
  qty: number;
  matched: boolean;
  product: Product | null;
  requires_choice?: boolean;
  choices?: Product[];
  suggestions: Product[];
};

function normalize(s: string): string {
  return String(s ?? "")
    .toLowerCase()
    .replace(/[\u0591-\u05C7]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function parseLine(line: string): { query: string; qty: number } | null {
  const t = line.trim();
  if (!t) return null;
  let qty = 1;
  let query = t;
  const m1 = t.match(/(.+?)\s*(?:x|\*|X)\s*(\d+)\s*$/);
  if (m1) {
    query = m1[1].trim();
    qty = Math.max(1, Number(m1[2]) || 1);
    return { query, qty };
  }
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

function parseShoppingText(text: string): { query: string; qty: number }[] {
  const parts = splitToListParts(text);
  const items: { query: string; qty: number }[] = [];
  for (const p of parts) {
    const it = parseLine(p);
    if (it && normalize(it.query)) items.push(it);
  }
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

const catalog = (products as unknown as Product[]).filter(
  (p) => p && typeof p.price === "number" && Number.isFinite(p.price)
);

function isInStock(p: Product): boolean {
  return p.in_stock !== false;
}

function toCartLineProduct(p: Product): CartLineProduct {
  return {
    id: String(p.id),
    name: p.name ?? "",
    price: Number(p.price),
    brand: p.brand,
    category: p.category,
    size: p.size,
  };
}

function toCartLineOption(p: Product): CartLineOption {
  return {
    id: String(p.id),
    name: p.name ?? "",
    price: Number(p.price),
    brand: p.brand,
    size: p.size,
  };
}

const knownBrands = [...new Set(catalog.map((p) => p.brand).filter(Boolean))] as string[];

/** Real candidate set: same sub_group (family), in stock. */
function getFamily(product: Product | null): Product[] {
  if (!product?.sub_group) return [];
  return catalog.filter(
    (p) => p.sub_group === product.sub_group && isInStock(p)
  );
}

/** Fallback when sub_group missing: same category. */
function getFamilyByCategory(product: Product | null): Product[] {
  if (!product?.category) return [];
  return catalog.filter(
    (p) => p.category === product.category && isInStock(p)
  );
}

export async function POST(req: Request) {
  let body: { text?: string } = {};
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
  const { cart, total } = buildCart(plan as { items: { query: string; qty: number }[] }) as {
    cart: CartLine[];
    total: number;
  };

  const cartLines: CartLineResponse[] = cart.map((line, i) => {
    const lineId = `line-${i}`;
    const parsed = parseLineSemantics(line.query, line.qty, knownBrands);
    const level = getSpecificityLevel(parsed);
    const brandLocked = !!parsed.brand;

    const candidates = line.choices?.length
      ? line.choices.filter(isInStock)
      : line.suggestions?.length
        ? line.suggestions.filter(isInStock)
        : [];
    const filtered = filterCandidatesByParsed(candidates, parsed);
    const { options: sortedOptions, hasMore } = sortAndSliceOptions(
      filtered.length ? filtered : candidates,
      parsed
    );
    const options = sortedOptions.length
      ? sortedOptions.slice(0, 8).map(toCartLineOption)
      : candidates.slice(0, 8).map(toCartLineOption);
    let hasMoreOptions = hasMore || (candidates.length > 8);

    let status: "autoSelected" | "needsChoice";
    let selectedProduct: CartLineProduct | undefined;
    let reason: string;

    // --- FIX 1: Level 3 unique-match uses REAL candidate set (not [line.product]). ---
    if (level === 3 && line.matched && line.product) {
      const candidateSet =
        getFamily(line.product).length > 0
          ? getFamily(line.product)
          : getFamilyByCategory(line.product);
      const filteredCandidates = filterCandidatesByParsed(candidateSet, parsed);

      if (filteredCandidates.length === 1) {
        status = "autoSelected";
        selectedProduct = toCartLineProduct(filteredCandidates[0]);
        reason = "high_confidence_single_candidate";
      } else {
        status = "needsChoice";
        reason =
          filteredCandidates.length > 1
            ? getReasonNeedsChoice(parsed, 3)
            : "missing_pack_or_size_or_no_match";
        const { options: subOpts, hasMore: subHasMore } = sortAndSliceOptions(
          filteredCandidates.length ? filteredCandidates : candidateSet,
          parsed
        );
        options.length = 0;
        options.push(...subOpts.slice(0, 8).map(toCartLineOption));
        hasMoreOptions = subHasMore || filteredCandidates.length > 8;
      }
    } else if (level === 2 || level === 1) {
      status = "needsChoice";
      reason = getReasonNeedsChoice(parsed, level);
      if (!options.length && candidates.length) {
        options.length = 0;
        options.push(...candidates.slice(0, 8).map(toCartLineOption));
      }
    } else if (line.matched && line.product && !line.requires_choice) {
      status = "autoSelected";
      selectedProduct = toCartLineProduct(line.product);
      reason = "high_confidence_single_candidate";
    } else {
      status = "needsChoice";
      reason = line.matched
        ? getReasonNeedsChoice(parsed, level)
        : "no_match";
    }

    // (FIX 1: level 3 uses real candidate set; single => autoSelected, else needsChoice)
    return {
      lineId,
      original: line.query,
      status,
      specificityLevel: level,
      brandLocked,
      parsed,
      selectedProduct,
      options: options.length ? options : undefined,
      hasMoreOptions: options.length ? hasMoreOptions : false,
      reason,
    };
  });

  let totalSavedPotential = 0;
  let totalSavedPotentialIncludingLocked = 0;
  const savingsSuggestions: SavingsSuggestion[] = [];

  for (let i = 0; i < cart.length; i++) {
    const respLine = cartLines[i];
    if (respLine.status !== "autoSelected" || !respLine.selectedProduct) continue;

    const line = cart[i];
    const current = line.product;
    if (!current) continue;

    const qty = respLine.parsed.qty;
    const family = getFamily(current);
    let cheapestEquivalent: Product | null = null;
    let cheapestPrice = current.price;

    for (const p of family) {
      if (p.id === current.id) continue;
      if (!isEquivalent(p, current, respLine.parsed)) continue;
      if (p.price >= cheapestPrice) continue;
      cheapestPrice = p.price;
      cheapestEquivalent = p;
    }

    if (!cheapestEquivalent) continue;

    const delta = Number(((current.price - cheapestEquivalent.price) * qty).toFixed(2));
    if (delta <= 0) continue;

    const softSuggestion = respLine.brandLocked;
    if (!softSuggestion) totalSavedPotential += delta;
    totalSavedPotentialIncludingLocked += delta;

    savingsSuggestions.push({
      lineId: respLine.lineId,
      currentProduct: {
        id: String(current.id),
        name: current.name ?? "",
        price: Number(current.price),
      },
      suggestedProduct: {
        id: String(cheapestEquivalent.id),
        name: cheapestEquivalent.name ?? "",
        price: Number(cheapestEquivalent.price),
      },
      delta,
      softSuggestion,
    });
  }

  totalSavedPotential = Number(totalSavedPotential.toFixed(2));
  totalSavedPotentialIncludingLocked = Number(totalSavedPotentialIncludingLocked.toFixed(2));

  const summary: CartBuildSummary = {
    totalPrice: total,
    totalSavedPotential,
    totalSavedPotentialIncludingLocked,
    savingPercent:
      total > 0 && totalSavedPotential > 0
        ? Math.round((totalSavedPotential / total) * 1000) / 10
        : undefined,
  };

  const response: CartBuildResponse = {
    cartLines,
    summary,
    savingsSuggestions,
  };

  return NextResponse.json(response);
}
