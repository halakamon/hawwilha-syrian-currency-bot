import { convertAmount, type DecimalAmount } from "../converter/convert";
import { decimalFromNumber, multiplyDecimals, roundDecimal } from "../utils/number";
import {
  isCurrencyCode,
  type CurrencyCode,
  type ExchangeSnapshot,
  type RateSide,
  type RateSource,
} from "./exchange.types";

export interface CalculationInput {
  amount: DecimalAmount; // amount of foreign currency
  currency: string; // validated here, because it may come from user-controlled callback data
  source: RateSource;
  side: RateSide;
  snapshot: ExchangeSnapshot;
}

export interface CalculationResult {
  currency: CurrencyCode;
  source: RateSource;
  side: RateSide;
  amount: DecimalAmount;
  rate: DecimalAmount; // NEW SYP per 1 unit of the currency, exactly as published
  newSyp: DecimalAmount; // rounded to 2 decimals (qirsh)
  oldSyp: DecimalAmount; // rounded to whole old pounds
  rateTimestampUtc: string | null;
}

export type CalculationOutcome =
  | { ok: true; value: CalculationResult }
  | { ok: false; error: "unsupported_currency" | "rate_unavailable" };

// foreign currency -> Syrian pounds. Rates are NEW pounds; old pounds = new x 100 (derived only here).
export function calculateToSyp(input: CalculationInput): CalculationOutcome {
  const { amount, currency, source, side, snapshot } = input;

  if (!isCurrencyCode(currency)) return { ok: false, error: "unsupported_currency" };

  const quote = snapshot.rates[source][currency];
  const rateNumber = quote?.[side] ?? null;
  const rate = rateNumber === null ? null : decimalFromNumber(rateNumber);
  if (!quote || !rate || rateNumber === 0) return { ok: false, error: "rate_unavailable" };

  const exact = multiplyDecimals(amount, rate);

  return {
    ok: true,
    value: {
      currency,
      source,
      side,
      amount,
      rate,
      newSyp: roundDecimal(exact, 2),
      oldSyp: roundDecimal(convertAmount(exact, "newToOld"), 0),
      rateTimestampUtc: quote.timestampUtc,
    },
  };
}