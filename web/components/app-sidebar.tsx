"use client";

import Image from "next/image";
import Link from "next/link";
import { Activity, Bell, CandlestickChart, Gauge, LayoutDashboard, Plug, Settings, Zap } from "lucide-react";
import { Sidebar, SidebarContent, SidebarGroup, SidebarHeader, SidebarMenu, SidebarMenuButton, SidebarMenuItem, useSidebar } from "@/components/ui/sidebar";

export const SECTIONS = [
  { id: "overview", name: "Overview", icon: LayoutDashboard },
  { id: "markets", name: "Markets and positions", icon: CandlestickChart },
  { id: "connections", name: "Connections", icon: Plug },
  { id: "orders", name: "Orders and logs", icon: Activity },
  { id: "quick", name: "Quick trades", icon: Zap },
  { id: "limits", name: "Limits", icon: Gauge },
  { id: "watches", name: "Watches", icon: Bell },
  { id: "settings", name: "Settings", icon: Settings },
] as const;
export type Section = (typeof SECTIONS)[number]["id"];

export function AppSidebar({ active }: { active: Section }) {
  const { setOpenMobile } = useSidebar();
  return (
    <Sidebar variant="floating">
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton size="lg" render={<Link href="/" />}>
              <Image src="/caltab-icon.svg" width={32} height={32} alt="" className="invert" />
              <span className="font-semibold">Caltab</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarMenu className="gap-1">
            {SECTIONS.map(({ id, name, icon: Icon }) => (
              <SidebarMenuItem key={id}>
                <SidebarMenuButton isActive={active === id} render={<a href={`#${id}`} data-tour={`nav-${id}`} aria-current={active === id ? "page" : undefined} />} onClick={() => setOpenMobile(false)}>
                  <Icon aria-hidden />
                  <span>{name}</span>
                </SidebarMenuButton>
              </SidebarMenuItem>
            ))}
          </SidebarMenu>
        </SidebarGroup>
      </SidebarContent>
    </Sidebar>
  );
}
