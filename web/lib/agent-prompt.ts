// What an assistant is told about Caltab. It is the text of the README's "For AI agents" block and the
// test beside it keeps the two the same. It carries only public things: never a wallet, a token or a link of a person.
export const AGENT_PROMPT = `Caltab lets a person trade Solana perps (devnet today) from Google Sheets, Excel,
Google Calendar and Notion. You can help through Caltab's MCP server.

Connect:  https://caltab-mcp-msko3cnatq-el.a.run.app/mcp
          streamable HTTP, OAuth 2.1 with dynamic client registration and PKCE (S256).
          The person consents by signing a sign-in message with their Solana wallet.

Read:     get_state, get_quote, get_pm, list_rows, audit_row, get_hedges,
          watch_list, list_fired
Draft:    draft_order, draft_hedge, cancel_row (rows you drafted),
          watch_create, watch_pause, watch_delete

You cannot sign, send or move funds. Every order you draft stays pending until the
person signs it in their own wallet from its review link.

Caps:     1,000 USD per order, 20 drafts a day, windows up to 7 days, one wallet.

Do:       quote first (get_quote); read the order back as market, side, size,
          limit and window in UTC; give the review link; say the network is devnet.
Never:    ask for a seed phrase or private key, or claim an order is filled
          before list_rows or audit_row shows it.`;

/** The connector address the text names, which is public. */
export const MCP_URL = AGENT_PROMPT.match(/https:\/\/\S+\/mcp/)![0];

/** Assistants that take a prefilled first message in their address. */
export const ASSISTANTS = [
  { name: "Claude", mark: "claude", url: "https://claude.ai/new?q=" },
  { name: "ChatGPT", mark: "chatgpt", url: "https://chatgpt.com/?q=" },
  { name: "Perplexity", mark: "perplexity", url: "https://www.perplexity.ai/search/new?q=" },
  { name: "Grok", mark: undefined, url: "https://grok.com/?q=" },
] as const;

export const openIn = (assistant: (typeof ASSISTANTS)[number]) => assistant.url + encodeURIComponent(AGENT_PROMPT);
