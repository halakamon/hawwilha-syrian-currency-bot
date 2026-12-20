import { InlineKeyboard } from "grammy";
import { oppositeDirection, type DecimalAmount, type Direction } from "./converter/convert";

// ---- بيانات الأزرار (callback_data) ----
// "dir:oldToNew"            اختيار اتجاه ثم طلب المبلغ
// "cv:oldToNew:20000.5"     تحويل مبلغ محدد بالاتجاه المحدد (المبلغ داخل الزر نفسه)

function toPlainString(amount: DecimalAmount): string {
  return amount.fraction === "" ? amount.integer : `${amount.integer}.${amount.fraction}`;
}

function parseDirection(value: string): Direction | null {
  return value === "oldToNew" || value === "newToOld" ? value : null;
}

export function directionCallbackData(direction: Direction): string {
  return `dir:${direction}`;
}

export function convertCallbackData(direction: Direction, amount: DecimalAmount): string {
  return `cv:${direction}:${toPlainString(amount)}`;
}

export function parseDirectionCallback(data: string): Direction | null {
  return data.startsWith("dir:") ? parseDirection(data.slice(4)) : null;
}

export interface ConvertCallback {
  direction: Direction;
  amountText: string;
}

export function parseConvertCallback(data: string): ConvertCallback | null {
  const [prefix, directionText, amountText] = data.split(":");
  if (prefix !== "cv" || directionText === undefined || amountText === undefined) return null;

  const direction = parseDirection(directionText);
  return direction ? { direction, amountText } : null;
}

// ---- لوحات الأزرار ----

// اختيار الاتجاه ثم إرسال المبلغ. withBack يضيف زر الرجوع للقائمة الرئيسية
export function directionKeyboard(withBack = false): InlineKeyboard {
  const keyboard = new InlineKeyboard()
    .text("من القديمة إلى الجديدة", directionCallbackData("oldToNew"))
    .row()
    .text("من الجديدة إلى القديمة", directionCallbackData("newToOld"));
  return withBack ? keyboard.row().text("↩️ رجوع", "m:home") : keyboard;
}

// لما المستخدم يبعت مبلغ بدون ما يختار اتجاه: الاتجاه بيختاره بعد المبلغ
export function amountDirectionKeyboard(amount: DecimalAmount): InlineKeyboard {
  return new InlineKeyboard()
    .text("من القديمة إلى الجديدة", convertCallbackData("oldToNew", amount))
    .row()
    .text("من الجديدة إلى القديمة", convertCallbackData("newToOld", amount));
}

// زر عكس التحويل: نفس المبلغ بالاتجاه المعاكس
export function reverseKeyboard(current: Direction, amount: DecimalAmount): InlineKeyboard {
  return new InlineKeyboard()
    .text("🔄 اعكس التحويل", convertCallbackData(oppositeDirection(current), amount))
    .text("🏠 القائمة", "m:home");
}