"use client";

import { useState } from "react";
import { link } from "@/components/site";
import { Button } from "@/components/ui/button";
import { signIn, signOut, useAddress, useWallets } from "@/lib/wallet";
import { short } from "@/lib/site";

export function WalletSignIn() {
  const address = useAddress();
  const wallets = useWallets();
  const [problem, setProblem] = useState("");
  if (address)
    return (
      <p className="text-sm">
        Signed in as <span className="font-semibold tabular-nums">{short(address)}</span>.{" "}
        <button onClick={() => signOut().catch((e: Error) => setProblem(e.message))} className={link}>Sign out</button>{" "}
        <span role="alert" className="text-destructive">{problem}</span>
      </p>
    );
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        {wallets.map((w) => (
          <Button key={w.name} onClick={() => signIn(w).then(() => setProblem(""), (e: Error) => setProblem(e.message))}>
            Sign in with {w.name}
          </Button>
        ))}
        {!wallets.length && <p className="text-sm text-muted-foreground">No Solana wallet found in this browser. Install Phantom or Solflare, then reload.</p>}
      </div>
      <p role="alert" className="text-sm text-destructive">{problem}</p>
    </div>
  );
}
