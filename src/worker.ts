import { Api, webhookCallback } from "grammy";
import { createTelegramNotifier, runAlertCheck } from "./alerts/alerts.scheduler";
import { createBot } from "./bot";
import type { Env } from "./env";
import { createServices, type Services } from "./services";
import type { D1DatabaseLike } from "./storage/database";

interface Config {
  botToken: string;
  webhookSecret: string;
  db: D1DatabaseLike;
}

// The two parts of the Worker we need from Cloudflare's scheduled() arguments.
interface ScheduledEventLike {
  cron: string;
  scheduledTime: number;
}
interface ExecutionContextLike {
  waitUntil(promise: Promise<unknown>): void;
}

function readConfig(env: Env): Config | null {
  if (!env.BOT_TOKEN || !env.WEBHOOK_SECRET || !env.DB) return null;
  return { botToken: env.BOT_TOKEN, webhookSecret: env.WEBHOOK_SECRET, db: env.DB };
}

function buildServices(env: Env, config: Config): Services {
  return createServices({
    db: config.db,
    apiKey: env.LIRASCOPE_API_KEY,
    apiSecret: env.LIRASCOPE_API_SECRET,
  });
}

function createHandler(config: Config, services: Services) {
  const bot = createBot(config.botToken, services);
  // secretToken: تلغرام بيرسله مع كل طلب، وبنرفض أي طلب ما معه (حماية من الغرباء)
  return webhookCallback(bot, "cloudflare-mod", { secretToken: config.webhookSecret });
}

// منحتفظ بالمعالج بين الطلبات طالما Cloudflare محتفظ بنفس النسخة شغّالة
let handler: ReturnType<typeof createHandler> | undefined;

async function checkAlerts(env: Env): Promise<void> {
  const config = readConfig(env);
  if (!config) {
    console.error("alerts: missing BOT_TOKEN / WEBHOOK_SECRET secret or the DB binding.");
    return;
  }

  try {
    const services = buildServices(env, config);
    const notifier = createTelegramNotifier(new Api(config.botToken));
    const summary = await runAlertCheck({ alerts: services.alerts, exchange: services.exchange, notifier });
    console.log("alerts check:", JSON.stringify(summary));
  } catch (error) {
    // Never let one bad run escape: Cloudflare would just mark the cron as failed.
    console.error("alerts check crashed:", error instanceof Error ? error.name : "UnknownError");
  }
}

export default {
  // Telegram webhook: unchanged behaviour (secret token is verified by grammY).
  async fetch(request: Request, env: Env): Promise<Response> {
    // فتح الرابط من المتصفح (GET) بيعطي رسالة بسيطة فقط
    if (request.method !== "POST") {
      return new Response("Syrian currency bot is running.");
    }

    const config = readConfig(env);
    if (!config) {
      console.error("Missing BOT_TOKEN / WEBHOOK_SECRET secret or the DB binding.");
      return new Response("Server is not configured.", { status: 500 });
    }

    handler ??= createHandler(config, buildServices(env, config));
    return handler(request);
  },

  // Cron Trigger (see [triggers] in wrangler.toml): checks the price alerts.
  // Runs independently of the webhook, so a slow check never delays Telegram messages.
  async scheduled(_event: ScheduledEventLike, env: Env, ctx: ExecutionContextLike): Promise<void> {
    ctx.waitUntil(checkAlerts(env));
  },
};