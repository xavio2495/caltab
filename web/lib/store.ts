"use client";

// One cache for the dashboard: each thing is read once and shared by whatever shows it, again when a
// page is entered, on a timer only where asked, and never while the tab is hidden.
import { useCallback, useEffect, useSyncExternalStore } from "react";

type Held = { data?: unknown; error?: string };
type Entry = { held: Held; at: number; running: boolean; again: boolean; listeners: Set<() => void>; read?: () => Promise<unknown> };

const FRESH_MS = 5_000;
const NOTHING: Held = {};
const cache = new Map<string, Entry>();

function entry(key: string) {
  let found = cache.get(key);
  if (!found) cache.set(key, (found = { held: NOTHING, at: 0, running: false, again: false, listeners: new Set() }));
  return found;
}

function load(e: Entry) {
  if (!e.read) return;
  if (e.running) return;
  e.running = true;
  e.at = Date.now();
  e.read()
    .then(
      (data) => (e.held = { data }),
      // what was there stays, with the problem beside it
      (error: Error) => (e.held = { data: e.held.data, error: error.message }),
    )
    .finally(() => {
      e.running = false;
      for (const changed of e.listeners) changed();
      if (e.again) {
        e.again = false;
        load(e);
      }
    });
}

/** Read it again now, after a change. */
export function reload(key: string) {
  const e = entry(key);
  if (e.running) e.again = true;
  else load(e);
}

export function useData<T>(key: string | null, read: () => Promise<T>, every?: number) {
  const subscribe = useCallback(
    (changed: () => void) => {
      if (!key) return () => {};
      const { listeners } = entry(key);
      listeners.add(changed);
      return () => void listeners.delete(changed);
    },
    [key],
  );
  const held = useSyncExternalStore(subscribe, () => (key ? entry(key).held : NOTHING), () => NOTHING);

  useEffect(() => {
    if (key) entry(key).read = read;
  });
  useEffect(() => {
    if (!key) return;
    const e = entry(key);
    const due = (age: number) => Date.now() - e.at >= age && document.visibilityState === "visible";
    // the first read happens even in a background tab, so that nothing is shown as absent that was never asked for
    if (!e.at || due(FRESH_MS)) load(e);
    const tick = () => due(every ? every - 500 : FRESH_MS) && load(e);
    const timer = every ? setInterval(tick, every) : undefined;
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [key, every]);

  return { data: held.data as T | undefined, error: held.error };
}
