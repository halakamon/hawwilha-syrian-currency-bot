import { isRecord, readRate, readString } from "../utils/validation";
import {
  ExchangeApiError,
  SUPPORTED_CURRENCIES,
  isCurrencyCode,
  type ExchangeSnapshot,
  type RateQuote,
  type RatesBySource,
} from "./exchange.types";

const DEFAULT_BASE_URL = "https://lirascope.syria-cloud.sy/api/v1";
const DEFAULT_TIMEOUT_MS = 8_000;
// LiraScope's firewall blocks some default library user agents, so we always identify ourselves.
const DEFAULT_USER_AGENT = "Hawwilha-TelegramBot/1.0 (Cloudflare Workers)";

export interface ExchangeApiOptions {
  fetchFn?: typeof fetch;
  baseUrl?: string;
  apiKey?: string;
  apiSecret?: string;
  timeoutMs?: number;
  userAgent?: string;
}

function parseQuote(value: unknown): { currency: string; quote: RateQuote } | null {
  if (!isRecord(value)) return null;

  const currency = readString(value.currency)?.toUpperCase();
  if (!currency) return null;

  const quote: RateQuote = {
    buy: readRate(value.buy),
    sell: readRate(value.sell),
    mid: readRate(value.mid),
    timestampUtc: readString(value.timestampUtc),
    isCalculated: value.isCalculated === true,
  };

  // A quote with no usable number at all is useless.
  if (quote.buy === null && quote.sell === null && quote.mid === null) return null;

  return { currency, quote };
}

function parseSide(list: unknown): RatesBySource["CBS"] {
  const result: RatesBySource["CBS"] = {};
  if (!Array.isArray(list)) return result;

  for (const item of list) {
    const parsed = parseQuote(item);
    if (!parsed || !isCurrencyCode(parsed.currency)) continue;
    // If the API ever repeats a currency, keep the first entry.
    if (result[parsed.currency] === undefined) result[parsed.currency] = parsed.quote;
  }
  return result;
}

// Validates the /rates/latest response and keeps only the currencies we support.
export function parseLatestRatesResponse(json: unknown, fetchedAtMs: number): ExchangeSnapshot {
  if (!isRecord(json)) {
    throw new ExchangeApiError("invalid_response", "Response is not a JSON object");
  }

  const apiTimestampUtc = readString(json.timestampUtc);
  if (!apiTimestampUtc || Number.isNaN(new Date(apiTimestampUtc).getTime())) {
    throw new ExchangeApiError("invalid_response", "Response has no valid timestampUtc");
  }

  const rates: RatesBySource = {
    CBS: parseSide(json.cbsRates),
    MARKET: parseSide(json.marketRates),
  };

  const hasAnyRate = SUPPORTED_CURRENCIES.some(
    (code) => rates.CBS[code] !== undefined || rates.MARKET[code] !== undefined,
  );
  if (!hasAnyRate) {
    throw new ExchangeApiError("invalid_response", "Response contains none of the supported currencies");
  }

  return { fetchedAtMs, apiTimestampUtc, rates };
}

function readRetryAfter(response: Response): number | undefined {
  const raw = response.headers.get("Retry-After");
  const seconds = raw === null ? Number.NaN : Number(raw);
  return Number.isFinite(seconds) && seconds >= 0 ? seconds : undefined;
}

export async function fetchLatestRates(
  options: ExchangeApiOptions = {},
  nowMs: number = Date.now(),
): Promise<ExchangeSnapshot> {
  // Wrapped so that `fetch` is always called as a plain global (Workers reject detached calls).
  const doFetch: typeof fetch = options.fetchFn ?? ((input, init) => fetch(input, init));

  const hasKey = Boolean(options.apiKey && options.apiSecret);
  const base = options.baseUrl ?? DEFAULT_BASE_URL;
  // With an API key LiraScope uses the /client twin of the same endpoint.
  const url = `${base}${hasKey ? "/client" : ""}/rates/latest?currencies=${SUPPORTED_CURRENCIES.join(",")}`;

  const headers: Record<string, string> = {
    Accept: "application/json",
    "User-Agent": options.userAgent ?? DEFAULT_USER_AGENT,
  };
  if (hasKey) {
    headers["X-Api-Key"] = options.apiKey as string;
    headers["X-Api-Secret"] = options.apiSecret as string;
  }

  let response: Response;
  try {
    response = await doFetch(url, {
      headers,
      signal: AbortSignal.timeout(options.timeoutMs ?? DEFAULT_TIMEOUT_MS),
    });
  } catch (error) {
    const isTimeout = error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");
    throw new ExchangeApiError(isTimeout ? "timeout" : "network", isTimeout ? "Request timed out" : "Network error");
  }

  if (!response.ok) {
    const retryAfterSeconds = readRetryAfter(response);
    throw new ExchangeApiError("http", `HTTP ${response.status}`, {
      status: response.status,
      ...(retryAfterSeconds !== undefined ? { retryAfterSeconds } : {}),
    });
  }

  let json: unknown;
  try {
    json = await response.json();
  } catch {
    throw new ExchangeApiError("invalid_response", "Response is not valid JSON");
  }

  return parseLatestRatesResponse(json, nowMs);
}