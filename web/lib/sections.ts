export const SECTIONS = [
  { id: "overview", name: "Overview" },
  { id: "markets", name: "Markets" },
  { id: "connections", name: "Connections" },
  { id: "orders", name: "Orders" },
  { id: "quick", name: "Quick trades" },
  { id: "limits", name: "Limits" },
  { id: "watches", name: "Watches" },
  { id: "mandates", name: "Agent mandates" },
  { id: "settings", name: "Settings" },
] as const;
export type Section = (typeof SECTIONS)[number]["id"];

export const href = (id: Section) => (id === "overview" ? "/app" : `/app/${id}`);
