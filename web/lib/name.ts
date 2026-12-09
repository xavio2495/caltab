"use client";

// What a signed-in user likes to be called: kept in this browser, for each wallet apart.
import { useSyncExternalStore } from "react";

const key = (wallet: string) => `caltab:name:${wallet}`;
const CHANGED = "caltab:name";

function subscribe(changed: () => void) {
  window.addEventListener(CHANGED, changed);
  window.addEventListener("storage", changed);
  return () => {
    window.removeEventListener(CHANGED, changed);
    window.removeEventListener("storage", changed);
  };
}

export function useName(wallet: string) {
  return useSyncExternalStore(subscribe, () => (wallet && localStorage.getItem(key(wallet))) || "", () => "");
}

export function saveName(wallet: string, name: string) {
  if (name.trim()) localStorage.setItem(key(wallet), name.trim());
  else localStorage.removeItem(key(wallet));
  window.dispatchEvent(new Event(CHANGED));
}
