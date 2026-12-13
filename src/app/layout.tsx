import type { Metadata, Viewport } from "next";
import { Outfit } from "next/font/google";
import BottomNav from "@/components/BottomNav";
import "./globals.css";

const outfit = Outfit({ variable: "--font-outfit", subsets: ["latin"] });

// Every screen shows live balances from the database.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Divider: split expenses, no limits",
  description: "Track shared expenses and who owes whom. No ads, no daily limits.",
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
