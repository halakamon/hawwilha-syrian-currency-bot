import { describe, expect, it } from "vitest";
import { parseAmount } from "../src/converter/parseAmount";
import { parseLatestRatesResponse } from "../src/exchange/exchange.api";
import { calculateToSyp } from "../src/exchange/exchange.calculator";
import {
  formatAllRates,
  formatCalculation,
  formatCurrencyRates,
} from "../src/exchange/exchange.formatter";
import { SAMPLE_API_RESPONSE } from "./helpers/fixtures";

const NOW = Date.parse("2026-12-19T12:05:00Z");
const snapshot = parseLatestRatesResponse(SAMPLE_API_RESPONSE, NOW - 600_000);

describe("rates formatting", () => {
  it("shows official and market prices separately for a currency", () => {
    const text = formatCurrencyRates("USD", snapshot, "fresh", NOW);

    expect(text).toContain("الدولار الأمريكي USD");
    expect(text).toContain("السعر الرسمي (مصرف سورية المركزي)");
    expect(text).toContain("سعر السوق (السوق الموازية)");
    expect(text).toContain("شراء: 134 ل.س (13,400 قديمة)");
    expect(text).toContain("مبيع: 147 ل.س (14,700 قديمة)");
    expect(text).toContain("استرشادية");
  });

  it("converts the update time to Damascus time (UTC+3)", () => {
    const text = formatCurrencyRates("USD", snapshot, "fresh", NOW);
    expect(text).toContain("2026-12-19 14:11 (توقيت دمشق)"); // 11:11:13Z
  });

  it("says 'unavailable' for a missing official rate instead of inventing one", () => {
    const text = formatCurrencyRates("EUR", snapshot, "fresh", NOW);
    expect(text).toContain("غير متوفر");
    expect(text).toContain("ينشر سعر الدولار فقط");
  });

  it("marks calculated prices", () => {
    expect(formatCurrencyRates("AED", snapshot, "fresh", NOW)).toContain("محسوب من سعر الدولار");
  });

  it("shows a stale warning only for stale data", () => {
    expect(formatCurrencyRates("USD", snapshot, "fresh", NOW)).not.toContain("تعذر تحديث");
    const stale = formatCurrencyRates("USD", snapshot, "stale", NOW);
    expect(stale).toContain("تعذر تحديث الأسعار حالياً");
    expect(stale).toContain("10 دقائق");
  });

  it("lists all four currencies in the compact view", () => {
    const text = formatAllRates(snapshot, "fresh", NOW);
    for (const code of ["USD", "EUR", "AED", "SAR"]) expect(text).toContain(code);
    expect(text).not.toContain("TRY");
  });

  it("never prints undefined / NaN", () => {
    for (const code of ["USD", "EUR", "AED", "SAR"] as const) {
      const text = formatCurrencyRates(code, snapshot, "fresh", NOW);
      expect(text).not.toMatch(/undefined|NaN|null/);
    }
    expect(formatAllRates(snapshot, "fresh", NOW)).not.toMatch(/undefined|NaN|null/);
  });
});

describe("calculation formatting", () => {
  it("shows new and old pounds with words and the rate used", () => {
    const amount = parseAmount("100");
    if (!amount.ok) throw new Error("bad amount");
    const outcome = calculateToSyp({
      amount: amount.value,
      currency: "USD",
      source: "MARKET",
      side: "sell",
      snapshot,
    });
    if (!outcome.ok) throw new Error("calculation failed");

    const text = formatCalculation(outcome.value, snapshot, "fresh", NOW);
    expect(text).toContain("100 USD");
    expect(text).toContain("سعر السوق");
    expect(text).toContain("مبيع (Sell)");
    expect(text).toContain("بالليرة الجديدة: <b>14,700</b>");
    expect(text).toContain("أربعة عشر ألف وسبعمئة");
    expect(text).toContain("بالليرة القديمة: <b>1,470,000</b>");
    expect(text).toContain("مليون وأربعمئة وسبعون ألف");
  });
});