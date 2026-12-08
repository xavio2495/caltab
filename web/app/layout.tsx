import type { Metadata } from "next";
import { Geist_Mono, Noto_Sans } from "next/font/google";
import "./globals.css";
import { cn } from "@/lib/utils";

const sans = Noto_Sans({ subsets: ["latin"], variable: "--font-sans" });
const mono = Geist_Mono({ subsets: ["latin"], variable: "--font-geist-mono" });

export const metadata: Metadata = {
  title: "Caltab — your risk sheet places the order, your wallet signs it",
  description: "Live Phoenix perps data in Google Sheets, hedges sized from your own model, dated orders in your calendar, signed in your own wallet. Testnet.",
};

// light unless the visitor chose dark; runs before the first paint
const theme = `try{if(localStorage.theme==="dark")document.documentElement.classList.add("dark")}catch{}`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" suppressHydrationWarning className={cn("h-full antialiased font-sans", sans.variable, mono.variable)}>
      <body className="min-h-full flex flex-col">
        <script dangerouslySetInnerHTML={{ __html: theme }} />
        {children}
      </body>
    </html>
  );
}
