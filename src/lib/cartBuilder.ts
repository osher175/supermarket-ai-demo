import products from "@/data/products.json";

type Product = {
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

type ParsedItem = { query: string; qty: number };
type Plan = { items: ParsedItem[] };

const catalog = products as Product[];

function normalize(s: string) {
  return s
    .toLowerCase()
    .replace(/[״"'().,-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function scoreMatch(query: string, p: Product) {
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

function findBestMatch(query: string): Product | null {
  let best: { p: Product; score: number } | null = null;

  for (const p of catalog) {
    const s = scoreMatch(query, p);
    if (s > 0 && (!best || s > best.score)) best = { p, score: s };
  }

  return best?.p ?? null;
}

function findSuggestions(query: string, limit = 3): Product[] {
  return catalog
    .map((p) => ({ p, s: scoreMatch(query, p) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s)
    .slice(0, limit)
    .map((x) => x.p);
}

function isInStock(p: Product) {
  return p.in_stock !== false;
}

function getVariants(match: Product): Product[] {
  if (!match.sub_group) return [match];
  const variants = catalog.filter(
    (p) => p.sub_group === match.sub_group
  );
  return variants.length ? variants : [match];
}

export function buildCart(plan: Plan) {
  const cart: {
    product: Product | null;
    qty: number;
    query: string;
    matched: boolean;

    requires_choice?: boolean;
    choice_group?: string;
    choice_reason?: "multiple_variants" | "out_of_stock";
    choices?: Product[];

    suggestions: Product[];
  }[] = [];

  for (const it of plan.items ?? []) {
    const match = findBestMatch(it.query);

    if (!match) {
      cart.push({
        product: null,
        qty: it.qty,
        query: it.query,
        matched: false,
        suggestions: findSuggestions(it.query, 3),
      });
      continue;
    }

    const variants = getVariants(match);

    // ✅ אם יש כמה וריאנטים – נוסיף כברירת מחדל את ה-match
    if (variants.length > 1) {
      cart.push({
        product: match,
        qty: it.qty,
        query: it.query,
        matched: true,
        requires_choice: true,
        choice_group: match.sub_group,
        choice_reason: "multiple_variants",
        choices: variants,
        suggestions: [],
      });
      continue;
    }

    // מוצר יחיד
    if (!isInStock(match)) {
      cart.push({
        product: null,
        qty: it.qty,
        query: it.query,
        matched: false,
        requires_choice: true,
        choice_group: match.sub_group,
        choice_reason: "out_of_stock",
        choices: variants,
        suggestions: [],
      });
      continue;
    }

    cart.push({
      product: match,
      qty: it.qty,
      query: it.query,
      matched: true,
      suggestions: [],
    });
  }

  const total = cart.reduce((sum, item) => {
    if (!item.product) return sum;
    return sum + item.product.price * item.qty;
  }, 0);

  return { cart, total: Math.round(total * 100) / 100 };
}