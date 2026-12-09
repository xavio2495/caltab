import type { Metadata } from "next";
import { Suspense } from "react";
import { Dashboard } from "@/components/dashboard";

export const metadata: Metadata = { title: "Caltab dashboard", robots: { index: false } };

export default function Layout({ children }: LayoutProps<"/app">) {
  return (
    <Suspense>
      <Dashboard>{children}</Dashboard>
    </Suspense>
  );
}
