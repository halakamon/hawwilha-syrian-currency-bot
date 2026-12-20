import { InlineKeyboard, type Bot } from "grammy";
import { formatAmount } from "../converter/formatAmount";
import { parseAmount } from "../converter/parseAmount";
import { CURRENCY_INFO, RATES_UNAVAILABLE_TEXT, SOURCE_SHORT_LABEL } from "../exchange/exchange.formatter";
import { RatesUnavailableError } from "../exchange/exchange.types";
import type { MyContext } from "../types";
import { showScreen } from "../ui";
import {
  CONDITION_LABEL,
  RATE_TYPE_LABEL,
  formatAlertDetails,
  formatAlertList,
  formatValue,
  formatValueWithOld,
} from "./alerts.formatter";
import {
  alertAfterCreateKeyboard,
  alertConditionKeyboard,
  alertConfirmKeyboard,
  alertCurrencyKeyboard,
  alertDeleteKeyboard,
  alertDetailsKeyboard,
  alertPrompt,
  alertSourceKeyboard,
  alertSuggestionKeyboard,
  alertTypeKeyboard,
  alertsHomeKeyboard,
  parseAlertCallback,
  parseAlertPrompt,
  type AlertDraft,
} from "./alerts.keyboards";
import { checkTargetAgainstCurrent, currentValue } from "./alerts.service";
import { MAX_ALERTS_PER_USER, MAX_TARGET_VALUE, isConditionMet } from "./alerts.types";

const STALE_BUTTON_TEXT = "هالزر ما عاد شغّال. اكتب /start من جديد.";
const TEMP_ERROR_TEXT = "⚠️ صار خطأ مؤقت. جرّب مرة ثانية بعد قليل.";
const NOT_FOUND_TEXT = "ما لقيت هالتنبيه. ممكن انحذف.";

type CurrentPrice =
  | { kind: "value"; value: number }
  | { kind: "missing" } // the source does not publish this price
  | { kind: "unavailable" }; // we could not load rates right now

async function loadCurrentPrice(ctx: MyContext, draft: AlertDraft): Promise<CurrentPrice> {
  try {
    const { snapshot } = await ctx.services.exchange.getRates();
    const value = currentValue(snapshot, draft.source, draft.currency, draft.rateType);
    return value === null ? { kind: "missing" } : { kind: "value", value };
  } catch (error) {
    if (error instanceof RatesUnavailableError) return { kind: "unavailable" };
    throw error;
  }
}

function describeDraft(draft: AlertDraft): string {
  const info = CURRENCY_INFO[draft.currency];
  return [
    `${info.emoji} ${info.name} ${draft.currency}`,
    `المصدر: ${SOURCE_SHORT_LABEL[draft.source]}`,
    `نوع السعر: ${RATE_TYPE_LABEL[draft.rateType]}`,
  ].join("\n");
}

const backKeyboard = (): InlineKeyboard => new InlineKeyboard().text("↩️ تنبيهاتي", "a:l");

async function showAlertsHome(ctx: MyContext, userId: number, notice?: string): Promise<void> {
  const alerts = await ctx.services.alerts.list(userId);
  const text = formatAlertList(alerts);
  await showScreen(ctx, notice ? `${notice}\n\n${text}` : text, alertsHomeKeyboard(alerts));
}

export function registerAlertsHandlers(bot: Bot<MyContext>): void {
  bot.callbackQuery("m:alerts", async (ctx) => {
    await ctx.answerCallbackQuery();
    if (!ctx.from) return;
    await guarded(ctx, () => showAlertsHome(ctx, ctx.from.id));
  });

  bot.callbackQuery(/^a:/, async (ctx) => {
    const action = parseAlertCallback(ctx.callbackQuery.data);
    const userId = ctx.from.id;
    const chatId = ctx.chat?.id;
    if (!action || chatId === undefined) {
      await ctx.answerCallbackQuery({ text: STALE_BUTTON_TEXT });
      return;
    }
    await ctx.answerCallbackQuery();

    await guarded(ctx, async () => {
      const { alerts } = ctx.services;

      switch (action.kind) {
        case "list":
          return showAlertsHome(ctx, userId);

        case "new":
          return showScreen(ctx, "🔔 <b>تنبيه جديد</b>\n\nاختار العملة:", alertCurrencyKeyboard());

        case "currency": {
          const info = CURRENCY_INFO[action.currency];
          return showScreen(
            ctx,
            `🔔 <b>تنبيه جديد</b>\n${info.emoji} ${info.name} ${action.currency}\n\nاختار مصدر السعر:`,
            alertSourceKeyboard(action.currency),
          );
        }

        case "source": {
          const info = CURRENCY_INFO[action.currency];
          return showScreen(
            ctx,
            `🔔 <b>تنبيه جديد</b>\n${info.emoji} ${info.name} ${action.currency} • ${SOURCE_SHORT_LABEL[action.source]}\n\nاختار نوع السعر:`,
            alertTypeKeyboard(action.currency, action.source),
          );
        }

        case "type": {
          const info = CURRENCY_INFO[action.currency];
          return showScreen(
            ctx,
            `🔔 <b>تنبيه جديد</b>\n${info.emoji} ${info.name} ${action.currency} • ${SOURCE_SHORT_LABEL[action.source]} • ${RATE_TYPE_LABEL[action.rateType]}\n\nمتى بدك التنبيه؟`,
            alertConditionKeyboard(action.currency, action.source, action.rateType),
          );
        }

        case "condition": {
          // Show today's price so the user can pick a sensible target, then ask for the value.
          const current = await loadCurrentPrice(ctx, action.draft);
          if (current.kind === "missing") {
            return showScreen(
              ctx,
              [
                "⚠️ هالسعر غير متوفر حالياً عند المصدر.",
                action.draft.source === "CBS" && action.draft.currency !== "USD"
                  ? "حسب توثيق المصدر، المصرف المركزي ينشر سعر الدولار فقط. جرّب سعر السوق."
                  : "جرّب مصدراً أو نوع سعر آخر.",
              ].join("\n"),
              new InlineKeyboard().text("➕ تنبيه جديد", "a:new").text("↩️ تنبيهاتي", "a:l"),
            );
          }
          const priceLine =
            current.kind === "value" ? `السعر الحالي: ${formatValueWithOld(current.value)}` : undefined;
          await ctx.reply(alertPrompt(action.draft, priceLine), {
            reply_markup: { force_reply: true, input_field_placeholder: "مثال: 150" },
          });
          return;
        }

        case "confirm": {
          const parsed = parseAmount(action.valueText);
          const target = parsed.ok ? Number(`${parsed.value.integer}.${parsed.value.fraction || "0"}`) : Number.NaN;
          const result = await alerts.create({
            telegramUserId: userId,
            chatId,
            currency: action.draft.currency,
            source: action.draft.source,
            rateType: action.draft.rateType,
            condition: action.draft.condition,
            targetValue: target,
          });

          if (!result.ok) {
            const text =
              result.error === "limit_reached"
                ? `وصلت للحد الأقصى (${MAX_ALERTS_PER_USER} تنبيه). احذف تنبيهاً قديماً وجرّب من جديد.`
                : STALE_BUTTON_TEXT;
            return showScreen(ctx, text, backKeyboard());
          }

          const heading = result.created
            ? `✅ <b>تم إنشاء التنبيه #${result.alert.id}</b>`
            : `ℹ️ عندك تنبيه مطابق أصلاً (#${result.alert.id}).`;
          return showScreen(
            ctx,
            `${heading}\n\n${formatAlertDetails(result.alert)}\n\nبيوصلك إشعار هون لما يتحقق الشرط (الفحص كل 5 دقائق تقريباً).`,
            alertAfterCreateKeyboard(),
          );
        }

        case "view": {
          const alert = await alerts.get(userId, action.id);
          if (!alert) return showScreen(ctx, NOT_FOUND_TEXT, backKeyboard());
          return showScreen(ctx, formatAlertDetails(alert), alertDetailsKeyboard(alert));
        }

        case "pause":
        case "resume": {
          const changed =
            action.kind === "pause"
              ? await alerts.pause(userId, action.id)
              : await alerts.resume(userId, action.id);
          // If nothing changed (wrong state or not ours) just show what the alert looks like now.
          const alert = changed ?? (await alerts.get(userId, action.id));
          if (!alert) return showScreen(ctx, NOT_FOUND_TEXT, backKeyboard());
          return showScreen(ctx, formatAlertDetails(alert), alertDetailsKeyboard(alert));
        }

        case "askDelete": {
          const alert = await alerts.get(userId, action.id);
          if (!alert) return showScreen(ctx, NOT_FOUND_TEXT, backKeyboard());
          return showScreen(
            ctx,
            `🗑 هل بدك تحذف التنبيه #${alert.id}؟\n\n${formatAlertDetails(alert)}`,
            alertDeleteKeyboard(alert.id),
          );
        }

        case "delete": {
          const removed = await alerts.remove(userId, action.id);
          return showAlertsHome(ctx, userId, removed ? `🗑 تم حذف التنبيه #${action.id}.` : NOT_FOUND_TEXT);
        }
      }
    });
  });

  // The target value, sent as a reply to the "write the target value" prompt.
  bot.on("message:text", async (ctx, next) => {
    const replied = ctx.message.reply_to_message;
    const draft =
      replied?.from?.id === ctx.me.id && replied.text !== undefined ? parseAlertPrompt(replied.text) : null;
    if (!draft) return next();

    const parsed = parseAmount(ctx.message.text);
    const target = parsed.ok ? Number(`${parsed.value.integer}.${parsed.value.fraction || "0"}`) : Number.NaN;
    if (!parsed.ok || !(target > 0) || target > MAX_TARGET_VALUE) {
      await ctx.reply("ما فهمت القيمة. اكتب رقماً أكبر من صفر (مثل 150 أو 147.5) كرد على رسالة التنبيه.");
      return;
    }

    await guarded(ctx, async () => {
      const valueText = parsed.value.fraction === "" ? parsed.value.integer : `${parsed.value.integer}.${parsed.value.fraction}`;
      const current = await loadCurrentPrice(ctx, draft);

      if (current.kind === "missing") {
        await ctx.reply("⚠️ هالسعر غير متوفر حالياً عند المصدر، فما بقدر أنشئ تنبيه عليه.");
        return;
      }

      if (current.kind === "value") {
        const check = checkTargetAgainstCurrent(target, current.value);
        if (!check.ok) {
          const suggestion = check.suggestion === null ? null : Math.round(check.suggestion * 100) / 100;
          await ctx.reply(
            [
              `⚠️ القيمة ${formatAmount(parsed.value)} ل.س بعيدة كتير عن السعر الحالي (${formatValueWithOld(current.value)}).`,
              "تذكّر: القيمة لازم تكون بالليرة <b>الجديدة</b>.",
              ...(suggestion === null
                ? []
                : [`إذا قصدك بالقديمة، فهي بالجديدة: <b>${formatValueWithOld(suggestion)}</b>.`]),
            ].join("\n"),
            {
              parse_mode: "HTML",
              reply_markup: alertSuggestionKeyboard(
                draft,
                suggestion === null ? null : String(suggestion),
                suggestion === null ? "" : formatValue(suggestion),
              ),
            },
          );
          return;
        }
      }

      const lines = [
        "🔔 <b>تأكيد التنبيه</b>",
        "",
        describeDraft(draft),
        `الشرط: ${CONDITION_LABEL[draft.condition]} <b>${formatValueWithOld(target)}</b>`,
      ];
      if (current.kind === "value") {
        lines.push(`السعر الحالي: ${formatValueWithOld(current.value)}`);
        if (isConditionMet(draft.condition, current.value, target)) {
          lines.push("", "⚠️ الشرط محقق حالياً، فرح يوصلك التنبيه مع أول فحص (خلال 5 دقائق تقريباً).");
        }
      } else {
        lines.push("", RATES_UNAVAILABLE_TEXT, "ما قدرت أجيب السعر الحالي للمقارنة، بس بقدر أحفظ التنبيه.");
      }

      await ctx.reply(lines.join("\n"), {
        parse_mode: "HTML",
        reply_markup: alertConfirmKeyboard(draft, valueText),
      });
    });
  });
}

// Database or network trouble must never crash the bot or leave the user hanging.
async function guarded(ctx: MyContext, action: () => Promise<unknown>): Promise<void> {
  try {
    await action();
  } catch (error) {
    console.error("alerts handler failed:", error instanceof Error ? error.name : "UnknownError");
    await ctx.reply(TEMP_ERROR_TEXT).catch(() => undefined);
  }
}