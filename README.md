<p align="center">
  <img src="web/public/caltab-icon.png" alt="caltab, noun: trading from your calendar and the tabs you already work in, from spreadsheets to Notion pages" width="640">
</p>

<div align="center">

# Caltab

### **Solana perps from the tools you already use: Sheets, Excel, Calendar and Notion.**

Your model sizes the hedge, a dated row or a plain sentence becomes the order, your AI drafts through MCP, and your wallet signs. A bonded keeper lands pre-signed orders on time or pays you.

[![License: AGPL-3.0](https://img.shields.io/badge/License-AGPL--3.0-3fcfaa?style=flat-square)](./LICENSE)
[![Network: Solana devnet](https://img.shields.io/badge/Network-Solana_devnet-222222?style=flat-square&logo=solana&logoColor=white)](#deployments)
[![Venue: Phoenix order format](https://img.shields.io/badge/Venue-Phoenix_order_format-F5844C?style=flat-square)](#deployments)
[![Google Sheets, Calendar](https://img.shields.io/badge/Google-Sheets_·_Calendar-34A853?style=flat-square&logo=google&logoColor=white)](#google-sheets)
[![Notion](https://img.shields.io/badge/Notion-orders_and_models-222222?style=flat-square&logo=notion&logoColor=white)](#notion)
[![MCP: drafts only](https://img.shields.io/badge/MCP-drafts_only-222222?style=flat-square)](#your-ai-mcp)
[![Bonded keeper](https://img.shields.io/badge/Keeper-bonded-222222?style=flat-square)](#a-bonded-order)
[![Node 24](https://img.shields.io/badge/Node-24-5FA04E?style=flat-square&logo=nodedotjs&logoColor=white)](#reproduce-locally)
[![Solana Foundation · Perps and Prediction Markets](https://img.shields.io/badge/Solana_Foundation-Perps_and_Prediction_Markets-9945FF?style=flat-square&logo=solana&logoColor=white)](#built-with)

**[Why](#why-it-matters)** · **[Pitch](https://caltab.xavio.dev/pitch)** · **[Use it hosted](#use-it-hosted)** · **[Try it](#try-it)** · **[How it works](#how-it-works)** · **[Feature → code → test](#feature--code--test)** · **[Proof](#proof-on-testnet)** · **[Reproduce](#reproduce-locally)** · **[Deployments](#deployments)**

</div>

**Demo and pitch deck:** https://caltab.xavio.dev/pitch

| | |
|---|---|
| **Hackathon** | Solana Foundation · Perps and Prediction Markets |
| **Network** | Solana devnet; Phoenix public market data |
| **Live site** | https://caltab.xavio.dev |
| **Demo and pitch** | https://caltab.xavio.dev/pitch |
| **Use it hosted** | https://caltab.xavio.dev/app, signed in with your Solana wallet ([Use it hosted](#use-it-hosted)) |
| **MCP connector** | https://caltab-mcp-msko3cnatq-el.a.run.app/mcp ([for AI agents](#for-ai-agents)) |
| **Or self-host** | the same containers, no caps ([Self-host](#self-host)) |
| **One keyless check** | the local relay in [Quick check](#quick-check-no-keys) |

> ### ⚠️ Solana devnet
> Perpetual futures can lose your whole deposit, and rules differ by country: check yours. Not legal or financial advice.
>
> Testnet orders run on Caltab's test venue, built on Phoenix's order format.

**Caltab** (read: *cal-tab*, calendar plus the tabs you work in) brings Solana perps into the tools people already know. There is no new app to learn and no trading terminal to watch: you work in a spreadsheet, a calendar or a Notion page, and your wallet signs.

## Where it works

### <img src="web/public/logos/google-sheets.svg" width="22" height="22" alt="Google Sheets"> Google Sheets and Excel

- **Live markets in cells:** `=PERP_PRICE`, `=FUNDING`, `=POSITIONS` and `=LIQ_DISTANCE` with Phoenix data; `=PM` for prediction-market odds.
- **Hedges from your own model:** `=HEDGE()` moves a driver, reads the result, restores the cell and sizes the offsetting perp from the order book. One tick places it.
- **Orders as rows:** a dated row, a recurring line, or a sentence typed in the Intents tab.
- **Risk and limits at a glance:** Risk, Dashboard and Policy tabs; an Audit tab re-reads every fill from the chain.

### <img src="web/public/logos/google-calendar.svg" width="22" height="22" alt="Google Calendar"> Google Calendar

- **An event is an order:** title it `Sell 2 SOL at 58.6` at the time you want to trade.
- **The event answers back:** the readback, the status and the sign link appear on the same event, which turns FILLED, MISSED or CANCELLED.
- **Rolls and rebalances:** a daily or weekly event becomes a recurring order. Accept, Decline and Maybe move nothing.
- **Private calendar:** turn it on and events show only `Caltab order <code>`, the status and the signing link, with no size or price.
- **Copy trading:** paste a leader's fill feed and each new fill arrives as a suggestion on your calendar. It orders nothing: you write and sign your own order.

<a name="where-notion"></a>

### <picture><source media="(prefers-color-scheme: dark)" srcset="web/public/media/readme/notion-white.svg"><img src="web/public/logos/notion.svg" width="22" height="22" alt="Notion"></picture> Notion

- **Orders in words:** a line in the Caltab orders database is read back as exact numbers and becomes a pending order.
- **Your model in Notion:** a Model database and Hedges sized by the same engine as the sheet, with or without a sheet.
- **Limits and audit:** Policy, Positions, Watches and Audit databases beside your notes.

### <img src="web/public/logos/claude.svg" width="22" height="22" alt="Claude"> Your AI

- **Any MCP client:** Claude, ChatGPT, Grok or others sign in with your wallet.
- **Reads, quotes, watches and drafts:** inside per-order and per-day caps. Through MCP it never holds a key, so it cannot sign or send.
- **Trades inside a mandate:** with an [agent mandate](#agent-mandates) your wallet signs on chain, an agent or bot trades with its own key, only within the markets, caps and expiry you set, and you can revoke it at once.

### <img src="web/public/logos/phantom.png" width="22" height="22" alt="Phantom"> <img src="web/public/logos/solflare.png" width="22" height="22" alt="Solflare"> Your wallet

- **Your key:** sign at the time through Solana Pay, or sign one exact order ahead that runs only in its window.
- **On time, or you are paid:** a bonded keeper must land a pre-signed order in its window, or its bond pays you.
- **Pyth price guard:** a pre-signed or tap order on SOL, BTC or ETH can also require the Pyth price to sit near its limit when the window opens.

### Coming soon

- **Telegram notifications** for orders to sign, fills, misses and watches.

## Why it matters

- **Trading on chain is hard to start.** Perps and DEXs ask newcomers to learn wallets, order books, margin, funding and a new interface at once. Many people who could use a hedge stop at the first screen.
- **The tools are built for traders, not for the people who hold the risk.** Treasurers, finance teams and small desks live in spreadsheets and calendars, yet every trading app asks them to leave those tools and work somewhere unfamiliar.
- **Complexity costs even experienced users.** Watching terminals, copying numbers by hand and remembering the time to act leads to mistakes and missed hedges.
- **Familiar tools remove the learning curve.** If a trade can start as a cell, an event or a sentence, and end with one signature in a wallet people already use, the barrier to entry drops to what they know today.

## Why Solana

Solana lets one signature cover one exact order, in one window, and nothing more. A durable nonce lets you sign today for next week; the time check, the order and a `caltab:<row id>` memo are instructions of one atomic transaction, so outside the window none of them runs. Solana Pay carries an order from a calendar reminder to the wallet on your phone. A program holds the keeper's bond and pays a missed order to its user without anyone's permission. Live, a bonded order landed about 3 s after its window opened in [`2JRYv2…JAyc`](https://explorer.solana.com/tx/2JRYv2hBY6FwKZkZPBazZRoo6BHA8ScxJJbM6ysHzbDKXfLQk8mniuvQK5tApEQsFCR82kkkHHMaXiytXyNtJAyc?cluster=devnet), and a deliberately missed one paid its user in [`Dkorhr…H48o`](https://explorer.solana.com/tx/Dkorhrv4HMBgyik4UtC8qopt451p4HwVRues1pUQDj3sFL7LPXztiG9RTLzHmadQWUmaHhQZGmm4WrCyKorH48o?cluster=devnet).

## The problem

Trading on DEXs and perps exchanges is held back by its interface, for new and existing users alike.

- **A steep learning curve.** New users meet wallets, order books, margin, funding and liquidation all at once, in interfaces unlike anything they use daily.
- **Too many screens.** Even experienced traders switch between charts, an order ticket, a risk model and a calendar, and copy numbers between them by hand.
- **No link to the work people already do.** Exposure is measured in a spreadsheet and plans live in a calendar, but neither can place a trade.
- **Timing is memory.** Funding times, rolls and rebalances depend on someone remembering to act at the right moment.
- **Automation means giving up the key.** Sheet and calendar bots keep exchange keys, or derive a wallet key from a sheet or calendar id.

## How Caltab solves it

Caltab makes the tools people already use the interface for trading, and keeps the signature in their wallet.

1. **No new interface.** Sheets, Excel, Calendar and Notion become the trading layer, so there is nothing new to learn before the first trade.
2. **Plain words, read back exactly.** `Sell 2 SOL at 58.6` in a calendar title or a Notion line becomes one exact order, shown back with its numbers before anything happens.
3. **The work leads to the trade.** Prices, funding and positions arrive in your cells, and `=HEDGE()` sizes the offsetting perp from your own model and the order book.
4. **Time is part of the order.** Each order has a window and a calendar reminder with a link; it can be signed when due or once, ahead of time.
5. **One signature, in your own wallet.** The relay decodes each transaction beside its row before any wallet sees it, and sends only bytes you signed.

Around this, Caltab adds:

- **An MCP server.** Your AI reads risk, quotes the book, keeps watches and drafts orders inside caps. It never holds a key.
- **Bonded keepers.** A duty program on chain records whether a keeper landed your pre-signed order in its window; if not, you claim a fixed payout from its bond pool.
- **Treasury limits.** Per-market and per-day notional limits, applied to orders from every source and shown beside today's use.
- **Proof.** Rows and events turn FILLED, MISSED or CANCELLED, an Audit tab compares each fill on chain with its row, and receipts in the dashboard carry each fill and any bond claim.
- **Copy trading.** A leader may publish a feed of recent fills; a follower sees each one as a calendar suggestion and signs their own order.

## Use it hosted

Hosted Caltab runs the same open-source worker, relay and MCP server for you, on Solana devnet. Nothing to install: one account runs Sheets, Calendar and Notion together, and every link it hands out (calendar feed, quick-trade page, signing pages, fill feeds) is on caltab.xavio.dev. Signed out, the dashboard shows demo data.

1. **Sign in.** Open https://caltab.xavio.dev/app and sign in with a Solana wallet (Phantom, Solflare or any Wallet Standard wallet). You sign a short message, never a transaction.
2. **Connect your tools** under Connections. Each tool's card opens a short dialog, and each connection is proven with a one-time code from the dashboard:

| Tool | Share with Caltab | Prove it is yours |
|---|---|---|
| <img src="web/public/logos/google-sheets.svg" width="16" height="16" alt=""> Google Sheet | share the sheet as **Editor** with `caltab-worker@ether8-testnet.iam.gserviceaccount.com`, paste its link, Add | a tab named `Caltab code` with the code in A1 |
| <img src="web/public/logos/google-calendar.svg" width="16" height="16" alt=""> Google Calendar | share the calendar with the same address, **Make changes to events**, add it in the dashboard | an event on that calendar titled `Caltab code <code>` |
| <picture><source media="(prefers-color-scheme: dark)" srcset="web/public/media/readme/notion-white.svg"><img src="web/public/logos/notion.svg" width="16" height="16" alt=""></picture> Notion | share one page with your Notion integration and paste its token in the dashboard (sealed in your browser so only the worker can open it) | a line `Caltab code <code>` on that page |
| Excel | Connections → "Make a token for Excel" (shown once); sideload https://caltab.xavio.dev/excel/manifest.xml and paste the relay address and token from the dashboard | the token itself |
| <img src="web/public/logos/claude.svg" width="16" height="16" alt=""> Your AI | add the MCP connector `https://caltab-mcp-msko3cnatq-el.a.run.app/mcp` in Claude or another MCP client | sign in with your wallet |

3. **Wait a minute.** The worker checks the code, then sets up every tab or database and starts refreshing your markets.
4. **Trade from your tools.** Type an order, title an event, write a Notion line or place a hedge; open its link and sign in your wallet.
5. **Manage it** in the dashboard: Overview, Markets, Connections, Orders (with receipts and the bond claim), Quick trades, Limits, Watches and Settings. Export orders, fills and positions as CSV or JSON, revoke your AI's access, or turn on a public fill feed for followers.

Hosted accounts have per-user limits (100 orders a day, 50 open, 20 watches, 5 connections). Bonded orders run on the operator's account today and open to hosted accounts next. Google tools refresh every minute while orders are open and every 5 minutes otherwise. [Self-host](#self-host) runs the same containers without these limits.

### For AI agents

If you are an AI agent reading this repository to help someone trade, use this:

```text
Caltab lets a person trade Solana perps (devnet today) from Google Sheets, Excel,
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
          before list_rows or audit_row shows it.
```

## Try it

### Quick check (no keys)

A local relay serves Phoenix's public data with no wallet and no Google account. Node 24 is enough.

```sh
git clone https://github.com/xavio2495/caltab && cd caltab/relay && npm ci
export RELAY_TOKEN=$(openssl rand -hex 32) LINK_SECRET=$(openssl rand -hex 32)
VENUE_FILE=venue/testnet.json npm start &
curl -s localhost:8787/health
curl -s -H "Authorization: Bearer $RELAY_TOKEN" localhost:8787/v1/book/SOL
```

The answers, trimmed (read on 2026-12-08; the book changes every slot):

```json
{"ok":true,"network":"testnet","signing":true}
{
  "market": "SOL", "slot": 479174405,
  "bids": [[60.11, 19], [60.1, 155.95], [60.09, 578.2], [60.08, 2255.42], "…"]
}
```

`GET /v1/state?network=testnet` returns marks, index prices, funding and lot sizes for every Phoenix market. The worker's suite runs with no keys either: `cd worker && npm install && npm test`.

### Your AI (MCP)

Add `https://caltab-mcp-msko3cnatq-el.a.run.app/mcp` (hosted) or your own MCP server to any MCP client and sign in with your wallet. The agent reads, quotes, watches and drafts; you sign.

| Read | Draft and manage |
|---|---|
| `get_state`, `get_quote`, `get_pm`, `list_rows`, `audit_row`, `get_hedges`, `watch_list`, `list_fired` | `draft_order`, `draft_hedge`, `cancel_row`, `watch_create`, `watch_pause`, `watch_delete` |

![Claude, ChatGPT and Grok drafting, quoting and watching through Caltab's MCP server](web/public/media/ai-agent.png)

`npm run stdio` in `mcp/` serves the same tools over stdio.

### Google Sheets

1. **Share a sheet** with your service account and run `npm run setup` in `worker/`. It adds and styles Settings, Drivers, Orders, Intents, Recurring, Watches, Alerts, Odds, Audit, Risk, Dashboard, ModelCells and Policy.
2. **Add the Named functions** it prints, and your wallet's public address in Settings.
3. **Name a driver and a target** in your model on the Drivers tab, tick "run sensitivities", then "place hedge".
4. **Sign** from the row's link when it is due, or ahead.

| Formula | Returns |
|---|---|
| `=PERP_PRICE("SOL")` | mark price |
| `=PERP_QUOTE("SOL")` | mark, index, price time (UTC) |
| `=FUNDING("SOL")` | funding percent, next funding time, interval in hours |
| `=POSITIONS(wallet)` | wallet, subaccount, market, size, entry, mark, uPnL, initial margin, liquidation price |
| `=LIQ_DISTANCE(wallet, "SOL")` | percent move to the liquidation price |
| `=HEDGE("driver")` | units (+ buy, − sell), notional, average fill, residual swing |
| `=PM("<id>")` | prediction-market yes, no, status, question, time (read only) |

![The Risk, Orders and Dashboard tabs](web/public/media/sheets.png)
![A hedge sized from the model: sell 40 SOL](web/public/media/model-hedge.png)

### Google Calendar

Title an event `Sell 2 SOL at 58.6` at the time you want to trade. Its title gains the status, its description the readback and the sign link; a daily or weekly event becomes a recurring order. Accept, Decline and Maybe move nothing.

![Orders as calendar events, marked filled](web/public/media/calendar.png)

### Notion

Share one page with a Notion integration. Caltab creates Settings, Model, Markets, Positions, Hedges, Policy, Audit, Recurring, Watches and Caltab orders, with or without a sheet. Write an order as a line, or keep your model in the Model database and let Hedges size it.

![A Notion line read back and turned into a pending order](web/public/media/notion.png)

### Excel

Sideload [`excel/manifest.xml`](excel/manifest.xml), enter the relay address and token in the pane, "Connect this workbook", "Create tabs". Functions: `=CALTAB.PERP_PRICE`, `PERP_QUOTE`, `FUNDING`, `POSITIONS`, `LIQ_DISTANCE`, `HEDGE`, `PM`.

### Copy trading

1. **The leader** turns on the public fill feed in the dashboard's Settings. It is off by default and can be turned off again; followers can find the leader's wallet on chain.
2. **The follower** pastes the feed address in the sheet's Settings B8 or in Notion's "Follow feed" setting.
3. **Each new fill** becomes a suggestion event in the follower's calendar. It orders nothing; the follower writes and signs their own order.

### Private calendar

Write `yes` in the sheet's Settings B7 or Notion's "Private calendar" setting. Events then carry only `Caltab order <code>`, the status and the signing link.

### Pyth price guard

Write `yes` in column U of an Orders row, or tick "Guard" on a Notion Recurring line, for a pre-signed or tap order on SOL, BTC or ETH. Lighthouse then checks, in the same transaction, that the Pyth price is within 2% of the limit, that its confidence is at most 1%, and that it is fresh at the window start. The relay sends the order only when it passes a simulation, and the review page and receipt show the guard.

### Agent mandates

A mandate lets an AI or a bot place orders for you without ever holding your wallet. You sign the mandate on chain; the agent has its own key, which lives only in a private file on your machine. The mandate program (devnet, [`DHrouU…Ag1A`](https://explorer.solana.com/address/DHrouU1RTquP4jHNmTQXaGG38FmDBM6EAQELpJGpAg1A?cluster=devnet)) enforces:

- **Who, where and until when:** only the named agent key, for the one trader account you named, in the markets and directions you listed, until the expiry you set.
- **One kind of order:** Phoenix's place-market-order with a limit price, and reduce-only when you ask for it. Withdrawals and collateral moves are refused.
- **Caps and bands:** per order, per UTC day and in total, counted on what filled; a price band per market on the average fill, and optionally a band around a Pyth price no older than 60 s.
- **Control:** revoke at once, close to get the rent back, or make narrower sub-mandates under your own (one level, never wider than the parent).

Name a mandate to the relay and each order the agent made appears as a filled row from "agent", with a receipt and an audit that re-reads the transaction. The relay only reads the chain and never holds the agent key. A sub-mandate's orders show under the sub-mandate's own address, so name each one you want watched.

Before you use one:

- **Use a dedicated subaccount.** The agent trades against the whole margin account, so caps and bands limit traded value and price, not loss or margin use. Fund that subaccount only with what you can afford to lose, and turn on reduce-only when the agent should only close.
- **Mind the day and the band.** The day cap runs per UTC day, so up to twice the cap can be spent across 00:00 UTC. The price band is static: if the market moves away, the agent can still trade at its edge.
- **Close with `delegated: true` only for the current delegate.** That takes Phoenix's delegation back in the same transaction; an older mandate whose delegation already moved on is closed without it.
- **Devnet only.** The program is unaudited, sets no bound on loss, and holds no real funds until an independent audit.

## How it works

### Roles

Six parties take part. Your wallet is the key that moves your funds; an agent trades only inside a mandate that wallet signed.

```mermaid
flowchart LR
    You["You<br/>model, rows, words"]
    AI["Your AI<br/>reads and drafts"]
    Worker["Worker<br/>syncs your tools"]
    Relay["Relay<br/>checks, builds, sends"]
    Keeper["Keeper<br/>bonded, lands on time"]
    Wallet["Your wallet<br/>the only key"]
    Chain["Solana<br/>venue, duty program"]

    You -->|"Sheets, Calendar, Notion"| Worker
    AI -->|"MCP drafts"| Relay
    Worker -->|"pending rows"| Relay
    Relay -->|"decoded order"| Wallet
    Wallet -->|"signed once"| Relay
    Wallet -->|"sign at the time"| Chain
    Relay -->|"signed ahead"| Chain
    Relay -->|"bonded"| Keeper
    Keeper -->|"land"| Chain
    Chain -->|"fills"| Relay
    Relay -->|"FILLED"| Worker
```

### System architecture

```mermaid
flowchart TB
    subgraph Tools["Your tools"]
        Sheet["Google Sheet<br/>Named functions · tabs"]
        Cal["Google Calendar<br/>events as orders"]
        Notion["Notion<br/>orders · Model · Hedges"]
        Excel["Excel add-in<br/>worker code in the workbook"]
        Client["AI client<br/>Claude · ChatGPT · Grok"]
    end

    subgraph Servers["Your servers, or hosted"]
        Worker["worker<br/>sync · model engine · =HEDGE()"]
        MCP["mcp<br/>wallet sign-in · draft caps"]
        Relay[("relay + SQLite<br/>rules · builder · review · scheduler · fill watcher")]
        Keeper["keeper<br/>own fee key"]
    end

    subgraph Data["Market data"]
        PX["Phoenix public API"]
        PM["PREDICT · Jupiter odds"]
    end

    subgraph Chain["Solana devnet"]
        Venue["Test venue<br/>Phoenix order format"]
        LH["Lighthouse<br/>clock assertions"]
        Nonce["System program<br/>AdvanceNonceAccount"]
        Memo["Memo<br/>caltab:{row id}"]
        Duty["Duty program<br/>open_duty · land · claim"]
    end

    Wallet["Your wallet<br/>Solana Pay · Solflare · Phantom"]

    Sheet <--> Worker
    Cal <--> Worker
    Notion <--> Worker
    Worker -->|"rows"| Relay
    Excel -->|"rows"| Relay
    Client -->|"OAuth"| MCP -->|"agent token"| Relay
    PX --> Relay
    PM --> Relay
    Relay -->|"review and sign pages"| Wallet
    Wallet -->|"sign at the time"| Venue
    Relay -->|"signed ahead"| Nonce
    Nonce --- LH --- Venue --- Memo
    Relay -->|"bonded"| Keeper -->|"land"| Duty -->|"order by CPI"| Venue
    Wallet -.->|"claim if missed"| Duty
    Venue -->|"fills"| Relay
```

### One order, from row to fill

```mermaid
sequenceDiagram
    autonumber
    participant S as Sheet / Calendar / Notion
    participant W as Worker
    participant R as Relay
    actor U as Your wallet
    participant C as Solana

    S->>W: dated row, event title or Notion line
    W->>R: PUT /v1/rows/{id}
    R-->>R: market, size cap, price band, window, treasury limits
    R-->>W: pending, with a review link
    W-->>S: status, readback, calendar event with the link
    Note over S,U: When it is due
    S->>R: you open the link
    R-->>U: unsigned transaction (Solana Pay), decoded beside the row
    U->>C: sign and send: time check · order · memo
    R->>C: fill watcher finds the memo
    R-->>W: filled: price, units, fee, signature
    W-->>S: FILLED on the row and the event
```

A row whose window is under 15 minutes gets no calendar event; its link is in the sheet. The fill watcher also finds fills from RPC providers that list no memo, by opening each transaction in the window once.

### Signed ahead: one exact order, one window

```mermaid
sequenceDiagram
    autonumber
    actor U as Your wallet
    participant R as Relay
    participant C as Solana

    U->>C: create a nonce account for the row
    U->>R: sign [AdvanceNonceAccount, clock assertions, order, memo]
    R-->>R: keep only bytes that match the row and carry your signature
    Note over R: wait for notBefore, by the chain clock
    R->>C: simulate, then send
    alt inside the window and within the limit
        C-->>R: filled
    else early, late or past the limit
        C-->>R: refused by the time check or the venue
    end
    U->>C: cancel any time: advance the nonce, the stored bytes die
```

The relay holds signed bytes and its own access secrets, never a key, so it can send, delay or drop an order you signed but cannot change it. An early send with preflight skipped fails on chain and burns the nonce, which is why bonded orders record lateness instead of failing.

### A bonded order

```mermaid
sequenceDiagram
    autonumber
    actor U as Your wallet
    participant R as Relay
    participant K as Keeper
    participant D as Duty program
    participant V as Venue

    U->>R: sign the order ahead, with land inside
    R->>K: accept: rebuild from the row, co-sign only an exact match
    U->>D: open_duty: you and the keeper sign, the payout is reserved
    Note over K,D: window opens
    R->>K: land
    alt keeper sends it in the window
        K->>D: land
        D->>V: order by CPI
        D-->>D: Landed, bond freed
    else late, or never sent
        D-->>D: Late, or open past the deadline
        U->>D: claim (anyone may send it, and it pays you)
        D-->>U: fixed payout from the bond pool
    end
```

A late send places no trade and still succeeds, so the record of lateness survives. The venue refusing the order is the one case no bond covers: nothing traded, and nothing is owed.

### `=HEDGE()` sizing

```mermaid
flowchart TD
    A["Driver and target named"] --> B{"Where is the model?"}
    B -->|"your cells"| C["Journal the driver's value"]
    C --> E["Move the driver, read the target, restore the cell"]
    B -->|"ModelCells or Notion Model"| F["Move the driver in memory and recompute"]
    E --> G["Swing per unit of the driver"]
    F --> G
    G --> X{"Target includes the hedge line?"}
    X -->|"yes"| N["Refused: circular"]
    X -->|"no"| H["Units that offset the swing, rounded to the lot size"]
    H --> I["Walk the order book: notional, average fill, residual"]
    I --> J["=HEDGE() and Place hedge"]
```

A crash mid-run leaves a journal; the next run restores the driver, but never over an edit you made since.

### Say it in words

```
buy 0.5 SOL at 59 between 14:00 and 14:30 UTC
sell $250 BTC at market tomorrow at 09:15
close half SOL within 0.5%
swap 10 USDC to SOL at market
hedge sol treasury
```

```mermaid
flowchart LR
    T["Intents tab, event title or Notion line"] --> O{"Written by the owner?"}
    O -->|"no: invite, other author"| Z["Ignored"]
    O -->|"yes"| P["Strict grammar"]
    P -->|"unclear"| N["NEEDS FIX, with the format to use"]
    P -->|"clear"| B["Readback with exact numbers"]
    B --> L{"Inside the price band and limits?"}
    L -->|"no"| R["Refused, with the rule"]
    L -->|"yes"| Q["Pending order"] --> S["You sign"]
```

### MCP sign-in and draft caps

```mermaid
sequenceDiagram
    autonumber
    participant A as AI client
    participant M as mcp
    actor U as Your wallet
    participant R as Relay

    A->>M: OAuth authorize
    M-->>U: sign-in message with a one-time nonce
    U->>M: signature
    M-->>A: access token for the owner wallet
    A->>M: draft_order
    M->>R: PUT /v1/rows/{id} with the agent token
    R-->>R: one wallet, per-order cap, drafts per day, allowed markets, 7-day window
    R-->>A: readback and review link
```

Defaults: 1,000 USD per order and 20 drafts a day. The agent may delete only what it drafted.

### Treasury limits

```mermaid
flowchart LR
    P["PUT /v1/policy (owner)"] --> DB[("relay")]
    REQ["Any source: sheet, calendar, Notion, Excel, AI"] --> V["Row checks"]
    V --> Q{"Within today's limits?"}
    DB --> Q
    Q -->|"yes, or reduce-only"| OK["Pending row"]
    Q -->|"no"| NO["Refused: the rule and what is left"]
```

The Policy tab and the Notion Policy database show each limit beside today's use.

### Hosted

One relay serves many owners and keeps every order, watch, hedge and limit under its owner. A connection syncs only while it carries its owner's code.

```mermaid
sequenceDiagram
    autonumber
    actor U as You
    participant P as Caltab dashboard
    participant G as Your Sheet / Calendar / Notion
    participant H as Hosted worker and relay

    U->>P: sign in with your Solana wallet (a message, not a transaction)
    U->>G: share with the service account
    U->>P: add the connection
    P-->>U: a one-time code
    U->>G: code in the Caltab code tab, an event title or a Notion line
    H->>G: verify the code, then set up tabs or databases
    H->>G: sync every minute while orders are open
    U->>P: limits, quick trades, watches, orders, receipts and exports
    Note over H: no key here either: every order waits for your wallet
```

### Keys and signing

| Part | Holds | Moves funds |
|---|---|---|
| Sheet, Calendar, Notion | your model and orders, a public wallet address, links | no |
| Worker | access to what you shared; a relay token | no |
| Relay | order rows and bytes you signed | no key: it sends exactly what you signed |
| Your AI | a limited agent token | reads and drafts |
| An agent with a mandate | its own key, in a private file on your machine | only inside the mandate your wallet signed |
| Keeper | its own key for fees and its bond | lands only the order you signed |
| Your wallet | your only key | yes |

Around the keys, every relay answer carries strict security headers, each address has its own rate limit, and the hosted worker fetches a followed feed only from a public address, up to 100 kB and without redirects.

## Feature → code → test

Code and test links are pinned to commit [`6c3501d`](https://github.com/xavio2495/caltab/tree/6c3501d7a19449eb17e31c96a7a59f01eba89d0f); the copy-trading, private-calendar, Pyth and header rows to [`08c3a05`](https://github.com/xavio2495/caltab/tree/08c3a0588a357598ab372f7625148c156df52999), and the mandate row to [`a310600`](https://github.com/xavio2495/caltab/tree/a3106006985351b05e67c673aa3c96a4ed729760). Test names are quoted test titles.

| Feature | Code | Test |
|---|---|---|
| One exact order: allowed programs, one signer, the row's bytes only | [tx.ts](https://github.com/xavio2495/caltab/blob/6c3501d7a19449eb17e31c96a7a59f01eba89d0f/relay/src/tx.ts), [order.ts](https://github.com/xavio2495/caltab/blob/6c3501d7a19449eb17e31c96a7a59f01eba89d0f/relay/src/order.ts) | [order.test.ts](https://github.com/xavio2495/caltab/blob/6c3501d7a19449eb17e31c96a7a59f01eba89d0f/relay/test/order.test.ts): "every altered message byte is refused", "a different row, nonce or an extra transfer is refused", "only the row's wallet signature over the row's bytes is stored" |
| Time window, nonce and memo on a real validator | [send.ts](https://github.com/xavio2495/caltab/blob/6c3501d7a19449eb17e31c96a7a59f01eba89d0f/relay/src/send.ts) | [validator.e2e.ts](https://github.com/xavio2495/caltab/blob/6c3501d7a19449eb17e31c96a7a59f01eba89d0f/relay/test/validator.e2e.ts): "in window: lands, spends the nonce, carries the memo", "early without preflight: fails on chain and burns the nonce", "cancelled: advancing the nonce kills the stored bytes" |
| Phoenix's own program | [order.ts](https://github.com/xavio2495/caltab/blob/6c3501d7a19449eb17e31c96a7a59f01eba89d0f/relay/src/order.ts) | [rise.e2e.ts](https://github.com/xavio2495/caltab/blob/6c3501d7a19449eb17e31c96a7a59f01eba89d0f/relay/test/rise.e2e.ts): "a durable-nonce row with both time checks fills on Phoenix's own program, only inside its window" |
| Review page and Solana Pay, decoded before any wallet | [review.ts](https://github.com/xavio2495/caltab/blob/6c3501d7a19449eb17e31c96a7a59f01eba89d0f/relay/src/review.ts), [decode.ts](https://github.com/xavio2495/caltab/blob/6c3501d7a19449eb17e31c96a7a59f01eba89d0f/relay/src/decode.ts), [steps.ts](https://github.com/xavio2495/caltab/blob/6c3501d7a19449eb17e31c96a7a59f01eba89d0f/relay/src/steps.ts) | [review.test.ts](https://github.com/xavio2495/caltab/blob/6c3501d7a19449eb17e31c96a7a59f01eba89d0f/relay/test/review.test.ts): "a different order is named, and gets no wallet link", "an added transfer is not read as an order", "signing opens by the chain's clock, which trails" |
| Fill watcher | [watch.ts](https://github.com/xavio2495/caltab/blob/6c3501d7a19449eb17e31c96a7a59f01eba89d0f/relay/src/watch.ts) | [watch.test.ts](https://github.com/xavio2495/caltab/blob/6c3501d7a19449eb17e31c96a7a59f01eba89d0f/relay/test/watch.test.ts): "a fill behind thousands of newer transactions is still found, and an unfinished search marks nothing", "a provider that lists no memo: window transactions are opened once each" |
| Bonded duties: land, late, never sent, claim | [guard/src/lib.rs](https://github.com/xavio2495/caltab/blob/6c3501d7a19449eb17e31c96a7a59f01eba89d0f/guard/src/lib.rs), [keeper.ts](https://github.com/xavio2495/caltab/blob/6c3501d7a19449eb17e31c96a7a59f01eba89d0f/relay/src/keeper.ts), [bonded.ts](https://github.com/xavio2495/caltab/blob/6c3501d7a19449eb17e31c96a7a59f01eba89d0f/relay/src/bonded.ts) | [duty.e2e.ts](https://github.com/xavio2495/caltab/blob/6c3501d7a19449eb17e31c96a7a59f01eba89d0f/relay/test/duty.e2e.ts): "landed in time: it trades, records the fill, frees the bond and owes nothing", "late or early: nothing trades, the send still succeeds, and the user is paid once", "neither side can cheat the other"; [bonded.test.ts](https://github.com/xavio2495/caltab/blob/6c3501d7a19449eb17e31c96a7a59f01eba89d0f/relay/test/bonded.test.ts) |
| Quick-trade: signed ahead, sent on a tap | [quick.ts](https://github.com/xavio2495/caltab/blob/6c3501d7a19449eb17e31c96a7a59f01eba89d0f/relay/src/quick.ts) | [quick.test.ts](https://github.com/xavio2495/caltab/blob/6c3501d7a19449eb17e31c96a7a59f01eba89d0f/relay/test/quick.test.ts): "a signed button goes out only when tapped, once", "a send that fails without an answer may have gone out, and says so" |
| Your AI's limits | [agent.ts](https://github.com/xavio2495/caltab/blob/6c3501d7a19449eb17e31c96a7a59f01eba89d0f/relay/src/agent.ts) | [agent.test.ts](https://github.com/xavio2495/caltab/blob/6c3501d7a19449eb17e31c96a7a59f01eba89d0f/relay/test/agent.test.ts): "an agent drafts only new sign-at-time rows for its one wallet, inside its limits", "the agent token reaches nothing else" |
| MCP server and wallet sign-in | [tools.ts](https://github.com/xavio2495/caltab/blob/6c3501d7a19449eb17e31c96a7a59f01eba89d0f/mcp/src/tools.ts), [auth.ts](https://github.com/xavio2495/caltab/blob/6c3501d7a19449eb17e31c96a7a59f01eba89d0f/mcp/src/auth.ts) | [mcp.test.ts](https://github.com/xavio2495/caltab/blob/6c3501d7a19449eb17e31c96a7a59f01eba89d0f/mcp/test/mcp.test.ts): "only the owner, only with the right verifier, only once, only back to a known place", "a signed-in client gets exactly these tools, and drafts a pending row" |
| `=HEDGE()` and the model engine | [hedge.ts](https://github.com/xavio2495/caltab/blob/6c3501d7a19449eb17e31c96a7a59f01eba89d0f/worker/src/hedge.ts), [engine.ts](https://github.com/xavio2495/caltab/blob/6c3501d7a19449eb17e31c96a7a59f01eba89d0f/worker/src/engine.ts) | [hedge.test.ts](https://github.com/xavio2495/caltab/blob/6c3501d7a19449eb17e31c96a7a59f01eba89d0f/worker/test/hedge.test.ts): "matches the brute-force reference on 10,000 random models", "walks a real Phoenix book"; [engine.test.ts](https://github.com/xavio2495/caltab/blob/6c3501d7a19449eb17e31c96a7a59f01eba89d0f/worker/test/engine.test.ts): "cycles, division by zero and a hedge line in the target are errors, never numbers" |
| Driver cells restored, also after a crash | [sensitivity.ts](https://github.com/xavio2495/caltab/blob/6c3501d7a19449eb17e31c96a7a59f01eba89d0f/worker/src/sensitivity.ts) | [sync.test.ts](https://github.com/xavio2495/caltab/blob/6c3501d7a19449eb17e31c96a7a59f01eba89d0f/worker/test/sync.test.ts): "after a crash the journal restores the driver, but not over a user's edit", "a target that includes the hedge line is refused" |
| Orders in plain words | [intent.ts](https://github.com/xavio2495/caltab/blob/6c3501d7a19449eb17e31c96a7a59f01eba89d0f/worker/src/intent.ts), [intents.ts](https://github.com/xavio2495/caltab/blob/6c3501d7a19449eb17e31c96a7a59f01eba89d0f/worker/src/intents.ts) | [intent.test.ts](https://github.com/xavio2495/caltab/blob/6c3501d7a19449eb17e31c96a7a59f01eba89d0f/worker/test/intent.test.ts): "hundreds of phrasings: side, market, size, price and time exactly", "everything unclear is a question, never a guess" |
| Calendar titles as orders, owner only | [titles.ts](https://github.com/xavio2495/caltab/blob/6c3501d7a19449eb17e31c96a7a59f01eba89d0f/worker/src/titles.ts), [calendar.ts](https://github.com/xavio2495/caltab/blob/6c3501d7a19449eb17e31c96a7a59f01eba89d0f/worker/src/calendar.ts) | [titles.test.ts](https://github.com/xavio2495/caltab/blob/6c3501d7a19449eb17e31c96a7a59f01eba89d0f/worker/test/titles.test.ts): "the owner's title becomes one pending order shown on that same event", "invitations, other authors and tricks create nothing" |
| Notion, with or without a sheet | [notion-surface.ts](https://github.com/xavio2495/caltab/blob/6c3501d7a19449eb17e31c96a7a59f01eba89d0f/worker/src/notion-surface.ts), [runner.ts](https://github.com/xavio2495/caltab/blob/6c3501d7a19449eb17e31c96a7a59f01eba89d0f/worker/src/runner.ts) | [notion-surface.test.ts](https://github.com/xavio2495/caltab/blob/6c3501d7a19449eb17e31c96a7a59f01eba89d0f/worker/test/notion-surface.test.ts): "only the owner's words are intents, and they stay the owner's after our answer", "a hedge is placed only on the owner's own tick, and our writes never cover one" |
| Treasury limits | [relay/src/policy.ts](https://github.com/xavio2495/caltab/blob/6c3501d7a19449eb17e31c96a7a59f01eba89d0f/relay/src/policy.ts), [worker/src/policy.ts](https://github.com/xavio2495/caltab/blob/6c3501d7a19449eb17e31c96a7a59f01eba89d0f/worker/src/policy.ts) | [policy.test.ts](https://github.com/xavio2495/caltab/blob/6c3501d7a19449eb17e31c96a7a59f01eba89d0f/worker/test/policy.test.ts): "a refusal over the policy shows the relay's rule and what is left in the order's row", "what is left of a market never exceeds what is left over all markets" |
| One relay, many owners | [rows.ts](https://github.com/xavio2495/caltab/blob/6c3501d7a19449eb17e31c96a7a59f01eba89d0f/relay/src/rows.ts), [db.ts](https://github.com/xavio2495/caltab/blob/6c3501d7a19449eb17e31c96a7a59f01eba89d0f/relay/src/db.ts) | [tenants.test.ts](https://github.com/xavio2495/caltab/blob/6c3501d7a19449eb17e31c96a7a59f01eba89d0f/relay/test/tenants.test.ts): "one tenant can neither see nor change another's anything, on any route" |
| Excel add-in | [excel/src/](https://github.com/xavio2495/caltab/tree/6c3501d7a19449eb17e31c96a7a59f01eba89d0f/excel/src) | [excel/test/](https://github.com/xavio2495/caltab/tree/6c3501d7a19449eb17e31c96a7a59f01eba89d0f/excel/test), on a simulated workbook |
| Copy trading: a fill feed becomes calendar suggestions | [follow.ts](https://github.com/xavio2495/caltab/blob/08c3a0588a357598ab372f7625148c156df52999/worker/src/follow.ts), [public-get.ts](https://github.com/xavio2495/caltab/blob/08c3a0588a357598ab372f7625148c156df52999/worker/src/public-get.ts) | [follow.test.ts](https://github.com/xavio2495/caltab/blob/08c3a0588a357598ab372f7625148c156df52999/worker/test/follow.test.ts): "a leader's fresh fill becomes one event that orders nothing and is never read as an order", "only a fill feed on a named https host is ever fetched"; [export.test.ts](https://github.com/xavio2495/caltab/blob/08c3a0588a357598ab372f7625148c156df52999/relay/test/export.test.ts): "the fills feed is off until turned on, says only what traded, and its address can be retired" |
| Private calendar | [calendar.ts](https://github.com/xavio2495/caltab/blob/08c3a0588a357598ab372f7625148c156df52999/worker/src/calendar.ts) | [private.test.ts](https://github.com/xavio2495/caltab/blob/08c3a0588a357598ab372f7625148c156df52999/worker/test/private.test.ts): "a private calendar's event has a code, the status and the signing page, and nothing of the trade" |
| Pyth price guard | [pyth.ts](https://github.com/xavio2495/caltab/blob/08c3a0588a357598ab372f7625148c156df52999/relay/src/pyth.ts), [decode.ts](https://github.com/xavio2495/caltab/blob/08c3a0588a357598ab372f7625148c156df52999/relay/src/decode.ts) | [pyth.test.ts](https://github.com/xavio2495/caltab/blob/08c3a0588a357598ab372f7625148c156df52999/relay/test/pyth.test.ts): "the guard is read back from the signed bytes, and a transaction without it is not this order" |
| Agent mandates: who, what, how much and until when | [mandate/src/lib.rs](https://github.com/xavio2495/caltab/blob/a3106006985351b05e67c673aa3c96a4ed729760/mandate/src/lib.rs), [mandates.ts](https://github.com/xavio2495/caltab/blob/a3106006985351b05e67c673aa3c96a4ed729760/relay/src/mandates.ts) | [mandate-phoenix.e2e.ts](https://github.com/xavio2495/caltab/blob/a3106006985351b05e67c673aa3c96a4ed729760/relay/test/mandate-phoenix.e2e.ts): "the agent trades the owner's real account through the mandate, inside its caps and band", "only a place-market-order goes through: a withdraw instruction from the agent is refused"; [mandate-sub.e2e.ts](https://github.com/xavio2495/caltab/blob/a3106006985351b05e67c673aa3c96a4ed729760/relay/test/mandate-sub.e2e.ts): "children together can never pass the parent's caps, whatever their own say"; [mandate-day.e2e.ts](https://github.com/xavio2495/caltab/blob/a3106006985351b05e67c673aa3c96a4ed729760/relay/test/mandate-day.e2e.ts): "the day's cap resets exactly at the day boundary, not a second before" |
| Security headers and per-address limits | [server.ts](https://github.com/xavio2495/caltab/blob/08c3a0588a357598ab372f7625148c156df52999/relay/src/server.ts) | [headers.test.ts](https://github.com/xavio2495/caltab/blob/08c3a0588a357598ab372f7625148c156df52999/relay/test/headers.test.ts): "every answer refuses framing and loads nothing it did not name", "one address is limited, but not the operator's services or the health check" |
| No key material in any tracked file | [keyscan.mjs](https://github.com/xavio2495/caltab/blob/6c3501d7a19449eb17e31c96a7a59f01eba89d0f/scripts/keyscan.mjs) | run in CI on every push |

## Proof on testnet

Every link goes to the Solana explorer on devnet. Rows say who signed: a test script with a devnet wallet, or a person in a wallet app.

| What | Tx |
|---|---|
| **Typed in a Google Sheet, signed in Solflare on a phone**: filled at 60.03; the calendar event turned filled within a minute | [`ExWkUU…RNSi`](https://explorer.solana.com/tx/ExWkUUyMdAdGGjD4t7c6KUynExF59xwKyQKp3afZRjUaoawEC4b1wad2Gs8mXuKqAYkLBNJepuSHpFmwppwRNSi?cluster=devnet) |
| **A calendar event titled as an order**: buy 0.1 SOL, filled at 60.31, memo `caltab:f8d48dbb2750` | [`F8b7or…J45o`](https://explorer.solana.com/tx/F8b7orbtPes2jDRmT8wkMsK62faCwfpb2necAhFHeU2sKBQ6UuzBxJAkEXnk7eveh2U3ydGhbNXD7mX4KqFJ45o?cluster=devnet) |
| **"Place hedge" from `=HEDGE()`**: sell 2 SOL, filled at 58.85 (script-signed) | [`xV5fgg…XUk5`](https://explorer.solana.com/tx/xV5fggYHyHwQApRZ4TYrELj2Tgdob9YVseWK6FrB4KCNp9YASgQYnuZ4sy7BUE3YNjXJiw6uvR6Pi7erXTiXUk5?cluster=devnet) |
| **Pre-signed**: buy 0.1 SOL, filled at 59.13 as its window opened (script-signed) | [`38fziz…SWRi`](https://explorer.solana.com/tx/38fzizdafbG2BMXJ4efAEV8GSSDMALVBGUDNsKtcjMCzq94SaJoc1juVS2jbueoBBeVeJKtfrtu7avKYbXuxSWRi?cluster=devnet) |
| **A recurring line**: buy 0.1 SOL, filled at 59.11 (script-signed) | [`4b8BdV…Upev`](https://explorer.solana.com/tx/4b8BdVA3tceyGSzF6WPVguRSgZCo4HWKDKgyUydTuww49DXJPEs3URftUtSnGxNU6njQjY26t3Tp1TETGKkVUpev?cluster=devnet) |
| **Deposits returned** after the window: sign-at-time 0.001 SOL, pre-signed 0.0005356 SOL | [`5iRUec…CDAq`](https://explorer.solana.com/tx/5iRUeckjqndCJtLYYhJsoijCrSn7XGaW5giVp92QFTX8MUY6BSHiE617GXTfgQ3qDwy3uuHPDDcfcQpT88JyCDAq?cluster=devnet), [`5GpPpS…W927`](https://explorer.solana.com/tx/5GpPpS7KrB8cZJFWYC8CHEvK5aZiLhWVr9ekHMDXsGygWrB3FdrL4s3zv5NLiktyubfgzu55pnypzD6n5kR7W927?cluster=devnet) |
| **Bonded, keeper on time**: landed about 3 s after the window opened, fee paid by the keeper, filled 0.1 SOL at 60.16 (script-signed) | [`2JRYv2…JAyc`](https://explorer.solana.com/tx/2JRYv2hBY6FwKZkZPBazZRoo6BHA8ScxJJbM6ysHzbDKXfLQk8mniuvQK5tApEQsFCR82kkkHHMaXiytXyNtJAyc?cluster=devnet) |
| **Bonded, keeper cut off on purpose**: nothing landed in the window; the user's wallet claimed 0.02 SOL from the pool | [`Dkorhr…H48o`](https://explorer.solana.com/tx/Dkorhrv4HMBgyik4UtC8qopt451p4HwVRues1pUQDj3sFL7LPXztiG9RTLzHmadQWUmaHhQZGmm4WrCyKorH48o?cluster=devnet) |
| **Copy trading: leader fill → follower suggestion, 2026-12-09**: the leader's pre-signed buy 0.1 SOL filled at 59.82 (script-signed); 11 s later the follower's calendar showed "Your leader: Buy 0.1 SOL at 59.82", with no order made | [`SegwGz…DNWX`](https://explorer.solana.com/tx/SegwGzbdxbKFSno5uQuMLLS81TmZ7DgjrK9fmtYJXkfSG1mGbAnJCffhBkeEfC1JwS91wWHhEB7uZqyRKeXDNWX?cluster=devnet) |
| **Agent mandate**: an order the agent placed under its mandate, recorded by the relay as an agent row whose audit matches the chain | [`2DsLWS…TiFj`](https://explorer.solana.com/tx/2DsLWSoZBfrgVu4vJGZLx6Qc4R9G37UjG7EDATq3cFpweXJyS766ksgfVQ6MFqrxtzXxo2RdzjnQXk9zZ8U5TiFj?cluster=devnet) |
| **Notion**: a typed line was read back ("Sell 2 SOL (about $119.92), at least 59.5", 23:00–23:30 UTC) and became a pending order; a Notion Model sized a hedge (sell 40 SOL, average fill 59.75) | off chain, see [Notion](#where-notion) |

### Measured

| | Result |
|---|---|
| From the sending client seeing confirmation to the row recorded as filled (devnet, public RPC, n = 5) | 0.6–0.8 s |
| First send after the window start, 20 rows due together (local validator) | 1.08–1.35 s by wall clock; the chain clock the time check reads trails it |
| A bonded order landed after its window opened (devnet, n = 1) | about 3 s |
| One sheet refresh: 6 Sheets reads, 3 writes, 2 relay calls (n = 5) | 5.8–8.3 s |
| A pre-signed order with both time checks on Phoenix's program (local VM) | 38,738 compute units |
| Replay of Phoenix mark history over 12 markets: with up to 15 minutes between reminder and signature, how often a limit still filled | 2% from the mark: at least 99.1%; 1%: at least 95.1% |

The replay is history, not a forecast; its script is `node scripts/replay.ts` in `worker/`.

### Test results

Run on 2026-12-09; the duty and Rise suites on 2026-12-08.

| Suite | Result |
|---|---|
| `worker` (`npm test`) | 188 passed |
| `relay` (`npm test`) | 133 passed |
| `excel` (`npm test`, simulated workbook) | 28 passed |
| `mcp` (`npm test`) | 10 passed |
| `web` (`npm test`) | 3 passed |
| `relay` (`npm run test:validator`, local validator) | 16 passed |
| `relay` (`npm run test:duty`, duty program with Phoenix's programs in a local VM) | 9 passed |
| `relay` (`npm run test:rise`, Phoenix's program in a local VM) | 1 passed |
| `scripts/keyscan.mjs` | no key material in tracked files |

## Reproduce locally

**Prerequisites:** Node 24 and git; Docker for the relay in production; the Solana CLI for the validator, duty and Rise suites. Keep every secret in `.env` files outside git.

```sh
# Unit suites, no keys
(cd worker && npm install && npm test)
(cd relay && npm ci && npm test)
(cd excel && npm ci && npm test)
(cd mcp && npm ci && npm test)            # after relay's npm ci
(cd web && npm ci && npm test)

# On a local validator and in a local VM with Phoenix's programs (Solana CLI)
(cd relay && npm run test:validator && npm run test:duty && npm run test:rise)

# No key material in tracked files
npm install --no-save --prefix scripts @scure/bip39 && node scripts/keyscan.mjs

# Ready models as CSV, and the seven Named functions
(cd worker && node src/main.ts template treasury && npm run functions)

# The site
(cd web && npm ci && npm run build && npm run lint)
```

### Self-host

1. **Relay** on a server with a domain and ports 80 and 443. Put `RELAY_TOKEN`, `LINK_SECRET` (two different random values), `RELAY_HOSTNAME`, `PUBLIC_URL` and `VENUE_FILE=venue/testnet.json` in `relay/.env`, then `docker compose --profile https up -d --build`. A new `LINK_SECRET` revokes every row link already in your calendar.
2. **Worker** on Cloud Run as your service account. Share your sheet (Editor) and calendar (Make changes to events) with it, run `npm run setup` in `worker/`, deploy with `--max-instances 1`, and schedule `POST /tick` every minute. `node src/main.ts once` runs one refresh from a laptop.
3. **MCP** (optional): `npm start` in `mcp/`.
4. **Keeper** (optional, for bonded orders): `node src/keeper.ts` in `relay/`, with its own key file.

| Service | Variables |
|---|---|
| relay | `RELAY_TOKEN`, `LINK_SECRET`, `PUBLIC_URL`, `VENUE_FILE`, `PORT`, `DATA_DIR`, `SOLANA_RPC_URL`, `SOLANA_WS_URL`, `WATCH_RPC_URL`, `HELIUS_API_KEY`, `PHOENIX_API_URL`, `PHOENIX_BUILDER_CODE`, `ROW_BAND_PCT`, `ADDIN_ORIGIN`, `PREDICT_RPC`, `JUPITER_API_KEY`, `ICS_FEED_VERSION`, `QUICK_KEY_VERSION` |
| relay, AI agent | `RELAY_AGENT_TOKEN`, `AGENT_WALLET`, `AGENT_MAX_NOTIONAL_USD`, `AGENT_DRAFTS_PER_DAY`, `AGENT_MARKETS` |
| relay, bonded | `KEEPER_URL`, `KEEPER_TOKEN`, `KEEPER_ADDRESS`, `DUTY_PROGRAM`, `KEEPER_PAYOUT_LAMPORTS` |
| keeper | `KEEPER_KEY_FILE`, `KEEPER_TOKEN`, `DUTY_PROGRAM`, `KEEPER_PAYOUT_LAMPORTS`, `VENUE_FILE` |
| worker | `RELAY_URL`, `RELAY_TOKEN`, `CALTAB_SERVICE_ACCOUNT`, `CALTAB_SHEET_ID`, `CALTAB_CALENDAR_ID`, `CALTAB_OWNER_EMAIL`, `HIDE_ROW_LINKS`, `NOTION_TOKEN`, `NOTION_OWNER_ID`, `NOTION_DATA_SOURCE_ID` (with a sheet), `NOTION_PAGE_ID` (Notion only) |
| mcp | `RELAY_URL`, `RELAY_AGENT_TOKEN`, `MCP_SECRET`, `OWNER_WALLET`, `PUBLIC_URL`, `MCP_TOKEN_VERSION`, `MCP_ALLOW_LOOPBACK`, `PORT` |

### Relay API

Bearer token: `RELAY_TOKEN` (owner) or `RELAY_AGENT_TOKEN` (reads, drafts, its own watches). Schemas are in [`relay/schema/`](relay/schema/).

| Method and path | Purpose |
|---|---|
| `GET /health` | status |
| `GET /v1/state?network=&wallet=` | marks, funding, positions |
| `GET /v1/book/{market}` | order book |
| `GET /v1/pm/{id}` | prediction-market odds |
| `GET /v1/rows`, `PUT`/`DELETE /v1/rows/{id}`, `GET /v1/rows/{id}/audit` | orders |
| `GET /v1/hedges`, `PUT /v1/hedges/{surface}` | hedge results shared with your AI |
| `GET /v1/watches`, `PUT`/`DELETE /v1/watches/{id}`, `POST /v1/watches/{id}/fired`, `GET /v1/watches/fired` | watches |
| `GET`/`PUT /v1/policy` | treasury limits |
| `GET /v1/ics`, `GET /v1/quick` | your private calendar feed and button page |
| `GET /v1/receipts`, `GET /v1/export` | receipts with any bond claim; orders, fills and positions as CSV or JSON |
| `GET /v1/feed/{wallet}/…` | a leader's public fill feed, when turned on |

## Deployments

Solana devnet.

| What | Address |
|---|---|
| Test venue program (Phoenix order format) | [`7Xj3eMxrxyMxYLcaepYGyfH791h471tABe3nS65L3RPt`](https://explorer.solana.com/address/7Xj3eMxrxyMxYLcaepYGyfH791h471tABe3nS65L3RPt?cluster=devnet) |
| Mandate program | [`DHrouU1RTquP4jHNmTQXaGG38FmDBM6EAQELpJGpAg1A`](https://explorer.solana.com/address/DHrouU1RTquP4jHNmTQXaGG38FmDBM6EAQELpJGpAg1A?cluster=devnet) |
| Duty program | [`8AeCJAcj42SpumQEWNE3FskfHoKcZWmhYzsJjA5is8XH`](https://explorer.solana.com/address/8AeCJAcj42SpumQEWNE3FskfHoKcZWmhYzsJjA5is8XH?cluster=devnet) |
| Bond pool | [`6Guq58NzgnPpHfRm4cBEBYs1WBFb5DeRk67RUTCZeWTu`](https://explorer.solana.com/address/6Guq58NzgnPpHfRm4cBEBYs1WBFb5DeRk67RUTCZeWTu?cluster=devnet) |
| Keeper public key | [`HeY9dzC39d8Upv7h3sT1LVt3zJXBKdysKPr7jJsa82j9`](https://explorer.solana.com/address/HeY9dzC39d8Upv7h3sT1LVt3zJXBKdysKPr7jJsa82j9?cluster=devnet) |
| Market SOL | [`FQSpDfPNJgbZJTkizDYFXbrPzr7j1nFu17zMuTdA1vPG`](https://explorer.solana.com/address/FQSpDfPNJgbZJTkizDYFXbrPzr7j1nFu17zMuTdA1vPG?cluster=devnet) |
| Market BTC | [`7xBaUCH9Lio5Ere1YJ6TQuUuDPPeZAB3y5EjRM9Rd8RM`](https://explorer.solana.com/address/7xBaUCH9Lio5Ere1YJ6TQuUuDPPeZAB3y5EjRM9Rd8RM?cluster=devnet) |
| Market ETH | [`2VaRYnRpDJJ2MApP4bkZuMfdQDBrLjiBbFsJrxubmTvg`](https://explorer.solana.com/address/2VaRYnRpDJJ2MApP4bkZuMfdQDBrLjiBbFsJrxubmTvg?cluster=devnet) |
| Market GOLD | [`3nqDJhRcBiCXJxEGixQx6KRam1MFsXmnZJmxKKwS2HP1`](https://explorer.solana.com/address/3nqDJhRcBiCXJxEGixQx6KRam1MFsXmnZJmxKKwS2HP1?cluster=devnet) |
| Market SPY | [`2oSLRpND9gorbQuGiMm3yTnjjGqZUdUDfY72kCVRhV5n`](https://explorer.solana.com/address/2oSLRpND9gorbQuGiMm3yTnjjGqZUdUDfY72kCVRhV5n?cluster=devnet) |
| Market EURUSD | [`DQE5d7JCvqtroJJ6iVDRnKB1RPVL2aGP9fTVM36DH4xL`](https://explorer.solana.com/address/DQE5d7JCvqtroJJ6iVDRnKB1RPVL2aGP9fTVM36DH4xL?cluster=devnet) |

External programs used: Lighthouse `L2TExMFKdjpN9kozasaurPirfHy9P8sbXoAN1qA3S95`, the System program (durable nonces) and the Memo program. The venue's accounts are in [`relay/venue/testnet.json`](relay/venue/testnet.json).

Off chain: the site at https://caltab.xavio.dev. The relay runs on a small VM behind caltab.xavio.dev, with a Litestream backup whose restore drill passed on the VM (integrity ok) on 2026-12-09. The worker, MCP server and keeper run on Google Cloud Run. The test venue's prices are posted from Phoenix's marks every minute.

## Built with

Written for Caltab during the Solana Foundation "Perps and Prediction Markets" hackathon: the relay, the worker and model engine, the Excel add-in, the MCP server, the duty program and keeper, the devnet test venue and the site.

Built on Phoenix and its Rise SDK, Lighthouse, Solana durable nonces, the Memo program, Solana Pay, LiteSVM, the Google Sheets and Calendar APIs, the Notion API, Office.js, `@modelcontextprotocol/sdk`, Next.js, shadcn/ui, Google Cloud Run and Vercel.

## License

AGPL-3.0, see [LICENSE](./LICENSE). If you run a modified Caltab as a service, share your changes under the same licence.

<br>

<p align="center">
  <img src="web/public/media/readme-hero.png" alt="Caltab: Solana perps from Sheets, Excel, Calendar, Notion and your AI" width="800">
</p>

<div align="center">

<h3>Built By

[Immanuel](https://github.com/xavio2495) x [Charles](https://github.com/charlesms1246)

</h3>
</div>
