import type { Metadata, Viewport } from "next";
import { Outfit } from "next/font/google";
import BottomNav from "@/components/BottomNav";
import { resolveAuthURLs } from "@/lib/auth-url";
import "./globals.css";

const outfit = Outfit({ variable: "--font-outfit", subsets: ["latin"] });

// Every screen shows live balances from the database.
export const dynamic = "force-dynamic";

const title = "Divider: split expenses, no limits";
const description = "Track shared expenses and who owes whom. No ads, no daily limits. Try the demo, no sign-up needed.";

export const metadata: Metadata = {
  // Link previews need absolute URLs; this is the live domain on Vercel, localhost in dev.
  metadataBase: new URL(resolveAuthURLs(process.env).baseURL),
  title,
  description,
  // The preview image itself comes from app/opengraph-image.tsx.
  openGraph: { type: "website", siteName: "Divider", title, description, url: "/", locale: "en_IN" },
  twitter: { card: "summary_large_image", title, description },
};

export const viewport: Viewport = {
  themeColor: "#09090c",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${outfit.variable} h-full antialiased`}>
      <body className="min-h-full font-sans">
        <div className="relative mx-auto min-h-dvh w-full max-w-[440px] pb-32 sm:border-x sm:border-line/60">
          {children}
        </div>
        <BottomNav />
      </body>
    </html>
  );
}
