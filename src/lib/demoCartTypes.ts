/**
 * Types for the Side Chat Agent / Smart Cart demo API and UI.
 * Matches the contract: POST /api/cart/build returns this shape.
 */

export type CartLineStatus = "autoSelected" | "needsChoice";

/** 1=generic (base only), 2=constrained (base + variant or size), 3=locked (brand and/or very specific) */
export type SpecificityLevel = 1 | 2 | 3;

export type ParsedLine = {
  /** Normalized base product / family (e.g. "קוטג", "חלב") */
  base: string;
  /** Brand when user specified it explicitly */
  brand?: string;
  /** Key attributes: %, zero/diet, lactose-free, etc. */
  attrs?: string[];
  /** Pack/size hint from user (e.g. "שישייה", "1ל", "250ג") */
  pack?: string;
  qty: number;
};

export type CartLineProduct = {
  id: string;
  name: string;
  price: number;
  brand?: string;
  category?: string;
  size?: string;
};

export type CartLineOption = {
  id: string;
  name: string;
  price: number;
  brand?: string;
  size?: string;
};

export type CartLineResponse = {
  lineId: string;
  original: string;
  status: CartLineStatus;
  /** 1=generic, 2=constrained, 3=locked */
  specificityLevel?: SpecificityLevel;
  /** True when user typed a brand explicitly (or later: locked from UI) */
  brandLocked: boolean;
  parsed: ParsedLine;
  selectedProduct?: CartLineProduct;
  options?: CartLineOption[];
  /** True when more than returned options exist */
  hasMoreOptions?: boolean;
  /** Explains why status is needsChoice (e.g. missing brand, missing %, ambiguous size) */
  reason?: string;
};

export type CartBuildSummary = {
  totalPrice: number;
  /** Only non–brand-locked suggestions */
  totalSavedPotential: number;
  /** Includes soft (brand-locked) suggestions for analytics/display */
  totalSavedPotentialIncludingLocked?: number;
  savingPercent?: number;
};

export type SavingsSuggestion = {
  lineId: string;
  currentProduct: { id: string; name: string; price: number };
  suggestedProduct: { id: string; name: string; price: number };
  delta: number;
  /** True when line has brandLocked; show suggestion but do not count in totalSavedPotential */
  softSuggestion?: boolean;
};

export type CartBuildResponse = {
  cartLines: CartLineResponse[];
  summary: CartBuildSummary;
  savingsSuggestions: SavingsSuggestion[];
};

export type CartLineWithQty = CartLineResponse & { qty: number };
