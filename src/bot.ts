import { Bot } from "grammy";
import { registerCommands } from "./commands";
import { registerHandlers } from "./handlers";
import type { MyContext } from "./types";

// التوكن بيجي من برّا: من config.ts (تشغيل محلي) أو من Cloudflare (worker.ts)
export function createBot(token: string): Bot<MyContext> {
  const bot = new Bot<MyContext>(token);

  registerCommands(bot);
  registerHandlers(bot);

  // أي خطأ داخل معالج ما بيوقف البوت، بس منسجّله
  bot.catch((err) => {
    console.error(`Error while handling update ${err.ctx.update.update_id}:`, err.error);
  });

  return bot;
}