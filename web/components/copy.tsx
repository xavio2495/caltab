"use client";

import { Check, Copy as CopyIcon } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

/** A long value on one line with its middle left out; the whole of it is what gets copied. */
export const middle = (value: string, room = 36) => (value.length <= room ? value : `${value.slice(0, Math.ceil(room * 0.6))}…${value.slice(-Math.floor(room * 0.3))}`);

/** A value on one line, with a button to copy it and whatever else is done to it beside that. */
export function Copy({ value, label, children }: { value: string; label: string; children?: React.ReactNode }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex items-center gap-2">
      <code title={value} className="w-0 min-w-0 flex-1 truncate rounded-lg bg-muted px-3 py-1.5 font-sans text-sm">{middle(value)}</code>
      <Tooltip>
        <TooltipTrigger render={<Button variant="outline" size="icon-sm" aria-label={`Copy ${label}`} onClick={() => navigator.clipboard.writeText(value).then(() => setCopied(true))} />}>
          {copied ? <Check /> : <CopyIcon />}
        </TooltipTrigger>
        <TooltipContent>{copied ? "Copied" : "Copy"}</TooltipContent>
      </Tooltip>
      {children}
    </div>
  );
}
