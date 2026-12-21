# Hawwilha – Syrian Pound Converter, Exchange Rates & Price Alerts (Telegram Bot)

A Telegram bot for people dealing with the Syrian pound after the redenomination. It converts between the old and new denominations, shows official and market exchange rates, calculates foreign-currency amounts in Syrian pounds, and sends price alerts. The interface is in Arabic.

Built with TypeScript and [grammY](https://grammy.dev), and deployed on **Cloudflare Workers** with **Cloudflare D1** and **Cron Triggers**, using only free-tier services.

## Features

### Old ↔ new Syrian pound conversion
- Converts in both directions: **100 old pounds = 1 new pound**.
- Accepts English, Arabic-Indic and Persian digits, with thousands separators (`20,000`, `20 000`, `٢٠٬٠٠٠`).
- Exact decimal arithmetic (no floating-point errors), up to 15 integer digits and 2 decimal places.
- Shows the result in digits and **in Arabic words** (e.g. `مليون وستمئة ألف`).
- "Reverse conversion" button, clear validation errors, and protection against ambiguous input such as `20.000`.

### Exchange rates (USD, EUR, AED, SAR)
- **Official** (Central Bank of Syria) and **market** rates shown separately, with buy, sell and mid prices.
- Every price is also shown in old pounds, plus the last update time in Damascus time.
- Missing data is reported as unavailable. The bot never invents or guesses a rate.
- Data comes from the [LiraScope API](https://lirascope.syria-cloud.sy/en/api-docs).

### Currency calculator
- Converts an amount in USD, EUR, AED or SAR to new and old Syrian pounds.
- The user chooses the source (official or market) and the price type (buy or sell, as published by the source).
- Exact `BigInt`-based multiplication, rounded only at the end.

### Price alerts
- Alert when a rate becomes **greater than or equal to** or **less than or equal to** a target.
- Choose the currency, source (official or market), price type (buy, sell or mid), condition and target value.
- Create, list, view, pause, resume (re-arm) and delete alerts.
- Checked every 5 minutes by a Cloudflare Cron Trigger. The Telegram notification is sent once per trigger, with no repeats.
- Guards against typos, for example a target typed in old pounds when new pounds are expected.

## Architecture

```mermaid
flowchart LR
    U[Telegram user] -->|message / button| T[Telegram Bot API]
    T -->|webhook + secret token| W[Cloudflare Worker<br/>fetch handler]
    W --> B[grammY bot]
    B --> D[(Cloudflare D1<br/>rates cache + alerts)]
    B -->|rates, cached 5 min| L[LiraScope API]
    C[Cron Trigger<br/>every 5 min] --> S[scheduled handler]
    S --> D
    S -->|one rates request per run| L
    S -->|alert notification| T
```

- **Webhook** for incoming Telegram updates. The bot is stateless between messages: conversation context travels in button data and in force-reply prompts.
- **Cron Trigger** runs the alert check independently of the webhook, so it never delays user messages.
- **D1** stores the rates cache and the alerts.

### Design decisions
- **D1 as the rates cache instead of the Workers Cache API.** The Cache API is not available on `*.workers.dev` domains and is per data center. D1 is shared and consistent, and also provides a "last known rates" fallback.
- **Honest data handling.** Rates are cached for 5 minutes. If the API fails, the last data (up to 6 hours old) is shown with a clear warning. Older data is never shown, and alerts never fire from stale data.
- **API back-off.** After a failure, or when the API sends `Retry-After`, the bot waits before calling the API again.
- **Alerts fire once.** Each alert is atomically claimed before sending. Temporary Telegram failures give it back for the next run, and permanent ones (for example a blocked bot) do not retry forever.
- **Ownership enforced in SQL.** Every per-user query filters by Telegram user ID, and database `CHECK` constraints reject invalid values.
- **Free-tier limits respected.** At most 20 notifications per run and 15 alerts per user.

## Tech stack

- TypeScript, Node.js 22+
- grammY (Telegram Bot framework)
- Cloudflare Workers, D1 and Cron Triggers, managed with Wrangler
- Vitest for tests
- No runtime dependencies besides `grammy` and `dotenv`

## Project structure

```text
syrian-currency-bot/
├── migrations/
│   ├── 0001_init.sql            # cache table
│   └── 0002_alerts.sql          # alerts table and indexes
├── scripts/
│   └── webhook.mjs              # set / inspect / delete the Telegram webhook
├── src/
│   ├── alerts/                  # types, repository (D1), service, scheduler, formatter, keyboards, handlers
│   ├── converter/               # old/new conversion, amount parsing, formatting, amount-to-words
│   ├── exchange/                # LiraScope client, D1 cache, service, calculator, formatter, keyboards, handlers
│   ├── storage/                 # D1 types and a local SQLite adapter (dev and tests only)
│   ├── utils/                   # exact decimal maths, dates, validation
│   ├── bot.ts                   # builds the bot and registers handlers
│   ├── commands.ts              # /start /rates /calc /alerts /help /about
│   ├── menu.ts                  # main menu and help texts
│   ├── handlers.ts              # old/new converter handlers
│   ├── keyboards.ts             # converter keyboards
│   ├── services.ts              # wires the services together
│   ├── worker.ts                # Cloudflare entry point: fetch() webhook and scheduled() cron
│   └── index.ts                 # local development entry point (long polling)
├── tests/                       # Vitest tests
├── .env.example
├── tsconfig.json
├── tsconfig.build.json
├── vitest.config.ts
└── wrangler.toml
```

## Bot commands

| Command | Description |
|---|---|
| `/start` | Main menu |
| `/rates` | Exchange rates |
| `/calc` | Currency calculator |
| `/alerts` | Price alerts |
| `/help` | Usage help |
| `/about` | About the bot and the conversion rule |

## Getting started

### Prerequisites
- Node.js 22.13 or newer
- A Telegram bot token from [@BotFather](https://t.me/BotFather)
- A free Cloudflare account (for deployment)

### Install

```bash
npm install
```

### Environment variables

Copy `.env.example` to `.env` (never commit it):

```env
BOT_TOKEN=your_telegram_bot_token
WEBHOOK_SECRET=a_random_string_16_to_256_chars_[A-Za-z0-9_-]
WORKER_URL=https://your-worker.your-subdomain.workers.dev
```

Optional (a dedicated LiraScope rate limit, recommended for production):

```env
LIRASCOPE_API_KEY=...
LIRASCOPE_API_SECRET=...
```

### Local development

```bash
npm run dev
```

This runs the bot with long polling and a local SQLite file (`.dev.sqlite`) in place of D1. A timer simulates the cron check.

> **Note:** starting long polling deletes the Telegram webhook. If the bot is also deployed, run `npm run webhook:set` again afterwards, or use a separate test bot for development.

### Checks

```bash
npm run typecheck
npm test
npm run build
```

## Deployment (Cloudflare Workers)

```bash
# 1. Log in
npx wrangler login

# 2. Create the D1 database and copy the printed database_id into wrangler.toml
npx wrangler d1 create hawwilha-db

# 3. Apply the migrations to the remote database
npm run db:migrate:remote

# 4. Set the secrets (you are prompted for each value)
npx wrangler secret put BOT_TOKEN
npx wrangler secret put WEBHOOK_SECRET
# optional:
npx wrangler secret put LIRASCOPE_API_KEY
npx wrangler secret put LIRASCOPE_API_SECRET

# 5. Deploy (also registers the cron trigger from wrangler.toml)
npm run deploy

# 6. Point Telegram at the Worker and register the bot commands
npm run webhook:set
npm run webhook:info
```

`wrangler.toml` declares the D1 binding (`DB`) and the cron schedule:

```toml
[triggers]
crons = ["*/5 * * * *"]
```

### Scripts

| Script | Purpose |
|---|---|
| `npm run dev` | Local bot (long polling + local SQLite) |
| `npm run build` | Compile TypeScript to `dist/` |
| `npm run typecheck` | Type-check `src` and `tests` |
| `npm test` | Run the Vitest suite |
| `npm run deploy` | Deploy to Cloudflare Workers |
| `npm run db:migrate:local` / `db:migrate:remote` | Apply D1 migrations |
| `npm run webhook:set` / `webhook:info` / `webhook:delete` | Manage the Telegram webhook |

## Testing

The test suite (Vitest, 160 tests) covers:
- old/new conversion, amount parsing and amount-to-words
- exact decimal arithmetic
- the LiraScope client (response validation, HTTP 429/503, timeouts, invalid JSON)
- the rates service (fresh, stale and unavailable data, back-off, corrupted cache)
- the currency calculator (buy vs sell, rounding, unsupported currencies)
- alert storage against real SQL (ownership isolation, constraints, atomic claim and revert)
- the alert scheduler (condition matching, no duplicate notifications, per-run limits, API and database failures)
- end-to-end bot flows driven by simulated Telegram updates
- the Worker `fetch()` and `scheduled()` handlers

Tests run against an in-memory SQLite database that uses the real migrations, with mocked Telegram and LiraScope APIs.

## Security and privacy

- Bot token and webhook secret are stored as Cloudflare secrets, never in the code or in Git.
- Webhook requests are verified with Telegram's secret token header.
- All user input is validated: amounts, currencies, sources and callback data.
- Users can only access their own alerts, and this is enforced in the SQL queries.
- Logs contain error types and summaries only, never tokens or message text.
- Stored data: the rates cache, and for each alert the Telegram user ID, chat ID and alert settings. Message contents are not stored.

## Data source and limitations

- Rates come from [LiraScope](https://lirascope.syria-cloud.sy). Prices are in **new Syrian pounds per one unit** of the foreign currency; old pounds are derived as `new × 100`.
- The Central Bank publishes the **US dollar only**, so official rates for EUR, AED and SAR are shown as unavailable.
- LiraScope's documentation does not state from whose perspective *buy* and *sell* are quoted, so the bot labels them exactly as published and does not reinterpret them.
- The free LiraScope tier is rate-limited per IP address. An optional API key gives the bot its own limit.
- Alerts are checked every 5 minutes, so notifications are not instantaneous.

## Disclaimer

This project is informational only. The currency conversion between old and new pounds is a mathematical operation and says nothing about purchasing power or the legal status of banknotes. Exchange rates are indicative, may differ from actual market prices, and are not financial advice. This project is not affiliated with LiraScope, the Central Bank of Syria or Telegram.

## Live demo

- Worker status: https://syrian-currency-bot.hawwilha.workers.dev
- Telegram bot: *add the bot's @username here*

---

**Hawwilha**: making Syrian currency conversion simpler.