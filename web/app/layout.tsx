import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import { cn } from "@/lib/utils";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });

export const metadata: Metadata = {
  title: "Caltab: your risk sheet places the order, your wallet signs it",
  description: "Solana perps from the tools you already use: Sheets, Excel, Calendar, Notion or your AI. Signed in your own wallet. Devnet.",
  icons: { icon: "/caltab-icon.svg" },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" data-scroll-behavior="smooth" className={cn("dark h-full antialiased font-sans", inter.variable)}>
      <body className="min-h-full flex flex-col font-sans">{children}</body>
    </html>
  );
}
