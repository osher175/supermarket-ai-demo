"use client";

import { formatILS } from "@/lib/formatCurrency";
import type { SavingsSuggestion } from "@/lib/demoCartTypes";

export type SaveMorePanelProps = {
  open: boolean;
  onClose: () => void;
  suggestions: SavingsSuggestion[];
  /** Which lineIds the user chose to swap (replace with suggested). */
  swapChoices: Record<string, boolean>;
  onToggleSwap: (lineId: string, value: boolean) => void;
  /** Apply all suggestions (every line gets replaced). */
  onReplaceAll: () => void;
  /** Apply only the toggled (marked) suggestions. */
  onReplaceSelected: () => void;
};

export function SaveMorePanel({
  open,
  onClose,
  suggestions,
  swapChoices,
  onToggleSwap,
  onReplaceAll,
  onReplaceSelected,
}: SaveMorePanelProps) {
  if (!open) return null;

  const totalAfterSwaps = suggestions.reduce((sum, s) => {
    if (swapChoices[s.lineId]) return sum + s.delta;
    return sum;
  }, 0);

  return (
    <div className="absolute inset-0 z-10 flex flex-col rounded-2xl bg-white shadow-xl" dir="rtl">
      <div className="flex items-center justify-between border-b border-gray-200 p-4">
        <h3 className="text-lg font-bold text-gray-900">חיסכון נוסף</h3>
        <button
          type="button"
          onClick={onClose}
          className="rounded-lg p-1 text-gray-500 hover:bg-gray-100 hover:text-gray-700"
          aria-label="סגור"
        >
          <span className="text-xl leading-none">×</span>
        </button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-4 space-y-3">
        {suggestions.length === 0 ? (
          <p className="text-sm text-gray-500">אין הצעות חיסכון כרגע.</p>
        ) : (
          suggestions.map((s) => (
            <SaveMoreRow
              key={s.lineId}
              suggestion={s}
              swapped={!!swapChoices[s.lineId]}
              onToggle={() => onToggleSwap(s.lineId, !swapChoices[s.lineId])}
              softSuggestion={s.softSuggestion}
            />
          ))
        )}
      </div>

      <div className="border-t border-gray-200 p-4 space-y-3">
        <div className="text-right">
          <span className="text-sm text-gray-600">חיסכון אחרי שינויים: </span>
          <span className="text-xl font-bold text-emerald-700">
            {formatILS(totalAfterSwaps)}
          </span>
        </div>
        <div className="flex flex-col gap-2">
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onReplaceAll}
              className="flex-1 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700"
            >
              החלף את כל המומלצים
            </button>
            <button
              type="button"
              onClick={onReplaceSelected}
              className="flex-1 rounded-xl border border-emerald-600 px-4 py-2.5 text-sm font-semibold text-emerald-700 hover:bg-emerald-50"
            >
              החלף את המסומנים
            </button>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-gray-300 px-4 py-2.5 text-sm font-medium text-gray-700 hover:bg-gray-50"
          >
            סגור
          </button>
        </div>
      </div>
    </div>
  );
}

function SaveMoreRow({
  suggestion,
  swapped,
  onToggle,
  softSuggestion,
}: {
  suggestion: SavingsSuggestion;
  swapped: boolean;
  onToggle: () => void;
  softSuggestion?: boolean;
}) {
  const { currentProduct, suggestedProduct, delta } = suggestion;

  return (
    <div className="rounded-xl border border-gray-200 bg-gray-50/50 p-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1 text-right">
          {softSuggestion && (
            <span className="mb-1 inline-block text-xs text-amber-600">מותג נבחר — המלצה להשוואה בלבד</span>
          )}
          <div className="text-sm font-medium text-gray-900">{currentProduct.name}</div>
          <div className="mt-1 text-xs text-gray-500">
            → {suggestedProduct.name}
          </div>
          <div className="mt-1 text-sm font-semibold text-emerald-700">
            חיסכון: {formatILS(delta)}
          </div>
        </div>
        <div className="flex flex-col gap-1">
          <button
            type="button"
            onClick={onToggle}
            className={
              swapped
                ? "rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white"
                : "rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50"
            }
          >
            {swapped ? "הוחלף" : "החלף"}
          </button>
          {swapped && (
            <button
              type="button"
              onClick={onToggle}
              className="text-xs text-gray-500 underline"
            >
              השאר כמו שזה
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
