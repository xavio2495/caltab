// Relay URL and token, on this device only. Never written into the workbook.
type Store = Pick<Storage, "getItem" | "setItem">;

export function settings(store: Store, partition = "") {
  const key = (name: string) => `${partition}caltab.${name}`;
  return {
    load: () => ({ url: store.getItem(key("url")) ?? "", token: store.getItem(key("token")) ?? "" }),
    save(url: string, token: string) {
      const parsed = URL.canParse(url) ? new URL(url) : null;
      const local = parsed?.protocol === "http:" && ["localhost", "127.0.0.1"].includes(parsed.hostname);
      // the token travels with every request
      if (!parsed || (parsed.protocol !== "https:" && !local)) throw new Error("the relay URL must start with https://");
      if (token.length < 32) throw new Error("the relay token is at least 32 characters");
      store.setItem(key("url"), url);
      store.setItem(key("token"), token);
    },
  };
}
