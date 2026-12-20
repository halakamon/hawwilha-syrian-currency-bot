import { InlineKeyboard } from "grammy";
import { convertAmount } from "../converter/convert";
import { formatAmount } from "../converter/formatAmount";
import { CURRENCY_INFO, SOURCE_SHORT_LABEL } from "../exchange/exchange.formatter";
import type { ExchangeSnapshot } from "../exchange/exchange.types";
import { formatDamascusTime } from "../utils/date";
import { decimalFromNumber, roundDecimal } from "../utils/number";
import type { Alert, AlertCondition, AlertRateType, AlertStatus } from "./alerts.types";

export const RATE_TYPE_LABEL: Record<AlertRateType, string> = {
  buy: "شراء (Buy)",
  sell: "مبيع (Sell)",
  mid: "الوسطي (Mid)",
};

export const CONDITION_LABEL: Record<AlertCondition, string> = {
  gte: "أكبر من أو يساوي",
  lte: "أصغر من أو يساوي",
};

const CONDITION_SYMBOL: Record<AlertCondition, string> = { gte: "≥", lte: "≤" };

const STATUS_EMOJI: Record<AlertStatus, string> = { active: "🟢", paused: "⏸", triggered: "✅" };
const STATUS_LABEL: Record<AlertStatus, string> = {
  active: "🟢 نشط",
  paused: "⏸ موقوف",
  triggered: "✅ تحقق (انتهى)",
};

const UNAVAILABLE = "غير متوفر";

// 150 -> "150"  |  1234.5 -> "1,234.5"
export function formatValue(value: number): string {
  const decimal = decimalFromNumber(value);
  return decimal ? formatAmount(decimal) : UNAVAILABLE;
}

// 150 -> "150 ل.س (15,000 قديمة)"
export function formatValueWithOld(value: number): string {
  const decimal = decimalFromNumber(value);
  if (!decimal) return UNAVAILABLE;
  const old = roundDecimal(convertAmount(decimal, "newToOld"), 2);
  return `${formatAmount(decimal)} ل.س (${formatAmount(old)} قديمة)`;
}

function describeTime(iso: string | null): string {
  const time = iso ? formatDamascusTime(iso) : null;
  return time ? `${time} (توقيت دمشق)` : UNAVAILABLE;
}

export function alertButtonLabel(alert: Alert): string {
  return `${STATUS_EMOJI[alert.status]} ${alert.currency} ${CONDITION_SYMBOL[alert.condition]} ${formatValue(alert.targetValue)} • ${SOURCE_SHORT_LABEL[alert.source]}`;
}

export const ALERTS_INTRO =
  "🔔 <b>تنبيهات الأسعار</b>\n\nبنفحص الأسعار كل 5 دقائق تقريباً، وبنبعتلك رسالة لما يتحقق الشرط. كل تنبيه بيشتغل مرة وحدة، وبتقدر تعيد تفعيله.";

export function formatAlertList(alerts: Alert[]): string {
  if (alerts.length === 0) {
    return `${ALERTS_INTRO}\n\nما عندك تنبيهات حالياً. اضغط «تنبيه جديد» لتبدأ.`;
  }
  const lines = alerts.map((alert) => {
    const info = CURRENCY_INFO[alert.currency];
    return `#${alert.id} ${STATUS_EMOJI[alert.status]} ${info.emoji} ${alert.currency} • ${SOURCE_SHORT_LABEL[alert.source]} • ${RATE_TYPE_LABEL[alert.rateType]} ${CONDITION_SYMBOL[alert.condition]} ${formatValue(alert.targetValue)}`;
  });
  return `${ALERTS_INTRO}\n\n${lines.join("\n")}`;
}

export function formatAlertDetails(alert: Alert): string {
  const info = CURRENCY_INFO[alert.currency];
  const lines = [
    `🔔 <b>تنبيه #${alert.id}</b>`,
    `الحالة: ${STATUS_LABEL[alert.status]}`,
    "",
    `${info.emoji} ${info.name} ${alert.currency}`,
    `المصدر: ${SOURCE_SHORT_LABEL[alert.source]}`,
    `نوع السعر: ${RATE_TYPE_LABEL[alert.rateType]}`,
    `الشرط: ${CONDITION_LABEL[alert.condition]} ${formatValueWithOld(alert.targetValue)}`,
    "",
    `أُنشئ: ${describeTime(alert.createdAt)}`,
  ];
  if (alert.activatedAt !== alert.createdAt) lines.push(`آخر تفعيل: ${describeTime(alert.activatedAt)}`);
  if (alert.status === "triggered") {
    lines.push(
      `تحقق: ${describeTime(alert.triggeredAt)}`,
      `السعر وقتها: ${alert.triggeredValue === null ? UNAVAILABLE : formatValueWithOld(alert.triggeredValue)}`,
    );
  }
  return lines.join("\n");
}

export function formatTriggerMessage(alert: Alert, value: number, snapshot: ExchangeSnapshot): string {
  const info = CURRENCY_INFO[alert.currency];
  const quote = snapshot.rates[alert.source][alert.currency];
  return [
    "🔔 <b>تنبيه سعر</b>",
    "",
    `${info.emoji} ${info.name} ${alert.currency}`,
    `المصدر: ${SOURCE_SHORT_LABEL[alert.source]} • ${RATE_TYPE_LABEL[alert.rateType]}`,
    "",
    `وصل السعر إلى <b>${formatValueWithOld(value)}</b>`,
    `الشرط: ${CONDITION_LABEL[alert.condition]} ${formatValueWithOld(alert.targetValue)}`,
    `آخر تحديث للسعر: ${describeTime(quote?.timestampUtc ?? snapshot.apiTimestampUtc)}`,
    "",
    "<i>هالتنبيه انتهى ولن يتكرر. بتقدر تعيد تفعيله من «تنبيهاتي». الأسعار استرشادية.</i>",
  ].join("\n");
}

export function triggerKeyboard(): InlineKeyboard {
  return new InlineKeyboard().text("🔔 تنبيهاتي", "m:alerts").text("➕ تنبيه جديد", "a:new");
}