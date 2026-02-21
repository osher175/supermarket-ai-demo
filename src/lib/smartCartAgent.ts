import products from "@/data/products.json";

/**
 * Core catalog types (aligned with products.json)
 */

export type Product = {
  id: string;
  name: string;
  category: string;
  price: number;
  tags: string[];
  keywords?: string[];

  sub_group?: string;
  brand?: string;
  size?: string;
  in_stock?: boolean;
};

export type ParsedItem = { query: string; qty: number };

/**
 * Parsed semantics per free‑text line
 */

export type ParsedLineSemantics = {
  /** Original free text as typed by the user */
  originalText: string;
  /** Normalized “base” query used for matching (family) */
  baseQuery: string;
  /** Extracted quantity (keeps server parsing contract) */
  qty: number;

  /** Brand explicitly mentioned in the line, if any */
  brandFromText?: string;
  /** Whether brand was explicitly locked by the user’s text */
  brandLocked: boolean;

  /** Attributes like “3%”, “5%”, “זירו”, “ללא לקטוז” (normalized tokens) */
  attributesFromText: string[];

  /** Pack / size hint such as “1L”, “250ג”, “6x1.5L” etc. */
  sizeFromText?: string;
};

export type LineStatus = "autoSelected" | "needsChoice";

export type SmartCartLine = {
  lineId: string;
  status: LineStatus;
  parsed: ParsedLineSemantics;

  /**
   * Product the agent currently considers as “selected” for this line.
   * For autoSelected lines this is the chosen product.
   * For needsChoice this can be undefined until the client sends back a choice.
   */
  selectedProduct?: Product | null;

  /**
   * Candidate options when the line is ambiguous.
   * Ordered: (1) best equivalence (same attribute+size) (2) closest matches.
   */
  options?: Product[];

  /** Whether more than the returned options exist in the catalog */
  hasMoreOptions?: boolean;

  /** Short explanation why this line is autoSelected / needsChoice */
  reason?: string;
};

/**
 * Save More summary
 */

export type SaveMoreSuggestion = {
  lineId: string;
  currentProduct: Product;
  suggestedProduct: Product;
  delta: number; // positive = how much can be saved for this line (including qty)
};

export type SaveMoreSummary = {
  totalSavedPotential: number;
  suggestions: SaveMoreSuggestion[];
};

export type SmartCartResult = {
  lines: SmartCartLine[];
  saveMore: SaveMoreSummary;
};

/* ============================= */
/* Catalog & matching helpers    */
/* ============================= */

const catalog = (products as unknown as Product[]).filter(
  (p) => p && typeof p.price === "number" && Number.isFinite(p.price)
);

function normalize(s: string): string {
  return String(s ?? "")
    .toLowerCase()
    .replace(/[\u0591-\u05C7]/g, "")
    .replace(/[״"'().,-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function isInStock(p: Product): boolean {
  return p.in_stock !== false;
}

function scoreMatch(query: string, p: Product): number {
  const q = normalize(query);
  const name = normalize(p.name);
  const cat = normalize(p.category);
  const kws = (p.keywords ?? []).map(normalize);

  const words = q.split(" ").filter((w) => w.length >= 2);

  let score = 0;

  for (const w of words) if (name.includes(w)) score += 3;
  for (const w of words) if (cat.includes(w)) score += 1;

  for (const w of words) {
    for (const k of kws) if (k.includes(w)) score += 2;
  }

  return score;
}

/**
 * Very lightweight attribute + size extraction from the free text.
 * This does not change the existing parsing; it only enriches semantics per line.
 */

function extractPercentAttributes(q: string): string[] {
  const out = new Set<string>();
  const percentMatches = q.match(/\b(\d{1,2})\s*%\b/g);
  if (percentMatches) {
    for (const m of percentMatches) {
      out.add(m.replace(/\s+/g, "").toLowerCase());
    }
  }

  // common Hebrew tokens
  const tokens = ["זירו", "ללא לקטוז", "ללא־לקטוז", "דיאט"];
  for (const t of tokens) {
    if (q.includes(t)) out.add(t);
  }

  return Array.from(out);
}

function extractSizeToken(q: string): string | undefined {
  // very simple: things like "1 ליטר", "1L", "250ג", "6x1.5L"
  const sizePatterns = [
    /\b\d+(\.\d+)?\s*(ליטר|ל')\b/iu,
    /\b\d+(\.\d+)?\s*(ק\"ג|קג)\b/iu,
    /\b\d+\s*(יח'|יחידות)\b/iu,
    /\b\d+(\.\d+)?\s*(ml|מ\"ל)\b/iu,
    /\b\d+\s*ג\b/iu,
    /\b\d+x\d+(\.\d+)?\s*(ליטר|ל'|ml|מ\"ל)\b/iu,
  ];

  for (const re of sizePatterns) {
    const m = q.match(re);
    if (m) return m[0].replace(/\s+/g, "");
  }

  return undefined;
}

function extractBrandFromText(q: string): { brand?: string; locked: boolean } {
  const normQ = normalize(q);
  const brandCandidates = new Set<string>();

  for (const p of catalog) {
    if (!p.brand) continue;
    const bNorm = normalize(p.brand);
    if (!bNorm) continue;
    if (normQ.includes(bNorm)) {
      brandCandidates.add(p.brand);
    }
  }

  if (brandCandidates.size === 0) return { brand: undefined, locked: false };
  if (brandCandidates.size === 1) {
    const [only] = Array.from(brandCandidates);
    return { brand: only, locked: true };
  }

  // multiple brands mentioned – treat as not locked to avoid over‑constraining
  return { brand: undefined, locked: false };
}

function buildParsedSemantics(item: ParsedItem): ParsedLineSemantics {
  const originalText = item.query;
  const baseQuery = normalize(item.query);
  const qty = Math.max(1, Number(item.qty) || 1);

  const { brand, locked } = extractBrandFromText(originalText);
  const attrs = extractPercentAttributes(originalText);
  const sizeToken = extractSizeToken(originalText);

  return {
    originalText,
    baseQuery,
    qty,
    brandFromText: brand,
    brandLocked: !!locked,
    attributesFromText: attrs,
    sizeFromText: sizeToken,
  };
}

/* ============================= */
/* Candidate selection per line  */
/* ============================= */

const MAX_OPTIONS = 8;

function getBaseFamilyProducts(primary: Product | null): Product[] {
  if (!primary) return [];
  const group = primary.sub_group ?? null;
  if (!group) {
    // fallback: same category as "family"
    return catalog.filter((p) => p.category === primary.category);
  }
  return catalog.filter((p) => p.sub_group === group);
}

function sortOptionsForNeedsChoice(
  candidates: Product[],
  primary: Product | null,
  semantics: ParsedLineSemantics
): Product[] {
  if (!candidates.length) return candidates;

  const attrs = semantics.attributesFromText;
  const sizeToken = semantics.sizeFromText;

  function hasAllAttributes(p: Product): boolean {
    const n = normalize(p.name);
    return attrs.every((a) => n.includes(a.toLowerCase()));
  }

  function sizeMatches(p: Product): boolean {
    if (!sizeToken) return false;
    const s = (p.size ?? "").replace(/\s+/g, "");
    return !!s && s.toLowerCase().includes(sizeToken.toLowerCase());
  }

  return [...candidates].sort((a, b) => {
    // 1) same attribute + same size as the text => highest
    const aEquiv = (attrs.length ? hasAllAttributes(a) : true) && sizeMatches(a);
    const bEquiv = (attrs.length ? hasAllAttributes(b) : true) && sizeMatches(b);
    if (aEquiv !== bEquiv) return aEquiv ? -1 : 1;

    // 2) distance from primary price if exists (closer first)
    if (primary) {
      const aDelta = Math.abs(a.price - primary.price);
      const bDelta = Math.abs(b.price - primary.price);
      if (aDelta !== bDelta) return aDelta - bDelta;
    }

    // 3) fall back to lexicographic name order for stability
    return a.name.localeCompare(b.name, "he");
  });
}

function buildLineFromItem(item: ParsedItem, index: number): SmartCartLine {
  const semantics = buildParsedSemantics(item);
  const lineId = `line-${index}`;

  // 1) initial candidate pool – in stock & somewhat relevant
  const scored = catalog
    .filter(isInStock)
    .map((p) => ({ p, score: scoreMatch(item.query, p) }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score);

  if (!scored.length) {
    // no good matches – needsChoice with empty options (client can show “no match”)
    return {
      lineId,
      status: "needsChoice",
      parsed: semantics,
      selectedProduct: undefined,
      options: [],
      hasMoreOptions: false,
      reason: "no_match",
    };
  }

  const best = scored[0].p;
  let family = getBaseFamilyProducts(best).filter(isInStock);

  // 2) apply brand constraint if explicitly locked
  if (semantics.brandFromText && semantics.brandLocked) {
    const withBrand = family.filter((p) => p.brand === semantics.brandFromText);
    if (withBrand.length) {
      family = withBrand;
    }
  }

  // 3) apply size / pack hints (soft – do not empty the set)
  if (semantics.sizeFromText) {
    const sizeFiltered = family.filter((p) => {
      const s = (p.size ?? "").replace(/\s+/g, "");
      return s.toLowerCase().includes(semantics.sizeFromText!.toLowerCase());
    });
    if (sizeFiltered.length) {
      family = sizeFiltered;
    }
  }

  // family is now “base product + constraints” candidate set

  // Decision: autoSelected vs needsChoice
  const highConfidenceSingle =
    family.length === 1 ||
    (scored.length === 1 && scored[0].score >= 5); // heuristic: single strong match

  if (highConfidenceSingle) {
    const selected = family[0] ?? best;
    return {
      lineId,
      status: "autoSelected",
      parsed: semantics,
      selectedProduct: selected,
      options: undefined,
      hasMoreOptions: false,
      reason: "high_confidence_single_candidate",
    };
  }

  // needsChoice with options, grouped & sorted
  const sortedOptions = sortOptionsForNeedsChoice(
    family,
    best,
    semantics
  );

  const options = sortedOptions.slice(0, MAX_OPTIONS);

  return {
    lineId,
    status: "needsChoice",
    parsed: semantics,
    selectedProduct: undefined,
    options,
    hasMoreOptions: sortedOptions.length > MAX_OPTIONS,
    reason: "ambiguous_line_requires_choice",
  };
}

/* ============================= */
/* Save More computation         */
/* ============================= */

function buildSaveMoreSummary(lines: SmartCartLine[]): SaveMoreSummary {
  const suggestions: SaveMoreSuggestion[] = [];

  for (const line of lines) {
    const current = line.selectedProduct;
    if (!current) continue;

    const { brandLocked, qty } = line.parsed;

    // If user explicitly locked brand, do not suggest swapping
    if (brandLocked) continue;

    const family = getBaseFamilyProducts(current).filter(isInStock);
    if (!family.length) continue;

    // same base + same size/pack only
    const sameSizeFamily = family.filter((p) => {
      const s1 = (p.size ?? "").replace(/\s+/g, "").toLowerCase();
      const s2 = (current.size ?? "").replace(/\s+/g, "").toLowerCase();
      return !!s1 && !!s2 && s1 === s2;
    });

    const pool = sameSizeFamily.length ? sameSizeFamily : family;

    const cheaper = pool
      .filter((p) => p.id !== current.id && p.price < current.price)
      .sort((a, b) => a.price - b.price)[0];

    if (!cheaper) continue;

    const deltaRaw = (current.price - cheaper.price) * qty;
    const delta = Math.round(deltaRaw * 100) / 100;
    if (delta <= 0) continue;

    suggestions.push({
      lineId: line.lineId,
      currentProduct: current,
      suggestedProduct: cheaper,
      delta,
    });
  }

  const totalSavedPotential = Math.round(
    suggestions.reduce((sum, s) => sum + s.delta, 0) * 100
  ) / 100;

  return { totalSavedPotential, suggestions };
}

/* ============================= */
/* Public API                    */
/* ============================= */

/**
 * Main entry point:
 * Given parsed items (from existing parsing in route.ts), returns:
 * 1) Per‑line autoSelected / needsChoice payloads for the UI.
 * 2) A “Save More” summary with potential savings and swap payloads.
 *
 * This does NOT change how parsing works – it only consumes the parsed items.
 */
export function buildSmartCart(items: ParsedItem[]): SmartCartResult {
  const lines: SmartCartLine[] = items.map((it, idx) =>
    buildLineFromItem(it, idx)
  );

  const saveMore = buildSaveMoreSummary(lines);

  return { lines, saveMore };
}

