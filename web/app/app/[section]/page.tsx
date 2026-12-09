import { notFound } from "next/navigation";
import { View } from "@/components/dash/view";
import { SECTIONS } from "@/lib/sections";

export function generateStaticParams() {
  return SECTIONS.filter((s) => s.id !== "overview" && s.id !== "orders").map((s) => ({ section: s.id }));
}

export default async function Page({ params }: PageProps<"/app/[section]">) {
  const { section } = await params;
  const found = SECTIONS.find((s) => s.id === section && s.id !== "overview");
  if (!found) notFound();
  return <View section={found.id} />;
}
