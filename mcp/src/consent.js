// Runs on the consent screen. The wallet signs the text shown, nothing else; no transaction.
const shown = document.getElementById("message");
const status = document.getElementById("status");
const form = document.forms[0];
const template = shown.textContent;
let found = 0;

async function signIn(wallet) {
  const [account] = (await wallet.features["standard:connect"].connect()).accounts;
  const message = template.replace("{address}", account.address);
  shown.textContent = message;
  const [{ signature }] = await wallet.features["solana:signMessage"].signMessage({ account, message: new TextEncoder().encode(message) });
  form.elements.address.value = account.address;
  form.elements.signature.value = btoa(String.fromCharCode(...signature));
  form.submit();
}

const register = (...wallets) => {
  for (const wallet of wallets.filter((w) => w.features["solana:signMessage"])) {
    const button = document.createElement("button");
    button.textContent = `Sign in with ${wallet.name}`;
    button.addEventListener("click", () => signIn(wallet).catch((e) => (status.textContent = e.message)));
    document.getElementById("wallets").append(button);
    found++;
    status.textContent = "";
  }
  return () => {};
};
window.addEventListener("wallet-standard:register-wallet", (e) => e.detail({ register }));
window.dispatchEvent(new CustomEvent("wallet-standard:app-ready", { detail: { register } }));
setTimeout(() => {
  if (!found) status.textContent = "No wallet found. Open this page in your wallet's browser, or on a computer with its extension.";
}, 1000);
