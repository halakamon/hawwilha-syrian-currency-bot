import { webhookCallback } from "grammy";
import { createBot } from "./bot";
import type { Env } from "./env";
import { createServices } from "./services";
import type { D1DatabaseLike } from "./storage/database";

interface Config {
  botToken: string;
  webhookSecret: string;
  db: D1DatabaseLike;
}

function createHandler(env: Env, config: Config) {
  const services = createServices({
    db: config.db,
    apiKey: env.LIRASCOPE_API_KEY,
    apiSecret: env.LIRASCOPE_API_SECRET,
  });
  const bot = createBot(config.botToken, services);
  // secretToken: تلغرام بيرسله مع كل طلب، وبنرفض أي طلب ما معه (حماية من الغرباء)
  return webhookCallback(bot, "cloudflare-mod", { secretToken: config.webhookSecret });
}

// منحتفظ بالمعالج بين الطلبات طالما Cloudflare محتفظ بنفس النسخة شغّالة
let handler: ReturnType<typeof createHandler> | undefined;

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    // فتح الرابط من المتصفح (GET) بيعطي رسالة بسيطة فقط
    if (request.method !== "POST") {
      return new Response("Syrian currency bot is running.");
    }

    if (!env.BOT_TOKEN || !env.WEBHOOK_SECRET || !env.DB) {
      console.error("Missing BOT_TOKEN / WEBHOOK_SECRET secret or the DB binding.");
      return new Response("Server is not configured.", { status: 500 });
    }

    handler ??= createHandler(env, {
      botToken: env.BOT_TOKEN,
      webhookSecret: env.WEBHOOK_SECRET,
      db: env.DB,
    });
    return handler(request);
  },
};