export const SUPPORTED_CURRENCIES = ["USD", "EUR", "AED", "SAR"] as const;
export type CurrencyCode = (typeof SUPPORTED_CURRENCIES)[number];

// CBS = official Central Bank of Syria rate, MARKET = parallel market (LiraScope field names).
export const RATE_SOURCES = ["CBS", "MARKET"] as const;
export type RateSource = (typeof RATE_SOURCES)[number];

export const RATE_SIDES = ["buy", "sell"] as const;
export type RateSide = (typeof RATE_SIDES)[number];

export function isCurrencyCode(value: string): value is CurrencyCode {
  return (SUPPORTED_CURRENCIES as readonly string[]).includes(value);
}

export function isRateSource(value: string): value is RateSource {
  return (RATE_SOURCES as readonly string[]).includes(value);
}

export function isRateSide(value: string): value is RateSide {
  return (RATE_SIDES as readonly string[]).includes(value);
}

// All prices are NEW Syrian pounds per ONE unit of the foreign currency (LiraScope convention).
export interface RateQuote {
  buy: number | null;
  sell: number | null;
  mid: number | null;
  timestampUtc: string | null;
  isCalculated: boolean;
}

export type RatesBySource = Record<RateSource, Partial<Record<CurrencyCode, RateQuote>>>;

export interface ExchangeSnapshot {
  fetchedAtMs: number; // when WE downloaded it
  apiTimestampUtc: string; // timestampUtc reported by the API
  rates: RatesBySource;
}

export type Freshness = "fresh" | "stale";

export interface SnapshotResult {
  snapshot: ExchangeSnapshot;
  freshness: Freshness;
}

export type ExchangeApiErrorKind = "network" | "timeout" | "http" | "invalid_response";

export class ExchangeApiError extends Error {
  readonly kind: ExchangeApiErrorKind;
  readonly status: number | undefined;
  readonly retryAfterSeconds: number | undefined;

  constructor(
    kind: ExchangeApiErrorKind,
    message: string,
    details: { status?: number; retryAfterSeconds?: number } = {},
  ) {
    super(message);
    this.name = "ExchangeApiError";
    this.kind = kind;
    this.status = details.status;
    this.retryAfterSeconds = details.retryAfterSeconds;
  }
}

// Thrown when we have neither fresh data nor usable cached data.
export class RatesUnavailableError extends Error {
  constructor(message = "Exchange rates are currently unavailable") {
    super(message);
    this.name = "RatesUnavailableError";
  }
}