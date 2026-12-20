import { normalizeDecimal, type DecimalAmount } from "../converter/convert";

// Exact decimal helpers built on BigInt, so money maths never touches floating point.

// 154.75 -> { integer: "154", fraction: "75" }. Returns null for NaN, Infinity or negatives.
export function decimalFromNumber(value: number): DecimalAmount | null {
  if (!Number.isFinite(value) || value < 0) return null;

  let text = String(value);
  if (/e/i.test(text)) text = value.toFixed(10); // avoid exponent notation such as 1e-7

  const [integer = "0", fraction = ""] = text.split(".");
  return normalizeDecimal(integer, fraction);
}

export function multiplyDecimals(a: DecimalAmount, b: DecimalAmount): DecimalAmount {
  const product = BigInt(a.integer + a.fraction) * BigInt(b.integer + b.fraction);
  const scale = a.fraction.length + b.fraction.length;

  if (scale === 0) return normalizeDecimal(product.toString(), "");

  const digits = product.toString().padStart(scale + 1, "0");
  return normalizeDecimal(digits.slice(0, -scale), digits.slice(-scale));
}

// Rounds half-up to the given number of decimal places.
export function roundDecimal(amount: DecimalAmount, places: number): DecimalAmount {
  if (amount.fraction.length <= places) return amount;

  const kept = amount.fraction.slice(0, places);
  let digits = BigInt(amount.integer + kept);
  if (amount.fraction.charAt(places) >= "5") digits += 1n;

  const text = digits.toString();
  if (places === 0) return normalizeDecimal(text, "");

  const padded = text.padStart(places + 1, "0");
  return normalizeDecimal(padded.slice(0, -places), padded.slice(-places));
}