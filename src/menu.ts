import type { Bot } from "grammy";
import { InlineKeyboard } from "grammy";
import { directionKeyboard } from "./keyboards";
import { MAX_DECIMAL_PLACES, MAX_INTEGER_DIGITS } from "./converter/parseAmount";
import type { MyContext } from "./types";
import { showScreen } from "./ui";

export const MAIN_MENU_TEXT = ["مرحباً بك في <b>حوّلها</b> 🇸🇾", "", "شو حابب تعمل؟"].join("\n");

export function mainMenuKeyboard(): InlineKeyboard {
  return new InlineKeyboard()
    .text("🔁 تحويل الليرة القديمة والجديدة", "m:conv")
    .row()
    .text("💱 أسعار الصرف", "m:rates")
    .row()
    .text("🧮 حاسبة العملات", "m:calc")
    .row()
    .text("🔔 تنبيهات الأسعار", "m:alerts")
    .row()
    .text("❓ المساعدة", "m:help");
}

export const HELP_TEXT = [
  "<b>طريقة الاستخدام</b>",
  "",
  "🔁 <b>تحويل الليرة القديمة والجديدة:</b> اختار الاتجاه وأرسل المبلغ، أو أرسل المبلغ مباشرة.",
  "💱 <b>أسعار الصرف:</b> الدولار واليورو والدرهم والريال، الرسمي وسعر السوق.",
  "🧮 <b>حاسبة العملات:</b> حوّل مبلغاً بالعملة الأجنبية إلى الليرة الجديدة والقديمة.",
  "🔔 <b>تنبيهات الأسعار:</b> حدّد سعراً لعملة، وبنبعتلك رسالة لما يوصل له أو يتجاوزه (بنفحص كل 5 دقائق).",
  "",
  "<b>أشكال المبالغ المقبولة</b>",
  "• أرقام إنجليزية أو عربية: 20000 أو ٢٠٠٠٠",
  "• فاصلة أو مسافة للآلاف: 20,000 أو 20 000",
  "• النقطة للكسور العشرية: 1500.50",
  `• عدد المنازل العشرية: حتى ${MAX_DECIMAL_PLACES}`,
  `• أكبر مبلغ: ${MAX_INTEGER_DIGITS} خانة قبل الفاصلة العشرية`,
  "",
  "<b>الأوامر</b>",
  "/start - القائمة الرئيسية",
  "/rates - أسعار الصرف",
  "/calc - حاسبة العملات",
  "/alerts - تنبيهات الأسعار",
  "/help - المساعدة",
  "/about - عن البوت",
].join("\n");

export const ABOUT_TEXT = [
  "<b>حوّلها – الليرة السورية</b>",
  "",
  "بوت بيساعدك بالتعامل مع الليرة السورية القديمة والجديدة، وبيعرض أسعار الصرف.",
  "",
  "<b>معامل التحويل</b>",
  "• 100 ليرة قديمة = 1 ليرة جديدة",
  "• 1 ليرة جديدة = 100 ليرة قديمة",
  "",
  "<b>أسعار الصرف</b>",
  "مصدر الأسعار: LiraScope (سعر مصرف سورية المركزي الرسمي وسعر السوق الموازية). الأسعار استرشادية وقد تختلف حسب السوق.",
  "",
  "<b>ملاحظة</b>",
  "تحويل القديمة والجديدة أداة حساب فقط، ولا بيحكي عن القيمة الشرائية ولا عن صلاحية الأوراق النقدية القديمة للتداول. للأمور الرسمية راجع مصرف سورية المركزي.",
  "البوت ما بيحفظ رسائلك.",
].join("\n");

const backToMenu = (): InlineKeyboard => new InlineKeyboard().text("🏠 القائمة", "m:home");

export function registerMenuHandlers(bot: Bot<MyContext>): void {
  bot.callbackQuery("m:home", async (ctx) => {
    await ctx.answerCallbackQuery();
    await showScreen(ctx, MAIN_MENU_TEXT, mainMenuKeyboard());
  });

  bot.callbackQuery("m:conv", async (ctx) => {
    await ctx.answerCallbackQuery();
    await showScreen(ctx, "اختار اتجاه التحويل:", directionKeyboard(true));
  });

  bot.callbackQuery("m:help", async (ctx) => {
    await ctx.answerCallbackQuery();
    await showScreen(ctx, HELP_TEXT, backToMenu());
  });
}