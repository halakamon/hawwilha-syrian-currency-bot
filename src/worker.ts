import { webhookCallback } from "grammy";
import { createBot } from "./bot";

// المتغيرات السرية اللي بتجي من Cloudflare (wrangler secret put ...)
export interface Env {
  BOT_TOKEN?: string;
  WEBHOOK_SECRET?: string;
}

function createHandler(botToken: string, secretToken: string) {
  const bot = createBot(botToken);
  // secretToken: تلغرام بيرسله مع كل طلب، وبنرفض أي طلب ما معه (حماية من الغرباء)
  return webhookCallback(bot, "cloudflare-mod", { secretToken });
}

// منحتفظ بالمعالج بين الطلبات طالما Cloudflare محتفظ بنفس النسخة شغّالة
let handler: ReturnType<typeof createHandler> | undefined;

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    // فتح الرابط من المتصفح (GET) بيعطي رسالة بسيطة فقط
    if (request.method !== "POST") {
      return new Response("Syrian currency bot is running.");
    }

    if (!env.BOT_TOKEN || !env.WEBHOOK_SECRET) {
      console.error("Missing BOT_TOKEN or WEBHOOK_SECRET secret.");
      return new Response("Server is not configured.", { status: 500 });
    }

    handler ??= createHandler(env.BOT_TOKEN, env.WEBHOOK_SECRET);
    return handler(request);
  },
};