import { InlineKeyboard } from "grammy";
import {
  RATE_SIDES,
  RATE_SOURCES,
  SUPPORTED_CURRENCIES,
  isCurrencyCode,
  type CurrencyCode,
  type RateSide,
  type RateSource,
} from "./exchange.types";
import { CURRENCY_INFO, SIDE_LABEL, SOURCE_SHORT_LABEL } from "./exchange.formatter";

// ---------- callback_data codecs (Telegram allows at most 64 bytes) ----------
//  r:USD | r:ALL            show rates
//  c:cur:USD                calculator: currency chosen
//  c:src:USD:M              calculator: source chosen   (C = official, M = market)
//  c:go:USD:M:S             calculator: price type chosen (B = buy, S = sell) -> ask for amount

export interface CalcContext {
  currency: CurrencyCode;
  source: RateSource;
  side: RateSide;
}

const SOURCE_CODE: Record<RateSource, string> = { CBS: "C", MARKET: "M" };
const SIDE_CODE: Record<RateSide, string> = { buy: "B", sell: "S" };

function sourceFromCode(code: string | undefined): RateSource | null {
  return RATE_SOURCES.find((source) => SOURCE_CODE[source] === code) ?? null;
}

function sideFromCode(code: string | undefined): RateSide | null {
  return RATE_SIDES.find((side) => SIDE_CODE[side] === code) ?? null;
}

export type RatesTarget = CurrencyCode | "ALL";

export function ratesCallback(target: RatesTarget): string {
  return `r:${target}`;
}

export function parseRatesCallback(data: string): RatesTarget | null {
  const value = data.startsWith("r:") ? data.slice(2) : "";
  if (value === "ALL") return "ALL";
  return isCurrencyCode(value) ? value : null;
}

export type CalcStep =
  | { step: "cur"; currency: CurrencyCode }
  | { step: "src"; currency: CurrencyCode; source: RateSource }
  | { step: "go"; context: CalcContext };

export function parseCalcCallback(data: string): CalcStep | null {
  const [prefix, step, currency, source, side] = data.split(":");
  if (prefix !== "c" || currency === undefined || !isCurrencyCode(currency)) return null;

  if (step === "cur") return { step, currency };

  const parsedSource = sourceFromCode(source);
  if (!parsedSource) return null;
  if (step === "src") return { step, currency, source: parsedSource };

  const parsedSide = sideFromCode(side);
  if (step === "go" && parsedSide) {
    return { step, context: { currency, source: parsedSource, side: parsedSide } };
  }
  return null;
}

export function calcGoCallback(context: CalcContext): string {
  return `c:go:${context.currency}:${SOURCE_CODE[context.source]}:${SIDE_CODE[context.side]}`;
}

// ---------- the force-reply prompt that carries the calculator context ----------
// The bot keeps no state: when the user replies to this message, we read the settings from its text.

function calcPromptHeader(context: CalcContext): string {
  const info = CURRENCY_INFO[context.currency];
  return [
    "💱 حاسبة العملات",
    `${info.emoji} ${info.name} ${context.currency} • ${SOURCE_SHORT_LABEL[context.source]} • ${SIDE_LABEL[context.side]}`,
  ].join("\n");
}

export function calcPrompt(context: CalcContext): string {
  return `${calcPromptHeader(context)}\n\nأرسل المبلغ بـ ${context.currency}.`;
}

export function parseCalcPrompt(text: string): CalcContext | null {
  for (const currency of SUPPORTED_CURRENCIES) {
    for (const source of RATE_SOURCES) {
      for (const side of RATE_SIDES) {
        const context: CalcContext = { currency, source, side };
        if (text.startsWith(calcPromptHeader(context))) return context;
      }
    }
  }
  return null;
}

// ---------- keyboards ----------

function currencyButtons(keyboard: InlineKeyboard, data: (code: CurrencyCode) => string): InlineKeyboard {
  SUPPORTED_CURRENCIES.forEach((code, index) => {
    keyboard.text(`${CURRENCY_INFO[code].emoji} ${CURRENCY_INFO[code].name} ${code}`, data(code));
    if (index % 2 === 1) keyboard.row();
  });
  return keyboard;
}

export function ratesMenuKeyboard(): InlineKeyboard {
  return currencyButtons(new InlineKeyboard(), ratesCallback)
    .text("📊 جميع العملات", ratesCallback("ALL"))
    .row()
    .text("↩️ رجوع", "m:home");
}

export function ratesViewKeyboard(target: RatesTarget): InlineKeyboard {
  const keyboard = new InlineKeyboard();
  if (target !== "ALL") {
    keyboard.text("💱 احسب", `c:cur:${target}`).row();
  }
  return keyboard.text("↩️ أسعار أخرى", "m:rates").text("🏠 القائمة", "m:home");
}

export function calcCurrencyKeyboard(): InlineKeyboard {
  return currencyButtons(new InlineKeyboard(), (code) => `c:cur:${code}`).text("↩️ رجوع", "m:home");
}

export function calcSourceKeyboard(currency: CurrencyCode): InlineKeyboard {
  return new InlineKeyboard()
    .text(SOURCE_SHORT_LABEL.CBS, `c:src:${currency}:C`)
    .text(SOURCE_SHORT_LABEL.MARKET, `c:src:${currency}:M`)
    .row()
    .text("↩️ رجوع", "m:calc");
}

export function calcSideKeyboard(currency: CurrencyCode, source: RateSource): InlineKeyboard {
  return new InlineKeyboard()
    .text(SIDE_LABEL.buy, calcGoCallback({ currency, source, side: "buy" }))
    .text(SIDE_LABEL.sell, calcGoCallback({ currency, source, side: "sell" }))
    .row()
    .text("↩️ رجوع", `c:cur:${currency}`);
}

export function calcResultKeyboard(context: CalcContext): InlineKeyboard {
  return new InlineKeyboard()
    .text("➕ مبلغ جديد", calcGoCallback(context))
    .text("⚙️ تغيير الإعدادات", "m:calc")
    .row()
    .text("🏠 القائمة", "m:home");
}