import { Bot } from "grammy";
import { registerAlertsHandlers } from "./alerts/alerts.handlers";
import { registerCommands } from "./commands";
import { registerExchangeHandlers } from "./exchange/exchange.handlers";
import { registerHandlers } from "./handlers";
import { registerMenuHandlers } from "./menu";
import type { Services } from "./services";
import type { MyContext } from "./types";

// التوكن بيجي من برّا: من config.ts (تشغيل محلي) أو من Cloudflare (worker.ts)
export function createBot(token: string, services: Services): Bot<MyContext> {
  const bot = new Bot<MyContext>(token);

  // Makes the services available as ctx.services inside every handler.
  bot.use(async (ctx, next) => {
    ctx.services = services;
    await next();
  });

  // Order matters: feature handlers first, the generic converter fallbacks (handlers.ts) last.
  registerCommands(bot);
  registerMenuHandlers(bot);
  registerExchangeHandlers(bot);
  registerAlertsHandlers(bot);
  registerHandlers(bot);

  // أي خطأ داخل معالج ما بيوقف البوت، بس منسجّله
  bot.catch((err) => {
    console.error(`Error while handling update ${err.ctx.update.update_id}:`, err.error);
  });

  return bot;
}