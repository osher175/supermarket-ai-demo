import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "TriggeX | סל חכם (דמו)",
  description: "סימולציית שכבת AI להרכבת עגלה מלאה בשניות עבור אתרי אונליין קמעונאיים",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="he" dir="rtl">
      <body
        className={`${geistSans.variable} ${geistMono.variable} antialiased h-screen overflow-hidden bg-transparent`}
      >
        {/* Branded background: מסך אחד, בלי גלילה */}
        <div className="h-screen w-full relative bg-gray-100 overflow-hidden">
          <img
            src="/demo/mck-background.png"
            alt=""
            role="presentation"
            className="absolute inset-0 w-full h-full object-contain object-center select-none pointer-events-none"
          />
          {/* Overlay עדין */}
          <div className="absolute inset-0 bg-white/25 backdrop-blur-[1px]" aria-hidden />

          {/* Content — גובה מסך קבוע, בלי overflow */}
          <div className="relative z-10 h-full flex flex-col overflow-hidden">
            {/* Top Header (Retail-like, not branded to any specific chain) */}
            <header className="w-full bg-emerald-700 text-white">
              <div className="mx-auto max-w-6xl px-4 py-3 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="h-9 w-9 rounded-lg bg-white/15 flex items-center justify-center font-bold">
                    AI
                  </div>
                  <div className="leading-tight">
                    <div className="font-semibold text-lg">סל חכם</div>
                    <div className="text-xs text-white/80">
                      סימולציית אינטגרציה לאתר קמעונאי (דמו)
                    </div>
                  </div>
                </div>

                <div className="text-xs text-white/80">
                  Powered by <span className="font-semibold">TriggeX</span>
                </div>
              </div>
            </header>

            {/* Page content — תופס את השארית בלי ליצור גלילה */}
            <main className="flex-1 min-h-0 overflow-hidden">{children}</main>

            {/* Footer signature with logo + link */}
            <footer className="border-t border-gray-200 py-4">
              <div className="mx-auto max-w-6xl px-4 flex justify-center">
                <a
                  href="https://triggex.net"
                  target="_blank"
                  rel="noopener noreferrer nofollow"
                  className="text-sm text-gray-500 hover:text-gray-800 transition-colors inline-flex items-center gap-2"
                >
                  <img
                    src="/triggex-logo.png"
                    alt="TriggeX"
                    className="h-7 w-auto"
                  />
                </a>
              </div>
            </footer>
          </div>
        </div>
      </body>
    </html>
  );
}
