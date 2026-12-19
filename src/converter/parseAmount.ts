import { normalizeDecimal, type DecimalAmount } from "./convert";

export const MAX_INTEGER_DIGITS = 15;
export const MAX_DECIMAL_PLACES = 2;

export type ParseError =
  | "empty"
  | "not_a_number"
  | "negative"
  | "invalid_format"
  | "too_many_decimals"
  | "too_large";

export type ParseResult =
  | { ok: true; value: DecimalAmount }
  | { ok: false; error: ParseError };

// علامات اتجاه الكتابة غير المرئية (تظهر أحياناً مع النص العربي)
const INVISIBLE_MARKS = /[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g;
// إشارة ناقص بأشكالها
const NEGATIVE_START = /^[-\u2212\u2012-\u2015]/;
// رقم عادي: 20000 أو 1500.50
const PLAIN_NUMBER = /^(\d+)(?:\.(\d+))?$/;
// رقم بفواصل أو مسافات آلاف صحيحة: 20,000 أو 20 000 أو 1,234,567.5
const GROUPED_NUMBER = /^(\d{1,3}(?:[, ]\d{3})+)(?:\.(\d+))?$/;

function toWesternDigits(input: string): string {
  return input.replace(/[\u0660-\u0669\u06F0-\u06F9]/g, (char) => {
    const code = char.charCodeAt(0);
    return String(code >= 0x06f0 ? code - 0x06f0 : code - 0x0660);
  });
}

function normalizeText(input: string): string {
  return toWesternDigits(input)
    .replace(INVISIBLE_MARKS, "")
    .replace(/[\u066C\u060C]/g, ",") // فاصلة الآلاف العربية والفاصلة العربية
    .replace(/\u066B/g, ".") // الفاصلة العشرية العربية
    .replace(/\s+/g, " ")
    .trim();
}

function fail(error: ParseError): ParseResult {
  return { ok: false, error };
}

export function parseAmount(rawInput: string): ParseResult {
  const text = normalizeText(rawInput);

  if (text === "") return fail("empty");
  if (NEGATIVE_START.test(text)) return fail("negative");
  if (!/^[\d ,.]+$/.test(text)) return fail("not_a_number");

  let integerRaw: string;
  let fractionRaw: string;

  const plain = PLAIN_NUMBER.exec(text);
  const grouped = GROUPED_NUMBER.exec(text);

  if (plain) {
    integerRaw = plain[1] ?? "";
    fractionRaw = plain[2] ?? "";
  } else if (grouped) {
    integerRaw = (grouped[1] ?? "").replace(/[, ]/g, "");
    fractionRaw = grouped[2] ?? "";
  } else {
    return fail("invalid_format");
  }

  if (fractionRaw.length > MAX_DECIMAL_PLACES) return fail("too_many_decimals");

  const value = normalizeDecimal(integerRaw, fractionRaw);
  if (value.integer.length > MAX_INTEGER_DIGITS) return fail("too_large");

  return { ok: true, value };
}