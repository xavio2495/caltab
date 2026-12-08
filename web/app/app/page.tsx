import type { Metadata } from "next";
import { Dashboard } from "@/components/dashboard";

export const metadata: Metadata = { title: "Caltab dashboard", robots: { index: false } };

export default function App() {
  return <Dashboard />;
}
