This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## API: Production Cart Build (v1)

The production endpoint **POST /api/v1/cart/build** builds a cart from shopping list text. It requires authentication and returns a stable response shape including a `trace_id` for support and debugging.

### Required environment variable

- **`SMARTCART_API_KEY`** – Set this in Vercel (or your environment). The client must send this value as a Bearer token in the `Authorization` header. Requests without a valid token receive `401 Unauthorized`.

### Request

- **Method:** `POST`
- **URL:** `/api/v1/cart/build`
- **Headers:** `Authorization: Bearer <SMARTCART_API_KEY>`, `Content-Type: application/json`
- **Body (JSON):**
  - **`branch_id`** (required, string) – Branch/site identifier (reserved for future catalog per branch).
  - **`text`** (required, string) – Shopping list text (e.g. "חלב ביצים קולה").

### Example: curl

```bash
curl -X POST "https://your-app.vercel.app/api/v1/cart/build" \
  -H "Authorization: Bearer YOUR_SMARTCART_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"branch_id": "branch-1", "text": "חלב ביצים"}'
```

### Response

- **200:** `{ trace_id, cartLines, summary, savingsSuggestions }`
- **400:** Invalid body or no valid items – `{ error, trace_id }`
- **401:** Missing or invalid token – `{ error: "Unauthorized", trace_id }`
- **500:** Server error – `{ error: "Internal Server Error", trace_id }`

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
