import type { Bot } from "grammy";
import type { MyContext } from "./types";
import { formatAlertList } from "./alerts/alerts.formatter";
import { alertsHomeKeyboard } from "./alerts/alerts.keyboards";
import { calcCurrencyKeyboard, ratesMenuKeyboard } from "./exchange/exchange.keyboards";
import { ABOUT_TEXT, HELP_TEXT, MAIN_MENU_TEXT, mainMenuKeyboard } from "./menu";

export function registerCommands(bot: Bot<MyContext>): void {
  bot.command("start", async (ctx) => {
    await ctx.reply(MAIN_MENU_TEXT, { parse_mode: "HTML", reply_markup: mainMenuKeyboard() });
  });

  bot.command("rates", async (ctx) => {
    await ctx.reply("اختار العملة:", { reply_markup: ratesMenuKeyboard() });
  });

  bot.command("calc", async (ctx) => {
    await ctx.reply("🧮 <b>حاسبة العملات</b>\n\nاختار العملة:", {
      parse_mode: "HTML",
      reply_markup: calcCurrencyKeyboard(),
    });
  });

  bot.command("alerts", async (ctx) => {
    if (!ctx.from) return;
    try {
      const alerts = await ctx.services.alerts.list(ctx.from.id);
      await ctx.reply(formatAlertList(alerts), {
        parse_mode: "HTML",
        reply_markup: alertsHomeKeyboard(alerts),
      });
    } catch (error) {
      console.error("/alerts failed:", error instanceof Error ? error.name : "UnknownError");
      await ctx.reply("⚠️ صار خطأ مؤقت. جرّب مرة ثانية بعد قليل.");
    }
  });

  bot.command("help", async (ctx) => {
    await ctx.reply(HELP_TEXT, { parse_mode: "HTML" });
  });

  bot.command("about", async (ctx) => {
    await ctx.reply(ABOUT_TEXT, { parse_mode: "HTML" });
  });
}