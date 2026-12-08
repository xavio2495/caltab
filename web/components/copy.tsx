"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";

export function Copy({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex flex-wrap items-center gap-2">
      <code className="min-w-0 rounded-lg bg-muted px-3 py-1.5 font-sans text-sm break-all">{value}</code>
      <Button variant="outline" size="sm" aria-label={`Copy ${label}`} onClick={() => navigator.clipboard.writeText(value).then(() => setCopied(true))}>
        {copied ? "Copied" : "Copy"}
      </Button>
    </div>
  );
}
