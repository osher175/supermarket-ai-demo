const ilsFormatter = new Intl.NumberFormat("he-IL", {
  style: "currency",
  currency: "ILS",
});

/**
 * Format a number as ILS (e.g. "₪12.34").
 * Guards against NaN/undefined to avoid displaying invalid values.
 */
export function formatILS(value: number): string {
  const n = Number(value);
  if (!Number.isFinite(n)) return ilsFormatter.format(0);
  return ilsFormatter.format(n);
}
