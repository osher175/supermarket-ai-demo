/**
 * Smart Cart Engine: line specificity, parsed semantics, strict equivalence for savings.
 * Used by POST /api/cart/build. Does not replace parsing (parseShoppingText stays in route).
 */

import type { ParsedLine, SpecificityLevel } from "@/lib/demoCartTypes";

export type ProductLike = {
  id: string | number;
  name?: string;
  price: number;
  sub_group?: string | null;
  brand?: string;
  size?: string;
  in_stock?: boolean;
};

const NORMALIZE_RE = /[\u0591-\u05C7]/g;
const SPACE_RE = /[^\p{L}\p{N}]+/gu;

function normalize(s: string): string {
  return String(s ?? "")
    .toLowerCase()
    .replace(NORMALIZE_RE, "")
    .replace(SPACE_RE, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Extract brand from text by checking against known brands (pass from catalog) */
function extractBrand(query: string, knownBrands: string[]): string | undefined {
  const q = normalize(query);
  for (const b of knownBrands) {
    if (!b) continue;
    const bNorm = normalize(b);
    if (bNorm && q.includes(bNorm)) return b;
  }
  return undefined;
}

/** Percent and variant attributes from query */
function extractAttrs(query: string): string[] {
  const out = new Set<string>();
  const percentMatches = query.match(/\b(\d{1,2})\s*%\b/g);
  if (percentMatches) {
    for (const m of percentMatches) out.add(m.replace(/\s+/g, "").toLowerCase());
  }
  const tokens = ["זירו", "דיאט", "ללא לקטוז", "ללא־לקטוז", "מקס"];
  const q = normalize(query);
  for (const t of tokens) {
    if (q.includes(normalize(t))) out.add(t);
  }
  return Array.from(out);
}

/** Pack/size hint: "שישייה", "1ל", "1 ליטר", "250ג", "קילו" etc. */
function extractPack(query: string): string | undefined {
  const q = query;
  const patterns = [
    /\bשישייה\b/i,
    /\b(?:מארז|חבילה)\s*(?:של\s*)?(\d+)/i,
    /\b(\d+(?:\.\d+)?)\s*(?:ליטר|ל'|ליטרים)\b/i,
    /\b(\d+(?:\.\d+)?)\s*(?:ק\"?ג|קג)\b/i,
    /\b(\d+)\s*(?:גרם?|ג\')\b/i,
    /\b(\d+)\s*מ\"?ל\b/i,
    /\b(\d+)x(\d+)/i,
  ];
  for (const re of patterns) {
    const m = q.match(re);
    if (m) return m[0].replace(/\s+/g, "").trim();
  }
  return undefined;
}

/** Base = normalized query without numbers for size (simplified: first meaningful tokens) */
function extractBase(query: string): string {
  return normalize(query);
}

/**
 * Parse line semantics from raw query (and qty from item).
 * knownBrands should be from catalog for brand detection.
 */
export function parseLineSemantics(
  query: string,
  qty: number,
  knownBrands: string[]
): ParsedLine {
  const base = extractBase(query);
  const brand = extractBrand(query, knownBrands);
  const attrs = extractAttrs(query);
  const pack = extractPack(query);

  return {
    base,
    brand: brand || undefined,
    attrs: attrs.length ? attrs : undefined,
    pack: pack || undefined,
    qty: Math.max(1, qty),
  };
}

/**
 * Specificity level:
 * - 3 (locked): brand and/or very specific variant (e.g. קוטג תנובה 5%, פפסי מקס שישייה)
 * - 2 (constrained): base + one constraint (variant OR size/pack)
 * - 1 (generic): only base
 */
export function getSpecificityLevel(parsed: ParsedLine): SpecificityLevel {
  const hasBrand = !!parsed.brand;
  const hasAttrs = !!(parsed.attrs && parsed.attrs.length > 0);
  const hasPack = !!parsed.pack;

  if (hasBrand && (hasAttrs || hasPack)) return 3;
  if (hasBrand) return 3;
  if (hasAttrs && hasPack) return 3;
  if (hasAttrs || hasPack) return 2;
  return 1;
}

export function getReasonNeedsChoice(
  parsed: ParsedLine,
  level: SpecificityLevel
): string {
  if (level === 1) return "missing_brand_and_variant";
  if (level === 2) {
    if (parsed.attrs?.length && !parsed.pack) return "missing_pack_or_size";
    if (parsed.pack && !parsed.attrs?.length) return "missing_variant";
    return "ambiguous_constraint";
  }
  return "multiple_candidates_same_brand_variant";
}

/** Normalize size for comparison (e.g. "1ל" vs "1L") */
function normalizeSize(s: string | undefined): string {
  if (!s) return "";
  return s
    .replace(/\s+/g, "")
    .toLowerCase()
    .replace(/ליטר|ל'/g, "l")
    .replace(/ק\"?ג|קג/g, "kg");
}

/**
 * Strict equivalence for Save More:
 * - Same base product family (same sub_group)
 * - Same pack/size when parsed has pack or product has size
 * - Same key attributes when present in parsed line
 */
export function isEquivalent(
  a: ProductLike,
  b: ProductLike,
  parsed: ParsedLine
): boolean {
  if (a.id === b.id) return false;
  const groupA = a.sub_group ?? null;
  const groupB = b.sub_group ?? null;
  if (groupA !== groupB) return false;

  const sizeA = normalizeSize(a.size);
  const sizeB = normalizeSize(b.size);
  if (parsed.pack || sizeA || sizeB) {
    const parsedSize = normalizeSize(parsed.pack);
    if (parsedSize && sizeA !== sizeB) return false;
    if (sizeA && sizeB && sizeA !== sizeB) return false;
  }

  if (parsed.attrs?.length) {
    const nameA = normalize(a.name ?? "");
    const nameB = normalize(b.name ?? "");
    for (const attr of parsed.attrs) {
      const an = normalize(attr);
      const aHas = nameA.includes(an);
      const bHas = nameB.includes(an);
      if (aHas !== bHas) return false;
    }
  }

  return true;
}

/**
 * Filter candidates to only those matching parsed constraints (brand, attrs, pack).
 * Used for needsChoice options.
 */
export function filterCandidatesByParsed<T extends ProductLike>(
  candidates: T[],
  parsed: ParsedLine
): T[] {
  let out = candidates;

  if (parsed.brand) {
    const wantBrand = (parsed.brand ?? "").trim();
    out = out.filter((p) => (p.brand ?? "").trim() === wantBrand);
  }

  if (parsed.attrs?.length) {
    out = out.filter((p) => {
      const name = normalize(p.name ?? "");
      return parsed.attrs!.every((attr) => name.includes(normalize(attr)));
    });
  }

  if (parsed.pack) {
    const packNorm = normalizeSize(parsed.pack);
    out = out.filter((p) => {
      const s = normalizeSize(p.size);
      return !s || s.includes(packNorm) || packNorm.includes(s);
    });
  }

  return out;
}

const MAX_OPTIONS = 8;

/**
 * Sort and slice options for needsChoice: prefer same attrs+size, then by price, return top 8.
 */
export function sortAndSliceOptions<T extends ProductLike>(
  candidates: T[],
  parsed: ParsedLine
): { options: T[]; hasMore: boolean } {
  const attrs = parsed.attrs ?? [];
  const packNorm = normalizeSize(parsed.pack);

  const sorted = [...candidates].sort((a, b) => {
    const nameA = normalize(a.name ?? "");
    const nameB = normalize(b.name ?? "");
    const sizeA = normalizeSize(a.size);
    const sizeB = normalizeSize(b.size);

    const aMatchAttrs = attrs.length === 0 || attrs.every((x) => nameA.includes(normalize(x)));
    const bMatchAttrs = attrs.length === 0 || attrs.every((x) => nameB.includes(normalize(x)));
    const aMatchSize = !packNorm || sizeA === packNorm || sizeA.includes(packNorm);
    const bMatchSize = !packNorm || sizeB === packNorm || sizeB.includes(packNorm);

    const aScore = (aMatchAttrs ? 2 : 0) + (aMatchSize ? 1 : 0);
    const bScore = (bMatchAttrs ? 2 : 0) + (bMatchSize ? 1 : 0);
    if (aScore !== bScore) return bScore - aScore;
    return a.price - b.price;
  });

  return {
    options: sorted.slice(0, MAX_OPTIONS),
    hasMore: sorted.length > MAX_OPTIONS,
  };
}
