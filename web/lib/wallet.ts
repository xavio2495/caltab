// Sign in with a Solana wallet through the Wallet Standard. Only the public address is kept; a key
// is never asked for.
"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { api, session } from "@/lib/api";

type Wallet = {
  name: string;
  features: {
    "standard:connect"?: { connect(): Promise<{ accounts: { address: string }[] }> };
    "solana:signMessage"?: { signMessage(input: { account: unknown; message: Uint8Array }): Promise<{ signature: Uint8Array }[]> };
  };
};

/** The wallets this browser offers that can sign a message. */
export function useWallets() {
  const [wallets, setWallets] = useState<Wallet[]>([]);
  useEffect(() => {
    const register = (...found: Wallet[]) => {
      setWallets((have) => [...have, ...found.filter((w) => w.features["solana:signMessage"] && !have.some((x) => x.name === w.name))]);
      return () => {};
    };
    const listen = (e: Event) => (e as CustomEvent<(api: { register: typeof register }) => void>).detail({ register });
    window.addEventListener("wallet-standard:register-wallet", listen);
    window.dispatchEvent(new CustomEvent("wallet-standard:app-ready", { detail: { register } }));
    return () => window.removeEventListener("wallet-standard:register-wallet", listen);
  }, []);
  return wallets;
}

const KEY = "caltab.address";
const CHANGED = "caltab:session";
const subscribe = (changed: () => void) => {
  window.addEventListener(CHANGED, changed);
  return () => window.removeEventListener(CHANGED, changed);
};
const keep = (address: string) => {
  if (address) sessionStorage.setItem(KEY, address);
  else sessionStorage.removeItem(KEY);
  window.dispatchEvent(new Event(CHANGED));
};

let asked = false;

/** The signed-in public address, or "". */
export function useAddress() {
  // the cookie is the truth: another tab, or an earlier visit, may have signed in
  useEffect(() => {
    if (asked || api.sample) return;
    asked = true;
    // signed out answers 401, which has already dropped any address kept here
    api.me().then(({ wallet }) => keep(wallet), () => {});
  }, []);
  return useSyncExternalStore(subscribe, () => sessionStorage.getItem(KEY) ?? "", () => "");
}

export async function signIn(wallet: Wallet) {
  const [account] = (await wallet.features["standard:connect"]!.connect()).accounts;
  if (!account) throw new Error("The wallet shared no account");
  const { message, ticket } = await api.challenge(account.address);
  // only a sign-in for this site is ever put in front of the wallet
  if (!message.startsWith(`${location.host} wants you to sign in`)) throw new Error("The service sent something that is not a sign-in for this site");
  const [{ signature }] = await wallet.features["solana:signMessage"]!.signMessage({ account, message: new TextEncoder().encode(message) });
  await api.verify(ticket, signature);
  keep(account.address);
}

export async function signOut(everywhere = false) {
  await api.logout(everywhere);
  keep("");
}

/** Drops the address kept here, once the service has already ended the session. */
export const forget = () => keep("");
session.ended = forget;
