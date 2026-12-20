import { describe, expect, it } from "vitest";
import { formatAmount } from "../src/converter/formatAmount";
import { parseAmount } from "../src/converter/parseAmount";
import { parseLatestRatesResponse } from "../src/exchange/exchange.api";
import { calculateToSyp } from "../src/exchange/exchange.calculator";
import type { RateSide, RateSource } from "../src/exchange/exchange.types";
import { SAMPLE_API_RESPONSE } from "./helpers/fixtures";

const snapshot = parseLatestRatesResponse(SAMPLE_API_RESPONSE, Date.now());

function calc(amountText: string, currency: string, source: RateSource, side: RateSide) {
  const amount = parseAmount(amountText);
  if (!amount.ok) throw new Error("bad amount");
  return calculateToSyp({ amount: amount.value, currency, source, side, snapshot });
}

describe("calculateToSyp", () => {
  it("uses the SELL price when asked for sell", () => {
    const result = calc("100", "USD", "MARKET", "sell");
    expect(result.ok && formatAmount(result.value.newSyp)).toBe("14,700");
    expect(result.ok && formatAmount(result.value.oldSyp)).toBe("1,470,000");
    expect(result.ok && formatAmount(result.value.rate)).toBe("147");
  });

  it("uses the BUY price when asked for buy", () => {
    const result = calc("100", "USD", "MARKET", "buy");
    expect(result.ok && formatAmount(result.value.newSyp)).toBe("14,650");
    expect(result.ok && formatAmount(result.value.oldSyp)).toBe("1,465,000");
  });

  it("buy and sell give different results (no mix-up)", () => {
    const buy = calc("1000", "EUR", "MARKET", "buy");
    const sell = calc("1000", "EUR", "MARKET", "sell");
    expect(buy.ok && formatAmount(buy.value.newSyp)).toBe("168,300");
    expect(sell.ok && formatAmount(sell.value.newSyp)).toBe("170,200");
  });

  it("supports the official source", () => {
    const result = calc("10", "USD", "CBS", "sell");
    expect(result.ok && formatAmount(result.value.newSyp)).toBe("1,350");
    expect(result.ok && result.value.rateTimestampUtc).toBe("2026-12-18T02:38:33Z");
  });

  it("keeps fractions exact and rounds only at the end", () => {
    // 3 AED x 40.123456 = 120.370368 new pounds
    const result = calc("3", "AED", "MARKET", "sell");
    expect(result.ok && formatAmount(result.value.newSyp)).toBe("120.37");
    expect(result.ok && formatAmount(result.value.oldSyp)).toBe("12,037");
  });

  it("handles decimal amounts", () => {
    const result = calc("0.5", "EUR", "MARKET", "sell");
    expect(result.ok && formatAmount(result.value.newSyp)).toBe("85.1");
    expect(result.ok && formatAmount(result.value.oldSyp)).toBe("8,510");
  });

  it("does not lose precision on huge amounts", () => {
    const result = calc("999999999999999", "USD", "MARKET", "sell");
    expect(result.ok && formatAmount(result.value.newSyp)).toBe("146,999,999,999,999,853");
  });

  it("rejects unsupported currencies", () => {
    expect(calc("100", "GBP", "MARKET", "sell")).toEqual({ ok: false, error: "unsupported_currency" });
    expect(calc("100", "<script>", "MARKET", "sell")).toEqual({ ok: false, error: "unsupported_currency" });
  });

  it("reports an unavailable rate instead of guessing", () => {
    expect(calc("100", "EUR", "CBS", "sell")).toEqual({ ok: false, error: "rate_unavailable" });
  });
});