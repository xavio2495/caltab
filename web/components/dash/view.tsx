"use client";

import { Connections } from "@/components/connections";
import { LimitsView } from "@/components/dash/limits";
import { Markets, Orders, Overview, Quick, Watches } from "@/components/dash/views";
import { MandatesView } from "@/components/dash/mandates";
import { SettingsView } from "@/components/settings";
import type { Section } from "@/lib/sections";

const VIEWS: Record<Section, () => React.ReactNode> = {
  overview: Overview,
  markets: Markets,
  connections: Connections,
  orders: Orders,
  quick: Quick,
  limits: LimitsView,
  watches: Watches,
  mandates: MandatesView,
  settings: SettingsView,
};

export function View({ section }: { section: Section }) {
  const Body = VIEWS[section];
  return <Body />;
}
