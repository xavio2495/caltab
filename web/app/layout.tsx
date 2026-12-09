import type { Metadata } from "next";
import { Inter } from "next/font/google";
import { Suspense } from "react";
import { Wall } from "@/components/wall";
import "./globals.css";
import { cn } from "@/lib/utils";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });

const title = "Caltab: Solana perps from the tools you already use";
const description = "Solana perps from the tools you already use: Sheets, Excel, Calendar, Notion or your AI. Signed in your own wallet. Devnet.";

export const metadata: Metadata = {
  title,
  description,
  openGraph: { title, description, siteName: "Caltab", type: "website" },
  twitter: { card: "summary", title, description },
  icons: { icon: "/caltab-icon.svg" },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" data-scroll-behavior="smooth" className={cn("h-full antialiased font-sans", inter.variable)}>
      <body className="min-h-full flex flex-col font-sans">
        <Suspense>
          <Wall />
        </Suspense>
        {children}
      </body>
    </html>
  );
}
