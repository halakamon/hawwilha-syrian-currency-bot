import type { Bot } from "grammy";
import type { MyContext } from "../types";
import { parseAmount } from "../converter/parseAmount";
import { showScreen } from "../ui";
import { calculateToSyp } from "./exchange.calculator";
import {
  CURRENCY_INFO,
  RATES_UNAVAILABLE_TEXT,
  SIDE_LABEL,
  SOURCE_SHORT_LABEL,
  formatAllRates,
  formatCalculation,
  formatCurrencyRates,
} from "./exchange.formatter";
import {
  calcCurrencyKeyboard,
  calcPrompt,
  calcResultKeyboard,
  calcSideKeyboard,
  calcSourceKeyboard,
  parseCalcCallback,
  parseCalcPrompt,
  parseRatesCallback,
  ratesMenuKeyboard,
  ratesViewKeyboard,
  type CalcContext,
} from "./exchange.keyboards";
import { RatesUnavailableError, type SnapshotResult } from "./exchange.types";
import { InlineKeyboard } from "grammy";

const STALE_BUTTON_TEXT = "هالزر ما عاد شغّال. اكتب /start من جديد.";

const retryKeyboard = (data: string): InlineKeyboard =>
  new InlineKeyboard().text("🔄 جرّب مرة ثانية", data).text("🏠 القائمة", "m:home");

// Returns null (after telling the user) when the rates cannot be obtained.
async function loadRates(ctx: MyContext, retryData: string): Promise<SnapshotResult | null> {
  try {
    return await ctx.services.exchange.getRates();
  } catch (error) {
    if (!(error instanceof RatesUnavailableError)) throw error;
    await showScreen(ctx, RATES_UNAVAILABLE_TEXT, retryKeyboard(retryData));
    return null;
  }
}

function describeCalcSettings(context: CalcContext): string {
  const info = CURRENCY_INFO[context.currency];
  return `${info.emoji} ${info.name} ${context.currency} • ${SOURCE_SHORT_LABEL[context.source]} • ${SIDE_LABEL[context.side]}`;
}

export function registerExchangeHandlers(bot: Bot<MyContext>): void {
  // ----- rates -----
  bot.callbackQuery("m:rates", async (ctx) => {
    await ctx.answerCallbackQuery();
    await showScreen(ctx, "💱 <b>أسعار الصرف</b>\n\nاختار العملة:", ratesMenuKeyboard());
  });

  bot.callbackQuery(/^r:/, async (ctx) => {
    const target = parseRatesCallback(ctx.callbackQuery.data);
    if (!target) {
      await ctx.answerCallbackQuery({ text: STALE_BUTTON_TEXT });
      return;
    }

    await ctx.answerCallbackQuery();
    const result = await loadRates(ctx, ctx.callbackQuery.data);
    if (!result) return;

    const nowMs = Date.now();
    const text =
      target === "ALL"
        ? formatAllRates(result.snapshot, result.freshness, nowMs)
        : formatCurrencyRates(target, result.snapshot, result.freshness, nowMs);
    await showScreen(ctx, text, ratesViewKeyboard(target));
  });

  // ----- calculator: currency -> source -> price type -> amount -----
  bot.callbackQuery("m:calc", async (ctx) => {
    await ctx.answerCallbackQuery();
    await showScreen(ctx, "🧮 <b>حاسبة العملات</b>\n\nاختار العملة:", calcCurrencyKeyboard());
  });

  bot.callbackQuery(/^c:/, async (ctx) => {
    const step = parseCalcCallback(ctx.callbackQuery.data);
    if (!step) {
      await ctx.answerCallbackQuery({ text: STALE_BUTTON_TEXT });
      return;
    }
    await ctx.answerCallbackQuery();

    if (step.step === "cur") {
      const info = CURRENCY_INFO[step.currency];
      await showScreen(
        ctx,
        `🧮 <b>حاسبة العملات</b>\n${info.emoji} ${info.name} ${step.currency}\n\nاختار مصدر السعر:`,
        calcSourceKeyboard(step.currency),
      );
      return;
    }

    if (step.step === "src") {
      const info = CURRENCY_INFO[step.currency];
      await showScreen(
        ctx,
        [
          `🧮 <b>حاسبة العملات</b>`,
          `${info.emoji} ${info.name} ${step.currency} • ${SOURCE_SHORT_LABEL[step.source]}`,
          "",
          "اختار نوع السعر:",
          "<i>شراء ومبيع كما ينشرهما المصدر (LiraScope). التوثيق ما بيحدد من وجهة نظر مين، وبيعتمد المبيع كسعر مرجعي وحيد بحاسبته.</i>",
        ].join("\n"),
        calcSideKeyboard(step.currency, step.source),
      );
      return;
    }

    // step.step === "go": ask for the amount with a force-reply prompt that carries the settings
    await ctx.reply(calcPrompt(step.context), {
      reply_markup: { force_reply: true, input_field_placeholder: "مثال: 100" },
    });
  });

  // The user's amount, sent as a reply to the calculator prompt.
  bot.on("message:text", async (ctx, next) => {
    const replied = ctx.message.reply_to_message;
    const context =
      replied?.from?.id === ctx.me.id && replied.text !== undefined
        ? parseCalcPrompt(replied.text)
        : null;
    if (!context) return next(); // not a calculator reply: let the other handlers decide

    const amount = parseAmount(ctx.message.text);
    if (!amount.ok) {
      await ctx.reply(
        "ما فهمت المبلغ. أرسل رقماً فقط (مثل 100 أو 250.50) كرد على رسالة الحاسبة.",
      );
      return;
    }

    const rates = await ctx.services.exchange.getRates().catch((error: unknown) => {
      if (error instanceof RatesUnavailableError) return null;
      throw error;
    });
    if (!rates) {
      await ctx.reply(RATES_UNAVAILABLE_TEXT, { reply_markup: calcResultKeyboard(context) });
      return;
    }

    const outcome = calculateToSyp({ amount: amount.value, ...context, snapshot: rates.snapshot });
    if (!outcome.ok) {
      const officialHint =
        context.source === "CBS" && context.currency !== "USD"
          ? "حسب توثيق المصدر، المصرف المركزي ينشر سعر الدولار فقط. جرّب سعر السوق."
          : "جرّب مصدراً أو نوع سعر آخر.";
      await ctx.reply(`⚠️ ${describeCalcSettings(context)}\nهذا السعر غير متوفر حالياً.\n${officialHint}`, {
        reply_markup: calcResultKeyboard(context),
      });
      return;
    }

    await ctx.reply(formatCalculation(outcome.value, rates.snapshot, rates.freshness, Date.now()), {
      parse_mode: "HTML",
      reply_markup: calcResultKeyboard(context),
    });
  });
}