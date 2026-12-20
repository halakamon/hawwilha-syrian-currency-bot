import { InlineKeyboard } from "grammy";
import { CURRENCY_INFO, SOURCE_SHORT_LABEL } from "../exchange/exchange.formatter";
import {
  RATE_SOURCES,
  SUPPORTED_CURRENCIES,
  isCurrencyCode,
  type CurrencyCode,
  type RateSource,
} from "../exchange/exchange.types";
import {
  CONDITION_LABEL,
  RATE_TYPE_LABEL,
  alertButtonLabel,
} from "./alerts.formatter";
import {
  ALERT_CONDITIONS,
  ALERT_RATE_TYPES,
  type Alert,
  type AlertCondition,
  type AlertRateType,
} from "./alerts.types";

// ---------- callback_data (max 64 bytes) ----------
//  m:alerts                      alerts home            a:new          start the wizard
//  a:l                           list                   a:c:USD        currency chosen
//  a:s:USD:M                     source chosen (C|M)    a:t:USD:M:S    rate type chosen (B|S|X=mid)
//  a:k:USD:M:S:G                 condition chosen (G = >=, L = <=) -> ask for the value
//  a:ok:USD:M:S:G:150            confirm and save
//  a:v:12 view | a:p:12 pause | a:r:12 resume | a:d:12 ask to delete | a:x:12 delete

export interface AlertDraft {
  currency: CurrencyCode;
  source: RateSource;
  rateType: AlertRateType;
  condition: AlertCondition;
}

const SOURCE_CODE: Record<RateSource, string> = { CBS: "C", MARKET: "M" };
const TYPE_CODE: Record<AlertRateType, string> = { buy: "B", sell: "S", mid: "X" };
const CONDITION_CODE: Record<AlertCondition, string> = { gte: "G", lte: "L" };

const sourceFromCode = (code: string | undefined): RateSource | null =>
  RATE_SOURCES.find((value) => SOURCE_CODE[value] === code) ?? null;
const typeFromCode = (code: string | undefined): AlertRateType | null =>
  ALERT_RATE_TYPES.find((value) => TYPE_CODE[value] === code) ?? null;
const conditionFromCode = (code: string | undefined): AlertCondition | null =>
  ALERT_CONDITIONS.find((value) => CONDITION_CODE[value] === code) ?? null;

export type AlertAction =
  | { kind: "new" }
  | { kind: "list" }
  | { kind: "currency"; currency: CurrencyCode }
  | { kind: "source"; currency: CurrencyCode; source: RateSource }
  | { kind: "type"; currency: CurrencyCode; source: RateSource; rateType: AlertRateType }
  | { kind: "condition"; draft: AlertDraft }
  | { kind: "confirm"; draft: AlertDraft; valueText: string }
  | { kind: "view" | "pause" | "resume" | "askDelete" | "delete"; id: number };

const ID_ACTIONS = { v: "view", p: "pause", r: "resume", d: "askDelete", x: "delete" } as const;

export function parseAlertCallback(data: string): AlertAction | null {
  const [prefix, action, a, b, c, d, e] = data.split(":");
  if (prefix !== "a" || action === undefined) return null;

  if (action === "new") return { kind: "new" };
  if (action === "l") return { kind: "list" };

  if (action === "v" || action === "p" || action === "r" || action === "d" || action === "x") {
    const id = Number(a);
    return Number.isSafeInteger(id) && id > 0 ? { kind: ID_ACTIONS[action], id } : null;
  }

  if (a === undefined || !isCurrencyCode(a)) return null;
  if (action === "c") return { kind: "currency", currency: a };

  const source = sourceFromCode(b);
  if (!source) return null;
  if (action === "s") return { kind: "source", currency: a, source };

  const rateType = typeFromCode(c);
  if (!rateType) return null;
  if (action === "t") return { kind: "type", currency: a, source, rateType };

  const condition = conditionFromCode(d);
  if (!condition) return null;
  const draft: AlertDraft = { currency: a, source, rateType, condition };
  if (action === "k") return { kind: "condition", draft };
  if (action === "ok" && e !== undefined) return { kind: "confirm", draft, valueText: e };

  return null;
}

export const askCallback = (draft: AlertDraft): string =>
  `a:k:${draft.currency}:${SOURCE_CODE[draft.source]}:${TYPE_CODE[draft.rateType]}:${CONDITION_CODE[draft.condition]}`;

export const confirmCallback = (draft: AlertDraft, valueText: string): string =>
  `a:ok:${draft.currency}:${SOURCE_CODE[draft.source]}:${TYPE_CODE[draft.rateType]}:${CONDITION_CODE[draft.condition]}:${valueText}`;

// ---------- the force-reply prompt that carries the draft ----------

function promptHeader(draft: AlertDraft): string {
  const info = CURRENCY_INFO[draft.currency];
  return [
    "🔔 تنبيه جديد",
    `${info.emoji} ${info.name} ${draft.currency} • ${SOURCE_SHORT_LABEL[draft.source]} • ${RATE_TYPE_LABEL[draft.rateType]}`,
    `الشرط: السعر ${CONDITION_LABEL[draft.condition]}`,
  ].join("\n");
}

export function alertPrompt(draft: AlertDraft, currentPriceLine?: string): string {
  return [
    promptHeader(draft),
    "",
    ...(currentPriceLine ? [currentPriceLine] : []),
    "اكتب القيمة المستهدفة بالليرة الجديدة (مثال: 150).",
  ].join("\n");
}

export function parseAlertPrompt(text: string): AlertDraft | null {
  for (const currency of SUPPORTED_CURRENCIES) {
    for (const source of RATE_SOURCES) {
      for (const rateType of ALERT_RATE_TYPES) {
        for (const condition of ALERT_CONDITIONS) {
          const draft: AlertDraft = { currency, source, rateType, condition };
          if (text.startsWith(promptHeader(draft))) return draft;
        }
      }
    }
  }
  return null;
}

// ---------- keyboards ----------

export function alertsHomeKeyboard(alerts: Alert[]): InlineKeyboard {
  const keyboard = new InlineKeyboard();
  for (const alert of alerts) keyboard.text(alertButtonLabel(alert), `a:v:${alert.id}`).row();
  return keyboard.text("➕ تنبيه جديد", "a:new").text("🏠 القائمة", "m:home");
}

export function alertCurrencyKeyboard(): InlineKeyboard {
  const keyboard = new InlineKeyboard();
  SUPPORTED_CURRENCIES.forEach((code, index) => {
    keyboard.text(`${CURRENCY_INFO[code].emoji} ${CURRENCY_INFO[code].name} ${code}`, `a:c:${code}`);
    if (index % 2 === 1) keyboard.row();
  });
  return keyboard.text("↩️ رجوع", "m:alerts");
}

export function alertSourceKeyboard(currency: CurrencyCode): InlineKeyboard {
  return new InlineKeyboard()
    .text(SOURCE_SHORT_LABEL.CBS, `a:s:${currency}:C`)
    .text(SOURCE_SHORT_LABEL.MARKET, `a:s:${currency}:M`)
    .row()
    .text("↩️ رجوع", "a:new");
}

export function alertTypeKeyboard(currency: CurrencyCode, source: RateSource): InlineKeyboard {
  return new InlineKeyboard()
    .text(RATE_TYPE_LABEL.buy, `a:t:${currency}:${SOURCE_CODE[source]}:B`)
    .text(RATE_TYPE_LABEL.sell, `a:t:${currency}:${SOURCE_CODE[source]}:S`)
    .row()
    .text(RATE_TYPE_LABEL.mid, `a:t:${currency}:${SOURCE_CODE[source]}:X`)
    .row()
    .text("↩️ رجوع", `a:c:${currency}`);
}

export function alertConditionKeyboard(
  currency: CurrencyCode,
  source: RateSource,
  rateType: AlertRateType,
): InlineKeyboard {
  const base = `${currency}:${SOURCE_CODE[source]}:${TYPE_CODE[rateType]}`;
  return new InlineKeyboard()
    .text("📈 لما يصير أكبر أو يساوي", `a:k:${base}:G`)
    .row()
    .text("📉 لما يصير أصغر أو يساوي", `a:k:${base}:L`)
    .row()
    .text("↩️ رجوع", `a:s:${currency}:${SOURCE_CODE[source]}`);
}

export function alertConfirmKeyboard(draft: AlertDraft, valueText: string): InlineKeyboard {
  return new InlineKeyboard()
    .text("✅ تأكيد", confirmCallback(draft, valueText))
    .text("❌ إلغاء", "m:alerts");
}

export function alertSuggestionKeyboard(
  draft: AlertDraft,
  suggestionText: string | null,
  suggestionLabel: string,
): InlineKeyboard {
  const keyboard = new InlineKeyboard();
  if (suggestionText) keyboard.text(`✅ استخدم ${suggestionLabel}`, confirmCallback(draft, suggestionText)).row();
  return keyboard.text("✏️ قيمة تانية", askCallback(draft)).text("❌ إلغاء", "m:alerts");
}

export function alertDetailsKeyboard(alert: Alert): InlineKeyboard {
  const keyboard = new InlineKeyboard();
  if (alert.status === "active") keyboard.text("⏸ إيقاف", `a:p:${alert.id}`);
  if (alert.status === "paused") keyboard.text("▶️ تفعيل", `a:r:${alert.id}`);
  if (alert.status === "triggered") keyboard.text("🔁 إعادة تفعيل", `a:r:${alert.id}`);
  return keyboard
    .text("🗑 حذف", `a:d:${alert.id}`)
    .row()
    .text("↩️ تنبيهاتي", "a:l");
}

export function alertDeleteKeyboard(id: number): InlineKeyboard {
  return new InlineKeyboard().text("🗑 نعم، احذف", `a:x:${id}`).text("↩️ لا", `a:v:${id}`);
}

export function alertAfterCreateKeyboard(): InlineKeyboard {
  return new InlineKeyboard().text("🔔 تنبيهاتي", "a:l").text("➕ تنبيه جديد", "a:new");
}