import { amountToArabicWords } from "../converter/amountToWords";
import { convertAmount } from "../converter/convert";
import { formatAmount } from "../converter/formatAmount";
import { decimalFromNumber, roundDecimal } from "../utils/number";
import { formatAge, formatDamascusTime } from "../utils/date";
import type { CalculationResult } from "./exchange.calculator";
import {
  SUPPORTED_CURRENCIES,
  type CurrencyCode,
  type ExchangeSnapshot,
  type Freshness,
  type RateQuote,
  type RateSide,
  type RateSource,
} from "./exchange.types";

export const CURRENCY_INFO: Record<CurrencyCode, { name: string; emoji: string }> = {
  USD: { name: "الدولار الأمريكي", emoji: "💵" },
  EUR: { name: "اليورو", emoji: "💶" },
  AED: { name: "الدرهم الإماراتي", emoji: "🇦🇪" },
  SAR: { name: "الريال السعودي", emoji: "🇸🇦" },
};

export const SOURCE_SHORT_LABEL: Record<RateSource, string> = {
  CBS: "السعر الرسمي",
  MARKET: "سعر السوق",
};

const SOURCE_LONG_LABEL: Record<RateSource, string> = {
  CBS: "السعر الرسمي (مصرف سورية المركزي)",
  MARKET: "سعر السوق (السوق الموازية)",
};

export const SIDE_LABEL: Record<RateSide, string> = {
  buy: "شراء (Buy)",
  sell: "مبيع (Sell)",
};

const UNAVAILABLE = "غير متوفر";
const DISCLAIMER =
  "الأسعار استرشادية وقد تختلف حسب السوق، وليست ضماناً لسعر تنفيذ معاملة فعلية. المصدر: LiraScope.";

export const RATES_UNAVAILABLE_TEXT =
  "⚠️ تعذر جلب أسعار الصرف حالياً.\nجرّب مرة ثانية بعد قليل.";

export function staleWarning(snapshot: ExchangeSnapshot, nowMs: number): string {
  return `⚠️ تعذر تحديث الأسعار حالياً، وهذه آخر أسعار متاحة (جُلبت منذ ${formatAge(nowMs - snapshot.fetchedAtMs)}).`;
}

// 147 -> "147 ل.س (14,700 قديمة)"
function priceText(value: number | null, withOld: boolean): string {
  const decimal = value === null ? null : decimalFromNumber(value);
  if (!decimal) return UNAVAILABLE;

  const newText = `${formatAmount(decimal)} ل.س`;
  if (!withOld) return newText;

  const old = roundDecimal(convertAmount(decimal, "newToOld"), 2);
  return `${newText} (${formatAmount(old)} قديمة)`;
}

function updatedText(quote: RateQuote | undefined, snapshot: ExchangeSnapshot): string {
  const time = formatDamascusTime(quote?.timestampUtc ?? snapshot.apiTimestampUtc);
  return time ? `${time} (توقيت دمشق)` : UNAVAILABLE;
}

function sourceBlock(
  code: CurrencyCode,
  source: RateSource,
  snapshot: ExchangeSnapshot,
): string[] {
  const quote = snapshot.rates[source][code];
  const lines = [`<b>${SOURCE_LONG_LABEL[source]}:</b>`];

  if (!quote) {
    lines.push(UNAVAILABLE);
    // Per LiraScope's documentation the Central Bank publishes the US dollar only.
    if (source === "CBS" && code !== "USD") {
      lines.push("<i>حسب توثيق المصدر، المصرف المركزي ينشر سعر الدولار فقط.</i>");
    }
    return lines;
  }

  lines.push(`شراء: ${priceText(quote.buy, true)}`);
  lines.push(`مبيع: ${priceText(quote.sell, true)}`);
  if (quote.mid !== null) lines.push(`الوسطي: ${priceText(quote.mid, true)}`);
  if (quote.isCalculated) lines.push("<i>(سعر محسوب من سعر الدولار)</i>");
  lines.push(`آخر تحديث: ${updatedText(quote, snapshot)}`);
  return lines;
}

export function formatCurrencyRates(
  code: CurrencyCode,
  snapshot: ExchangeSnapshot,
  freshness: Freshness,
  nowMs: number,
): string {
  const info = CURRENCY_INFO[code];
  const lines = [
    `${info.emoji} <b>${info.name} ${code}</b>`,
    "",
    ...sourceBlock(code, "CBS", snapshot),
    "",
    ...sourceBlock(code, "MARKET", snapshot),
    "",
  ];

  if (freshness === "stale") lines.push(staleWarning(snapshot, nowMs), "");
  lines.push("<i>الأسعار بالليرة السورية الجديدة لكل وحدة، وبين القوسين ما يعادلها بالليرة القديمة.</i>");
  lines.push(`<i>${DISCLAIMER}</i>`);
  return lines.join("\n");
}

function compactPair(quote: RateQuote | undefined): string {
  if (!quote) return UNAVAILABLE;
  const buy = decimalFromNumber(quote.buy ?? Number.NaN);
  const sell = decimalFromNumber(quote.sell ?? Number.NaN);
  return `شراء ${buy ? formatAmount(buy) : UNAVAILABLE} • مبيع ${sell ? formatAmount(sell) : UNAVAILABLE}`;
}

export function formatAllRates(
  snapshot: ExchangeSnapshot,
  freshness: Freshness,
  nowMs: number,
): string {
  const lines = ["💱 <b>أسعار الصرف</b>", "<i>بالليرة السورية الجديدة</i>", ""];

  for (const code of SUPPORTED_CURRENCIES) {
    const info = CURRENCY_INFO[code];
    lines.push(`${info.emoji} <b>${info.name} ${code}</b>`);
    lines.push(`رسمي: ${compactPair(snapshot.rates.CBS[code])}`);
    lines.push(`سوق: ${compactPair(snapshot.rates.MARKET[code])}`);
    lines.push("");
  }

  const marketTime = formatDamascusTime(
    snapshot.rates.MARKET.USD?.timestampUtc ?? snapshot.apiTimestampUtc,
  );
  if (marketTime) lines.push(`آخر تحديث للسوق: ${marketTime} (توقيت دمشق)`, "");

  if (freshness === "stale") lines.push(staleWarning(snapshot, nowMs), "");
  lines.push(`<i>${DISCLAIMER}</i>`);
  return lines.join("\n");
}

function wordsLine(amount: Parameters<typeof amountToArabicWords>[0]): string[] {
  const words = amountToArabicWords(amount);
  return words === null ? [] : [`<i>${words}</i>`];
}

export function formatCalculation(
  result: CalculationResult,
  snapshot: ExchangeSnapshot,
  freshness: Freshness,
  nowMs: number,
): string {
  const time = formatDamascusTime(result.rateTimestampUtc ?? snapshot.apiTimestampUtc);
  const lines = [
    "💱 <b>نتيجة التحويل</b>",
    "",
    `المبلغ: <b>${formatAmount(result.amount)} ${result.currency}</b>`,
    `المصدر: ${SOURCE_SHORT_LABEL[result.source]}`,
    `نوع السعر: ${SIDE_LABEL[result.side]} — ${formatAmount(result.rate)} ل.س للوحدة`,
    "",
    `بالليرة الجديدة: <b>${formatAmount(result.newSyp)}</b>`,
    ...wordsLine(result.newSyp),
    `بالليرة القديمة: <b>${formatAmount(result.oldSyp)}</b>`,
    ...wordsLine(result.oldSyp),
    "",
    `آخر تحديث للسعر: ${time ? `${time} (توقيت دمشق)` : UNAVAILABLE}`,
  ];

  if (freshness === "stale") lines.push("", staleWarning(snapshot, nowMs));
  lines.push("", `<i>${DISCLAIMER}</i>`);
  return lines.join("\n");
}