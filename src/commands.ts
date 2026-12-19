import type { Bot } from "grammy";
import type { MyContext } from "./types";
import { directionKeyboard } from "./keyboards";
import { MAX_DECIMAL_PLACES, MAX_INTEGER_DIGITS } from "./converter/parseAmount";

const WELCOME_TEXT = [
  "أهلاً فيك بـ <b>حوّلها – الليرة السورية</b> 👋",
  "",
  "بحوّلك المبالغ بين الليرة السورية القديمة والجديدة.",
  "",
  "اختار اتجاه التحويل:",
].join("\n");

const HELP_TEXT = [
  "<b>طريقة الاستخدام</b>",
  "",
  "1. اضغط /start واختار اتجاه التحويل.",
  "2. أرسل المبلغ، مثلاً: 20000",
  "3. بترجعلك النتيجة. بتقدر تبعت مبلغ تاني مباشرة، أو تضغط «اعكس التحويل».",
  "",
  "<b>أشكال المبالغ المقبولة</b>",
  "• أرقام إنجليزية: 20000",
  "• أرقام عربية: ٢٠٠٠٠",
  "• فاصلة أو مسافة للآلاف: 20,000 أو 20 000",
  "• النقطة للكسور العشرية: 1500.50",
  `• عدد المنازل العشرية: حتى ${MAX_DECIMAL_PLACES}`,
  `• أكبر مبلغ: ${MAX_INTEGER_DIGITS} خانة قبل الفاصلة العشرية`,
  "",
  "<b>الأوامر</b>",
  "/start - البداية واختيار الاتجاه",
  "/help - طريقة الاستخدام",
  "/about - عن البوت ومعامل التحويل",
].join("\n");

const ABOUT_TEXT = [
  "<b>حوّلها – الليرة السورية</b>",
  "",
  "بعد حذف صفرين من العملة السورية صار في لخبطة بالتعامل مع المبالغ القديمة والجديدة. هالبوت بيساعدك تحوّل بينهن بسرعة.",
  "",
  "<b>معامل التحويل</b>",
  "• 100 ليرة قديمة = 1 ليرة جديدة",
  "• 1 ليرة جديدة = 100 ليرة قديمة",
  "",
  "مثال: 20,000 قديمة = 200 جديدة.",
  "",
  "<b>ملاحظة</b>",
  "البوت أداة حساب فقط: بيحرّك الفاصلة العشرية مكانين، ولا بيحكي عن القيمة الشرائية ولا عن صلاحية الأوراق النقدية القديمة للتداول. للأمور الرسمية راجع مصرف سورية المركزي.",
  "البوت ما بيحفظ رسائلك.",
].join("\n");

export function registerCommands(bot: Bot<MyContext>): void {
  bot.command("start", async (ctx) => {
    // ctx.session.direction = null;
    await ctx.reply(WELCOME_TEXT, {
      parse_mode: "HTML",
      reply_markup: directionKeyboard(),
    });
  });

  bot.command("help", async (ctx) => {
    await ctx.reply(HELP_TEXT, { parse_mode: "HTML" });
  });

  bot.command("about", async (ctx) => {
    await ctx.reply(ABOUT_TEXT, { parse_mode: "HTML" });
  });
}