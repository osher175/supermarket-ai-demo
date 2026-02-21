"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { formatILS } from "@/lib/formatCurrency";
import { SaveMorePanel } from "@/components/SaveMorePanel";
import { isEquivalent } from "@/lib/smartCartEngine";
import productsData from "@/data/products.json";
import type {
  CartBuildResponse,
  CartLineProduct,
  CartLineOption,
  SavingsSuggestion,
} from "@/lib/demoCartTypes";

type CatalogProduct = {
  id: string | number;
  name?: string;
  price: number;
  sub_group?: string | null;
  brand?: string;
  size?: string;
};

const catalog = (productsData as unknown as CatalogProduct[]).filter(
  (p) => p && typeof p.price === "number" && Number.isFinite(p.price)
);

export type SmartCartDrawerProps = {
  open: boolean;
  onClose: () => void;
};

type EffectiveLine = {
  lineId: string;
  original: string;
  qty: number;
  product: CartLineProduct | CartLineOption | null;
  status: "autoSelected" | "needsChoice";
  options?: CartLineOption[];
  resolvedByUser?: boolean;
};

function getEffectiveLines(
  api: CartBuildResponse | null,
  localSelections: Record<string, CartLineProduct | CartLineOption>,
  swapOverrides: Record<string, CartLineProduct>
): EffectiveLine[] {
  if (!api) return [];

  return api.cartLines.map((line) => {
    const lineId = line.lineId;
    const qty = line.parsed.qty;

    const swapped = swapOverrides[lineId];
    if (swapped) {
      return {
        lineId,
        original: line.original,
        qty,
        product: swapped,
        status: line.status,
        options: line.options,
        resolvedByUser: true,
      };
    }

    const chosen = localSelections[lineId];
    if (chosen) {
      return {
        lineId,
        original: line.original,
        qty,
        product: chosen,
        status: line.status,
        options: line.options,
        resolvedByUser: true,
      };
    }

    if (line.status === "autoSelected" && line.selectedProduct) {
      return {
        lineId,
        original: line.original,
        qty,
        product: line.selectedProduct,
        status: "autoSelected",
        options: line.options,
      };
    }

    return {
      lineId,
      original: line.original,
      qty,
      product: null,
      status: line.status,
      options: line.options,
    };
  });
}

function computeTotal(effectiveLines: EffectiveLine[]): number {
  return effectiveLines.reduce((sum, line) => {
    if (!line.product) return sum;
    return sum + line.product.price * line.qty;
  }, 0);
}

/** Same sub_group family from catalog. */
function getFamilyCatalog(product: CatalogProduct): CatalogProduct[] {
  if (!product.sub_group) return [];
  return catalog.filter((p) => p.sub_group === product.sub_group);
}

/**
 * FIX 2: Client-side savings from effective selections (autoSelected OR user-chosen).
 * Uses options + full catalog when hasMoreOptions to find cheapest equivalent.
 */
function computeClientSavings(
  api: CartBuildResponse | null,
  effectiveLines: EffectiveLine[]
): {
  suggestions: SavingsSuggestion[];
  totalSavedPotential: number;
  totalSavedPotentialIncludingLocked: number;
} {
  if (!api) {
    return { suggestions: [], totalSavedPotential: 0, totalSavedPotentialIncludingLocked: 0 };
  }

  const suggestions: SavingsSuggestion[] = [];
  let totalSavedPotential = 0;
  let totalSavedPotentialIncludingLocked = 0;

  for (const line of effectiveLines) {
    if (!line.product) continue;

    const apiLine = api.cartLines.find((c) => c.lineId === line.lineId);
    if (!apiLine) continue;

    const { parsed, brandLocked, options: lineOptions, hasMoreOptions } = apiLine;
    const catalogCurrent = catalog.find((p) => String(p.id) === String(line.product!.id)) as
      | CatalogProduct
      | undefined;
    if (!catalogCurrent) continue;

    let candidatePool: CatalogProduct[] = [];
    if (lineOptions?.length) {
      const fromOptions = lineOptions
        .map((o) => catalog.find((p) => String(p.id) === String(o.id)))
        .filter((p): p is CatalogProduct => !!p);
      candidatePool = fromOptions;
    }
    if (hasMoreOptions || candidatePool.length === 0) {
      const family = getFamilyCatalog(catalogCurrent);
      const combined = new Map<string, CatalogProduct>();
      candidatePool.forEach((p) => combined.set(String(p.id), p));
      family.forEach((p) => combined.set(String(p.id), p));
      candidatePool = Array.from(combined.values());
    }

    let cheapest: CatalogProduct | null = null;
    for (const c of candidatePool) {
      if (String(c.id) === String(line.product.id)) continue;
      if (!isEquivalent(catalogCurrent, c, parsed)) continue;
      if (c.price >= catalogCurrent.price) continue;
      if (!cheapest || c.price < cheapest.price) cheapest = c;
    }

    if (!cheapest) continue;

    const delta = Number(
      ((line.product.price - cheapest.price) * line.qty).toFixed(2)
    );
    if (delta <= 0) continue;

    const softSuggestion = brandLocked;
    if (!softSuggestion) totalSavedPotential += delta;
    totalSavedPotentialIncludingLocked += delta;

    suggestions.push({
      lineId: line.lineId,
      currentProduct: {
        id: String(line.product.id),
        name: line.product.name ?? "",
        price: Number(line.product.price),
      },
      suggestedProduct: {
        id: String(cheapest.id),
        name: cheapest.name ?? "",
        price: Number(cheapest.price),
      },
      delta,
      softSuggestion,
    });
  }

  return {
    suggestions,
    totalSavedPotential: Number(totalSavedPotential.toFixed(2)),
    totalSavedPotentialIncludingLocked: Number(
      totalSavedPotentialIncludingLocked.toFixed(2)
    ),
  };
}

type LineGroup = {
  type: "success" | "warning" | "neutral";
  title: string;
  lines: EffectiveLine[];
};

function groupLines(effectiveLines: EffectiveLine[]): LineGroup[] {
  const resolved = effectiveLines.filter(
    (l) => l.product && (l.resolvedByUser || l.status === "autoSelected")
  );
  const needsChoice = effectiveLines.filter((l) => l.status === "needsChoice");
  const other = effectiveLines.filter(
    (l) => !resolved.includes(l) && !needsChoice.includes(l)
  );

  const groups: LineGroup[] = [];
  if (resolved.length > 0) {
    groups.push({ type: "success", title: "נבחרו", lines: resolved });
  }
  if (needsChoice.length > 0) {
    groups.push({ type: "warning", title: "נדרשת בחירה", lines: needsChoice });
  }
  if (other.length > 0) {
    groups.push({ type: "neutral", title: "אחר", lines: other });
  }
  return groups;
}

export function SmartCartDrawer({ open, onClose }: SmartCartDrawerProps) {
  const [rawText, setRawText] = useState("");
  const [apiResponse, setApiResponse] = useState<CartBuildResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /** User choices for needsChoice lines (lineId -> selected option) */
  const [localSelections, setLocalSelections] = useState<
    Record<string, CartLineProduct | CartLineOption>
  >({});

  /** Save More: replace product with suggested (lineId -> suggested product) */
  const [swapOverrides, setSwapOverrides] = useState<Record<string, CartLineProduct>>({});

  const [saveMoreOpen, setSaveMoreOpen] = useState(false);
  const [swapChoices, setSwapChoices] = useState<Record<string, boolean>>({});

  const effectiveLines = useMemo(
    () => getEffectiveLines(apiResponse, localSelections, swapOverrides),
    [apiResponse, localSelections, swapOverrides]
  );

  const totalPrice = useMemo(
    () => Math.round(computeTotal(effectiveLines) * 100) / 100,
    [effectiveLines]
  );

  const groups = useMemo(() => groupLines(effectiveLines), [effectiveLines]);

  const pendingCount = useMemo(
    () => effectiveLines.filter((l) => l.status === "needsChoice").length,
    [effectiveLines]
  );

  const {
    suggestions: savingsSuggestions,
    totalSavedPotential,
    totalSavedPotentialIncludingLocked,
  } = useMemo(
    () => computeClientSavings(apiResponse, effectiveLines),
    [apiResponse, effectiveLines]
  );

  const handleBuildCart = useCallback(async () => {
    const text = rawText.trim();
    if (!text) return;

    setLoading(true);
    setError(null);

    try {
      const res = await fetch("/api/cart/build", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text }),
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data?.error ?? "שגיאה מהשרת");
      }

      const data: CartBuildResponse = await res.json();
      setApiResponse(data);
      setLocalSelections({});
      setSwapOverrides({});
      setSwapChoices({});
    } catch (e) {
      setError(e instanceof Error ? e.message : "קרתה שגיאה");
      setApiResponse(null);
    } finally {
      setLoading(false);
    }
  }, [rawText]);

  const handleSelectOption = useCallback((lineId: string, option: CartLineOption) => {
    setLocalSelections((prev) => ({ ...prev, [lineId]: option }));
  }, []);

  const handleOpenSaveMore = useCallback(() => {
    const initial: Record<string, boolean> = {};
    savingsSuggestions.forEach((s) => {
      initial[s.lineId] = false;
    });
    setSwapChoices(initial);
    setSaveMoreOpen(true);
  }, [savingsSuggestions]);

  const handleToggleSwap = useCallback((lineId: string, value: boolean) => {
    setSwapChoices((prev) => ({ ...prev, [lineId]: value }));
  }, []);

  const handleReplaceAll = useCallback(() => {
    setSwapOverrides((prev) => {
      const next = { ...prev };
      savingsSuggestions.forEach((s) => {
        next[s.lineId] = s.suggestedProduct as CartLineProduct;
      });
      return next;
    });
    setSaveMoreOpen(false);
  }, [savingsSuggestions]);

  const handleReplaceSelected = useCallback(() => {
    setSwapOverrides((prev) => {
      const next = { ...prev };
      savingsSuggestions.forEach((s) => {
        if (swapChoices[s.lineId]) {
          next[s.lineId] = s.suggestedProduct as CartLineProduct;
        }
      });
      return next;
    });
    setSaveMoreOpen(false);
  }, [savingsSuggestions, swapChoices]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (saveMoreOpen) setSaveMoreOpen(false);
        else onClose();
      }
    };
    if (open) window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, saveMoreOpen, onClose]);

  if (!open) return null;

  return (
    <>
      <div
        className="fixed inset-0 z-40 bg-slate-900/25 backdrop-blur-[2px] transition-opacity duration-200"
        aria-hidden
        onClick={onClose}
      />
      <div
        className="fixed top-0 right-0 bottom-0 z-50 flex w-full max-w-[440px] flex-col bg-white shadow-[0_0_60px_-12px_rgba(0,0,0,0.25)] border-slate-200/80 border-l"
        dir="rtl"
        role="dialog"
        aria-labelledby="smart-cart-title"
      >
        {/* Header — gradient + refined typography */}
        <header className="flex shrink-0 items-start justify-between gap-3 bg-gradient-to-b from-slate-50 to-white px-6 pt-6 pb-5">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2.5 flex-wrap">
              <h2 id="smart-cart-title" className="text-[1.35rem] font-bold tracking-tight text-slate-900">
                סוכן קניות חכם
              </h2>
              <span className="inline-flex items-center rounded-full bg-gradient-to-r from-emerald-500 to-teal-500 px-2.5 py-1 text-[11px] font-semibold text-white shadow-sm">
                AI
              </span>
            </div>
            <p className="mt-1.5 text-sm text-slate-500/90">בנה עגלה מהר וחסוך כסף</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="shrink-0 rounded-full p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition-colors duration-150"
            aria-label="סגור"
          >
            <span className="text-xl leading-none">×</span>
          </button>
        </header>

        {/* Scrollable content */}
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-slate-50/30">
          <div className="flex-1 overflow-y-auto p-6">
            {/* Input area — card-style zone */}
            <div className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200/60">
              <textarea
                dir="rtl"
                className="min-h-[116px] w-full resize-none rounded-xl border-0 bg-slate-50/80 px-4 py-3 text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:ring-2 focus:ring-emerald-400/50 focus:ring-offset-0 transition-all duration-150 disabled:opacity-70"
                placeholder="הדבק כאן רשימת קניות (שורה לכל מוצר או מופרד בפסיק)…"
                value={rawText}
                onChange={(e) => setRawText(e.target.value)}
                disabled={loading}
              />
              <p className="mt-2 text-[11px] text-slate-400">רשימה רצופה או מופרדת בשורות/פסיקים</p>
              <button
                type="button"
                onClick={handleBuildCart}
                disabled={loading || !rawText.trim()}
                className="mt-4 h-11 w-full rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-500 font-semibold text-white shadow-md shadow-emerald-500/25 hover:from-emerald-700 hover:to-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-400 focus:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 transition-all duration-150"
              >
                {loading ? "בונה עגלה…" : "בנה עגלה"}
              </button>
            </div>

            {error && (
              <div className="mt-4 rounded-xl bg-red-50/90 px-4 py-3 text-sm text-red-700 ring-1 ring-red-200/60">
                {error}
              </div>
            )}

            {/* Loading skeleton */}
            {loading && (
              <div className="mt-6 space-y-3">
                {[1, 2, 3].map((i) => (
                  <div
                    key={i}
                    className="h-[72px] animate-pulse rounded-2xl bg-slate-200/60"
                  />
                ))}
              </div>
            )}

            {/* Results: grouped */}
            {!loading && groups.length > 0 && (
              <div className="mt-6 space-y-5">
                <h3 className="text-sm font-bold uppercase tracking-wider text-slate-500">העגלה</h3>
                {groups.map((group) => (
                  <ResultGroup
                    key={group.type + group.lines.length}
                    group={group}
                    onSelectOption={handleSelectOption}
                  />
                ))}
              </div>
            )}
          </div>

          {/* Sticky footer — elevated */}
          {!loading && effectiveLines.length > 0 && (
            <footer className="shrink-0 border-t border-slate-200/80 bg-white px-6 py-5 shadow-[0_-4px_24px_-8px_rgba(0,0,0,0.08)]">
              <div className="flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <span className="text-sm text-slate-500">סה״כ כרגע</span>
                  <span className="text-xl font-bold text-slate-900 tabular-nums">{formatILS(totalPrice)}</span>
                </div>
                {pendingCount > 0 && (
                  <p className="text-xs text-amber-600 bg-amber-50/80 rounded-lg px-3 py-2">
                    נדרשת בחירה ב־{pendingCount} פריטים לפני התשלום
                  </p>
                )}
                {(totalSavedPotential > 0 || totalSavedPotentialIncludingLocked > 0) && (
                  <button
                    type="button"
                    onClick={handleOpenSaveMore}
                    className="w-full rounded-xl bg-emerald-600 px-4 py-3 text-sm font-semibold text-white hover:bg-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-400 focus:ring-offset-2 transition-colors"
                  >
                    אפשר לחסוך עוד עד{" "}
                    {formatILS(totalSavedPotential > 0 ? totalSavedPotential : totalSavedPotentialIncludingLocked)}
                  </button>
                )}
                <button
                  type="button"
                  disabled={pendingCount > 0}
                  className="h-12 w-full rounded-xl bg-slate-900 font-semibold text-white hover:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-slate-500 focus:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 transition-colors"
                >
                  המשך לתשלום
                </button>
              </div>
              <div className="mt-4 pt-3 border-t border-slate-100 flex justify-center">
                <a
                  href="https://www.triggex.net"
                  target="_blank"
                  rel="noopener noreferrer nofollow"
                  className="inline-flex items-center gap-1.5 text-slate-400 hover:text-slate-600 transition-colors text-[11px]"
                  aria-label="Built by TriggeX Technologies"
                >
                  <img src="/triggex-logo.png" alt="TriggeX" className="h-4 w-auto opacity-80" />
                  <span>Built by TriggeX Technologies</span>
                </a>
              </div>
            </footer>
          )}

          {/* Footer when no results: only signature */}
          {effectiveLines.length === 0 && (
            <div className="shrink-0 border-t border-slate-200/60 bg-white/80 px-6 py-3">
              <div className="flex justify-center">
                <a
                  href="https://www.triggex.net"
                  target="_blank"
                  rel="noopener noreferrer nofollow"
                  className="inline-flex items-center gap-1.5 text-slate-400 hover:text-slate-600 transition-colors text-[11px]"
                  aria-label="Built by TriggeX Technologies"
                >
                  <img src="/triggex-logo.png" alt="TriggeX" className="h-4 w-auto opacity-80" />
                  <span>Built by TriggeX Technologies</span>
                </a>
              </div>
            </div>
          )}
        </div>

        {/* Save More in-drawer panel */}
        {saveMoreOpen && (
          <div className="absolute inset-0 z-10 rounded-2xl bg-white">
            <SaveMorePanel
              open={true}
              onClose={() => setSaveMoreOpen(false)}
              suggestions={savingsSuggestions}
              swapChoices={swapChoices}
              onToggleSwap={handleToggleSwap}
              onReplaceAll={handleReplaceAll}
              onReplaceSelected={handleReplaceSelected}
            />
          </div>
        )}
      </div>
    </>
  );
}

function ResultGroup({
  group,
  onSelectOption,
}: {
  group: LineGroup;
  onSelectOption: (lineId: string, option: CartLineOption) => void;
}) {
  const { type, title, lines } = group;
  const styles =
    type === "success"
      ? "bg-emerald-50/70 ring-1 ring-emerald-200/60"
      : type === "warning"
        ? "bg-amber-50/70 ring-1 ring-amber-200/60"
        : "bg-slate-50/70 ring-1 ring-slate-200/60";

  return (
    <div className={`rounded-2xl ${styles} p-4 shadow-sm`}>
      <div className="flex items-center justify-between gap-2 mb-3">
        <span className="text-xs font-bold uppercase tracking-wider text-slate-600">{title}</span>
        <span className="rounded-full bg-white/90 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600 shadow-sm ring-1 ring-slate-200/60">
          {lines.length}
        </span>
      </div>
      <div className="space-y-2.5">
        {lines.map((line) => (
          <LineCard
            key={line.lineId}
            line={line}
            onSelectOption={onSelectOption}
            groupType={type}
          />
        ))}
      </div>
    </div>
  );
}

function LineCard({
  line,
  onSelectOption,
  groupType,
}: {
  line: EffectiveLine;
  onSelectOption: (lineId: string, option: CartLineOption) => void;
  groupType: "success" | "warning" | "neutral";
}) {
  const hasProduct = !!line.product;
  const isResolved = line.resolvedByUser || (line.status === "autoSelected" && hasProduct);

  if (hasProduct && isResolved) {
    const lineTotal = line.product!.price * line.qty;
    const qtyLabel = line.qty > 1 ? ` · x${line.qty}` : "";
    return (
      <div className="rounded-xl bg-white p-3.5 shadow-sm ring-1 ring-slate-200/50 hover:ring-slate-200 transition-shadow">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1 text-right">
            <span className="font-medium text-slate-900">{line.product!.name}</span>
            {qtyLabel && <span className="text-slate-500 text-sm">{qtyLabel}</span>}
            <div className="mt-1 font-semibold text-slate-900 tabular-nums">
              {formatILS(lineTotal)}
            </div>
          </div>
          <button
            type="button"
            className="shrink-0 rounded-lg bg-slate-100 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-200 transition-colors"
          >
            שנה
          </button>
        </div>
      </div>
    );
  }

  if (line.status === "needsChoice") {
    const options = (line.options ?? []).slice(0, 8);
    return (
      <div className="rounded-xl bg-white p-3.5 shadow-sm ring-1 ring-amber-200/50">
        <p className="text-sm font-medium text-slate-800 mb-3">{line.original}</p>
        {options.length === 0 ? (
          <p className="text-sm text-slate-500">לא נמצאה התאמה בקטלוג</p>
        ) : (
          <div className="space-y-2">
            {options.map((opt) => (
              <div
                key={opt.id}
                className="flex items-center justify-between gap-3 rounded-lg bg-slate-50/80 px-3 py-2.5 ring-1 ring-slate-200/40 hover:ring-slate-200 transition-shadow"
              >
                <div className="min-w-0 flex-1 text-right text-sm">
                  <span className="font-medium text-slate-900">{opt.name}</span>
                  {opt.size && (
                    <span className="mr-2 text-slate-500 text-xs">{opt.size}</span>
                  )}
                  <div className="text-slate-600 font-semibold mt-0.5 tabular-nums">
                    {formatILS(opt.price)}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onSelectOption(line.lineId, opt)}
                  className="h-9 shrink-0 rounded-lg bg-emerald-600 px-3.5 font-medium text-white hover:bg-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-400 focus:ring-offset-2 transition-colors"
                >
                  בחר
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="rounded-xl bg-white p-3.5 shadow-sm ring-1 ring-slate-200/50">
      <p className="text-sm text-slate-600">{line.original}</p>
    </div>
  );
}
