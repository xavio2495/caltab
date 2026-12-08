// Encrypts a Notion token in the browser to the worker's public key, so that nothing between the two
// can read it.
const KEY = process.env.NEXT_PUBLIC_NOTION_BOX_PUBLIC_KEY ?? "";

export const canSeal = KEY !== "";

export async function seal(secret: string, publicKey = KEY) {
  const bytes = (b64: string) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  // a PEM or its bare base64
  const der = bytes(publicKey.replace(/-----[^-]+-----|\\n|\s/g, ""));
  const key = await crypto.subtle.importKey("spki", der, { name: "RSA-OAEP", hash: "SHA-256" }, false, ["encrypt"]);
  const box = await crypto.subtle.encrypt({ name: "RSA-OAEP" }, key, new TextEncoder().encode(secret));
  return btoa(String.fromCharCode(...new Uint8Array(box)));
}
