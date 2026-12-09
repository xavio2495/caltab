import type { Metadata } from "next";
import { Deck } from "@/components/deck";

export const metadata: Metadata = { title: "Caltab: pitch and demo" };

export default function Pitch() {
  return <Deck />;
}
