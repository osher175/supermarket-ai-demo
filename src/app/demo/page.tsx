"use client";

import { useState } from "react";
import { SmartCartDrawer } from "@/components/SmartCartDrawer";

const SCREENSHOT_PATH = "/demo/mck-screenshot.jpg";

export default function DemoPage() {
  const [drawerOpen, setDrawerOpen] = useState(false);

  return (
    <div className="relative h-full w-full overflow-hidden">
      {/* No local background: layout background (mck-background.png) shows through */}

      {/* Watermark */}
      <div
        className="absolute bottom-4 left-4 max-w-[280px] text-[10px] leading-tight text-gray-600 opacity-60"
        dir="rtl"
      >
        צילום מסך להמחשה בלבד — כל הזכויות שמורות לבעלים המקוריים
      </div>

      {/* Floating Chat button (bottom-right for RTL; still right so drawer opens from right) */}
      <button
        type="button"
        onClick={() => setDrawerOpen(true)}
        className="absolute bottom-6 right-6 flex h-14 w-14 items-center justify-center rounded-full bg-emerald-600 text-white shadow-lg hover:bg-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:ring-offset-2"
        aria-label="פתח סוכן קניות חכם"
      >
        <svg
          className="h-6 w-6"
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
          aria-hidden
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2}
            d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z"
          />
        </svg>
      </button>

      <SmartCartDrawer open={drawerOpen} onClose={() => setDrawerOpen(false)} />
    </div>
  );
}
