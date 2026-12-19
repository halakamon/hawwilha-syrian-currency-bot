# Hawwilha – Syrian Currency Converter Bot

A lightweight Telegram bot that helps users convert between the old and new Syrian pound denominations.

## Overview

Following the redenomination of the Syrian pound, people may find it confusing to compare prices and amounts expressed in the old and new denominations.

**Hawwilha** provides a simple and accessible way to convert amounts in both directions directly through Telegram.

## Features

- Convert from old Syrian pounds to new Syrian pounds.
- Convert from new Syrian pounds to old Syrian pounds.
- Interactive Telegram buttons for selecting conversion direction.
- Reverse the conversion direction.
- Input validation and error handling.
- Support for Telegram Webhooks.
- Serverless deployment using Cloudflare Workers.

## Conversion Rule

The conversion ratio used by the bot is:

- 100 old Syrian pounds = 1 new Syrian pound.
- 1 new Syrian pound = 100 old Syrian pounds.

Examples:

| Old denomination | New denomination |
|---:|---:|
| 20,000 | 200 |
| 50,000 | 500 |
| 100,000 | 1,000 |

## Tech Stack

- TypeScript
- Node.js
- grammY – Telegram Bot Framework
- Telegram Bot API
- Cloudflare Workers
- Wrangler

## Architecture

Telegram User → Telegram Bot API → Cloudflare Worker Webhook → Conversion Logic → Telegram Response

The bot uses webhooks instead of continuous long polling, allowing it to run in a serverless environment.

## Project Structure

```text
syrian-currency-bot/
├── scripts/
│   └── webhook.mjs
├── src/
│   ├── bot/
│   └── worker.ts
├── .env.example
├── .gitignore
├── package.json
├── package-lock.json
├── tsconfig.json
└── wrangler.toml
```

*Note: The structure above is a simplified overview.*

## Local Development

### 1. Install dependencies

```bash
npm install
```

### 2. Configure environment variables

Copy `.env.example` to `.env` and provide your own values:

```env
BOT_TOKEN=your_telegram_bot_token
WEBHOOK_SECRET=your_random_secret
WORKER_URL=your_worker_url
```

### 3. Run type checking

```bash
npm run typecheck
```

### 4. Run locally

```bash
npm run dev
```

## Deployment

The project is deployed on Cloudflare Workers.

```bash
npx wrangler login
npm run deploy
```

Configure secrets securely:

```bash
npx wrangler secret put BOT_TOKEN
npx wrangler secret put WEBHOOK_SECRET
```

Configure the Telegram webhook:

```bash
npm run webhook:set
```

Check webhook status:

```bash
npm run webhook:info
```

## Security

- Bot credentials are stored as environment secrets.
- The `.env` file is excluded from Git.
- Webhook requests are protected using a secret token.
- Never commit bot tokens or private credentials.

## Live Deployment

Cloudflare Worker:

https://syrian-currency-bot.hawwilha.workers.dev

Telegram Bot: Search for the official bot username on Telegram.

---

**Hawwilha** – Making Syrian currency conversion simpler.
