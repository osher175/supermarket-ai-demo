"use client";

import { useMemo, useState } from "react";

const SAMPLE_LIST = `חלב 3% x2
ביצים L
לחם אחיד פרוס
קוטג׳ 5%
עגבניות
מלפפונים
אורז לבן 1 קילו
פסטה
חזה עוף 1 קילו
קורנפלקס לילדים`;

/* ============================= */
/* Types                         */
/* ============================= */

type Product = {
  id: string | number;
  name: string;
  price: number;
  sub_group?: string;
  brand?: string;
  size?: string;
  in_stock?: boolean;

  // אם מגיע מה-API בגרסה החדשה
  unitDiff?: number;
};

type CartLine = {
  query: string;
  qty: number;
  matched: boolean;
  product: Product | null;
  suggestions?: Product[];

  // אצלך קיימים גם:
  requires_choice?: boolean;
  choices?: Product[];

  // נוסיף כאשר מחליפים
  replaced_from?: Product;
};

type LegacySavingsRow = {
  original: Product;
  alternatives: Array<Product & { diff?: number }>; // diff = חיסכון ליחידה (בגרסה הישנה)
};

type NewSavingsRow = {
  query: string;
  qty: number;
  original: Product;
  bestAlternative: (Product & { unitDiff?: number }) | null;
  alternatives: Array<Product & { unitDiff?: number }>;
  savingsPerUnit: number;
  savingsTotal: number;
};

function toNum(n: any, fallback = 0) {
  const v = Number(n);
  return Number.isFinite(v) ? v : fallback;
}

/* ============================= */
/* Savings UI Pieces             */
/* ============================= */

function SavingsBanner({
  totalSavings,
  onOpen,
  disabled,
}: {
  totalSavings: number;
  onOpen: () => void;
  disabled?: boolean;
}) {
  if (!totalSavings || totalSavings <= 0) return null;

  return (
    <button
      onClick={onOpen}
      disabled={disabled}
      className="w-full rounded-2xl border px-4 py-3 text-right hover:bg-gray-50 disabled:opacity-50"
    >
      <div className="flex items-center justify-between gap-3">
        <div className="font-semibold">
          💰 ניתן לחסוך עד{" "}
          <span className="text-emerald-700">₪{totalSavings.toFixed(2)}</span>
        </div>
        <div className="text-sm font-medium text-emerald-700">בדוק אפשרויות חיסכון</div>
      </div>
      <div className="mt-1 text-xs text-gray-500">
        ההחלפה אינה אוטומטית — אתה בוחר מה להחליף
      </div>
    </button>
  );
}

function SavingsDrawer({
  open,
  onClose,
  savings,
  onReplace,
}: {
  open: boolean;
  onClose: () => void;
  savings: NewSavingsRow[];
  onReplace: (row: NewSavingsRow) => void;
}) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/40">
      <div className="absolute bottom-0 left-0 right-0 max-h-[80vh] overflow-auto rounded-t-3xl bg-white p-4">
        <div className="flex items-center justify-between">
          <div className="text-lg font-bold">אפשרויות חיסכון</div>
          <button onClick={onClose} className="text-sm text-gray-600">
            סגור
          </button>
        </div>

        <div className="mt-4 space-y-3">
          {savings
            .filter((s) => s.bestAlternative)
            .map((s) => {
            const key = String(s.original.id);
            const alt = s.bestAlternative!;

            return (
              <div key={key} className="rounded-2xl border p-3" dir="rtl">
                <div className="flex items-start justify-between gap-3">
                  <div className="text-right">
                    <div className="font-semibold">{s.original.name ?? s.query}</div>
                    <div className="text-sm text-gray-600">
                      כמות: {s.qty} • מחיר נוכחי: ₪{toNum(s.original.price).toFixed(2)}
                    </div>

                    <div className="mt-3 rounded-xl bg-gray-50 p-2">
                      <div className="text-sm">
                        חלופה: <span className="font-medium">{alt.name}</span>
                      </div>
                      <div className="text-sm text-gray-700">
                        מחיר חלופה: ₪{toNum(alt.price).toFixed(2)}
                      </div>
                      <div className="mt-1 font-semibold text-emerald-700">
                        חיסכון: ₪{toNum(s.savingsTotal).toFixed(2)}{" "}
                        <span className="text-xs text-emerald-700/80">
                          (₪{toNum(s.savingsPerUnit).toFixed(2)} ליח׳)
                        </span>
                      </div>
                    </div>
                  </div>

                  <button
                    onClick={() => onReplace(s)}
                    className="rounded-2xl bg-emerald-700 px-4 py-2 text-sm font-medium text-white"
                  >
                    החלף
                  </button>
                </div>
              </div>
            );
          })}

          {(savings.length === 0 || savings.every((s) => !s.bestAlternative)) && (
            <div className="rounded-2xl border p-3 text-sm text-gray-600" dir="rtl">
              אין כרגע הצעות חיסכון זמינות.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/* ============================= */
/* Savings helpers               */
/* ============================= */

function normalizeSavingsForUI(rawSavings: any[], cart: CartLine[]): NewSavingsRow[] {
  if (!Array.isArray(rawSavings)) return [];

  // מפה מהיר למציאת qty לפי מוצר
  const qtyByProductId = new Map<string, number>();
  for (const line of cart) {
    const pid = line?.product?.id;
    if (pid != null) qtyByProductId.set(String(pid), Math.max(1, toNum(line.qty, 1)));
  }

  return rawSavings
    .map((s: any) => {
      // כבר בפורמט החדש?
      if (s && s.original && typeof s.savingsTotal === "number") {
        const qty = Math.max(1, toNum(s.qty, qtyByProductId.get(String(s.original.id)) ?? 1));
        return {
          query: String(s.query ?? ""),
          qty,
          original: s.original as Product,
          bestAlternative: (s.bestAlternative ?? null) as any,
          alternatives: Array.isArray(s.alternatives) ? s.alternatives : [],
          savingsPerUnit: toNum(s.savingsPerUnit),
          savingsTotal: toNum(s.savingsTotal),
        } as NewSavingsRow;
      }

      // פורמט ישן: { original, alternatives: [{... diff}] }
      const legacy = s as LegacySavingsRow;
      if (!legacy?.original || !Array.isArray(legacy.alternatives) || legacy.alternatives.length === 0)
        return null;

      const original = legacy.original;
      const best = legacy.alternatives[0];

      const qty = Math.max(1, qtyByProductId.get(String(original.id)) ?? 1);

      const unitDiff = toNum((best as any).unitDiff, Number.NaN);
      const perUnit = Number.isNaN(unitDiff)
        ? toNum((best as any).diff, 0)
        : unitDiff;

      const savingsPerUnit = toNum(perUnit, 0);
      const savingsTotal = Math.round(savingsPerUnit * qty * 100) / 100;

      return {
        query: "",
        qty,
        original,
        bestAlternative: (best as any) ?? null,
        alternatives: legacy.alternatives as any,
        savingsPerUnit,
        savingsTotal,
      } as NewSavingsRow;
    })
    .filter(Boolean) as NewSavingsRow[];
}

function applySelectedSavings(
  cart: CartLine[],
  savings: NewSavingsRow[],
  selected: Record<string, boolean>
) {
  const map = new Map<string, NewSavingsRow>();
  for (const s of savings) map.set(String(s.original.id), s);

  const newCart = cart.map((line) => {
    const orig = line.product;
    if (!orig) return line;

    const key = String(orig.id);
    if (!selected[key]) return line;

    const s = map.get(key);
    const alt = s?.bestAlternative ?? null;
    if (!alt) return line;

    return {
      ...line,
      replaced_from: orig,
      product: alt,
      matched: true,
    };
  });

  const newTotal = newCart.reduce((sum, it) => {
    if (!it.product) return sum;
    return sum + toNum(it.product.price) * Math.max(1, toNum(it.qty, 1));
  }, 0);

  return { newCart, newTotal: Math.round(newTotal * 100) / 100 };
}

export default function Home() {
  const [text, setText] = useState("");
  const [plan, setPlan] = useState<any>(null);
  const [loading, setLoading] = useState(false);

  const [cart, setCart] = useState<CartLine[]>([]);
  const [total, setTotal] = useState<number>(0);

  // raw מה-API (ישן/חדש)
  const [savingsRaw, setSavingsRaw] = useState<any[]>([]);
  const [totalSavings, setTotalSavings] = useState<number>(0);

  const [errorMsg, setErrorMsg] = useState<string>("");

  // Drawer state
  const [savingsOpen, setSavingsOpen] = useState(false);

  async function handleMapListToCatalog() {
    if (!text.trim()) return;

    setLoading(true);
    setErrorMsg("");

    try {
      const res = await fetch("/api/plan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text }),
      });

      if (!res.ok) throw new Error("שגיאה מהשרת");

      const data = await res.json();

      setPlan(data);
      const nextCart = Array.isArray(data.cart) ? (data.cart as CartLine[]) : [];
      setCart(nextCart);
      setTotal(toNum(data.total, 0));

      setSavingsRaw(Array.isArray(data.savings) ? data.savings : []);
      setTotalSavings(toNum(data.totalSavings, 0));
      setSavingsOpen(false);
    } catch (err: any) {
      setPlan(null);
      setCart([]);
      setTotal(0);
      setSavingsRaw([]);
      setTotalSavings(0);
      setSavingsOpen(false);
      setErrorMsg(err?.message || "קרתה שגיאה");
    } finally {
      setLoading(false);
    }
  }

  function recomputeTotal(nextCart: CartLine[]) {
    const newTotal = nextCart.reduce((sum, it) => {
      if (!it.product) return sum;
      return sum + toNum(it.product.price) * Math.max(1, toNum(it.qty, 1));
    }, 0);

    setTotal(Math.round(newTotal * 100) / 100);
  }

  const requiresChoiceCount = useMemo(
    () =>
      cart.filter(
        (it) =>
          it?.requires_choice &&
          Array.isArray(it?.choices) &&
          (it.choices?.length ?? 0) > 0
      ).length,
    [cart]
  );

  const savingsForUI = useMemo(() => normalizeSavingsForUI(savingsRaw, cart), [savingsRaw, cart]);

  return (
    <main className="mx-auto max-w-6xl px-4 py-10">
      <div className="rounded-3xl bg-white border shadow-sm p-6 md:p-8">
        <h1 className="text-3xl font-semibold">הדבק רשימת קניות → מיפוי לקטלוג</h1>

        <div className="mt-8 grid gap-6 lg:grid-cols-2">
          {/* LEFT */}
          <section className="rounded-2xl border bg-white p-5">
            <div className="flex items-center justify-between">
              <button
                className="text-sm underline text-slate-600"
                onClick={() => setText(SAMPLE_LIST)}
                type="button"
              >
                הדבק דוגמה
              </button>
              <div className="text-xs text-slate-500">{text.trim() ? "מוכן למיפוי" : ""}</div>
            </div>

            <textarea
              dir="rtl"
              className="mt-4 w-full min-h-[170px] p-4 border rounded-2xl text-sm"
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="חלב 1% תנובה 1 ליטר"
            />

            <button
              onClick={handleMapListToCatalog}
              className="w-full mt-4 rounded-2xl bg-emerald-700 text-white py-3 font-semibold"
              disabled={loading}
            >
              {loading ? "ממפה..." : "מפה לקטלוג ובנה עגלה"}
            </button>

            {errorMsg && <div className="mt-4 text-red-600 text-sm">{errorMsg}</div>}
          </section>

          {/* RIGHT */}
          <aside className="rounded-2xl border bg-white p-5">
            <div className="rounded-2xl bg-emerald-50 border p-4 text-sm flex justify-between">
              <div>שורות: {cart.length}</div>
              <div>דורש בחירה: {requiresChoiceCount}</div>
              <div>סה״כ: ₪ {total.toFixed(2)}</div>
            </div>

            {/* ✅ Banner חיסכון (רק אחרי שאין "דורש בחירה") */}
            {cart.length > 0 && requiresChoiceCount === 0 && totalSavings > 0 && (
              <div className="mt-4">
                <SavingsBanner
                  totalSavings={totalSavings}
                  onOpen={() => setSavingsOpen(true)}
                  disabled={loading}
                />
              </div>
            )}

            {/* Drawer */}
            <SavingsDrawer
              open={savingsOpen}
              onClose={() => setSavingsOpen(false)}
              savings={savingsForUI}
              onReplace={(row) => {
                const selected: Record<string, boolean> = {
                  [String(row.original.id)]: true,
                };

                const { newCart, newTotal } = applySelectedSavings(cart, savingsForUI, selected);
                setCart(newCart);
                setTotal(newTotal);

                const nextTotalSavings = Math.max(
                  0,
                  Math.round((toNum(totalSavings) - toNum(row.savingsTotal)) * 100) / 100
                );
                setTotalSavings(nextTotalSavings);

                const nextSavingsRaw = Array.isArray(savingsRaw)
                  ? savingsRaw.filter((s: any) => {
                      const oid = s?.original?.id;
                      if (oid == null) return true;
                      return String(oid) !== String(row.original.id);
                    })
                  : [];

                setSavingsRaw(nextSavingsRaw);

                if (nextSavingsRaw.length === 0) {
                  setSavingsOpen(false);
                }
              }}
            />

            {cart.length > 0 && (
              <>
                <div className="mt-6 space-y-3">
                  {cart.map((item, idx) => {
                    const isMatched = item?.matched && item?.product;
                    const requiresChoice =
                      item?.requires_choice &&
                      Array.isArray(item?.choices) &&
                      (item.choices?.length ?? 0) > 0;

                    return (
                      <div key={idx} className="rounded-2xl border p-4 bg-white" dir="rtl">
                        {isMatched ? (
                          <>
                            <div className="font-semibold">{item.product!.name}</div>

                            {/* badge אם הוחלף */}
                            {item.replaced_from && (
                              <div className="mt-1 inline-flex items-center gap-2 rounded-xl bg-emerald-50 border border-emerald-200 px-2 py-1 text-xs text-emerald-800">
                                הוחלף למוצר זול יותר
                                <span className="text-emerald-700/80">
                                  ({item.replaced_from.name})
                                </span>
                              </div>
                            )}

                            <div className="text-sm text-slate-500 mt-1">כמות: {item.qty}</div>

                            <div className="font-semibold mt-1">
                              ₪ {(toNum(item.product!.price) * Math.max(1, toNum(item.qty, 1))).toFixed(2)}
                            </div>
                          </>
                        ) : requiresChoice ? (
                          <>
                            <div className="font-semibold">בחר מוצר עבור: {item.query}</div>
                            <div className="flex gap-2 mt-2 flex-wrap">
                              {item.choices!.map((choice: any) => (
                                <button
                                  key={choice.id}
                                  className="border rounded-xl px-3 py-1 text-sm hover:bg-gray-50"
                                  onClick={() => {
                                    const next = [...cart];
                                    next[idx] = {
                                      ...next[idx],
                                      matched: true,
                                      product: choice,
                                      requires_choice: false,
                                      choices: [],
                                    };
                                    setCart(next);
                                    recomputeTotal(next);
                                  }}
                                >
                                  {choice.name} ₪{toNum(choice.price).toFixed(2)}
                                </button>
                              ))}
                            </div>
                          </>
                        ) : (
                          <div>לא נמצאה התאמה</div>
                        )}
                      </div>
                    );
                  })}
                </div>

              </>
            )}
          </aside>
        </div>
      </div>
    </main>
  );
}