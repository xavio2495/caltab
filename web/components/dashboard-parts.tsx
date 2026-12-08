"use client";

import { useCallback, useEffect, useState } from "react";

/** One read from the API, with its problem if it fails. */
export function Load<T>({ read, children }: { read: () => Promise<T>; children: (value: T, reload: () => void) => React.ReactNode }) {
  const [state, setState] = useState<{ value?: T; problem?: string }>({});
  const reload = useCallback(() => void read().then((value) => setState({ value }), (e: Error) => setState({ problem: e.message })), [read]);
  useEffect(reload, [reload]);
  if (state.problem) return <p role="alert" className="text-destructive">{state.problem}</p>;
  if (state.value === undefined) return <p className="text-muted-foreground">Loading…</p>;
  return children(state.value, reload);
}

export const time = (ms: number) => `${new Date(ms).toISOString().slice(5, 16).replace("T", " ")} UTC`;
export const card = "rounded-2xl border p-4";

export function Table({ head, rows, empty }: { head: string[]; rows: React.ReactNode[][]; empty: string }) {
  if (!rows.length) return <p className="text-muted-foreground">{empty}</p>;
  return (
    <div className="overflow-x-auto rounded-2xl border">
      <table className="w-full text-sm whitespace-nowrap tabular-nums">
        <thead className="bg-muted text-left text-muted-foreground">
          <tr>{head.map((h) => <th key={h} className="px-4 py-2 font-medium">{h}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map((cells, i) => (
            <tr key={i} className="border-t">{cells.map((c, j) => <td key={j} className="px-4 py-2.5">{c}</td>)}</tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
