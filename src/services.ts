import { RatesCache } from "./exchange/exchange.cache";
import { fetchLatestRates } from "./exchange/exchange.api";
import { ExchangeService } from "./exchange/exchange.service";
import type { D1DatabaseLike } from "./storage/database";

export interface Services {
  exchange: ExchangeService;
}

export interface ServicesConfig {
  db: D1DatabaseLike;
  apiKey?: string | undefined;
  apiSecret?: string | undefined;
  fetchFn?: typeof fetch;
  now?: () => number;
}

// The one place where the pieces are wired together.
export function createServices(config: ServicesConfig): Services {
  const exchange = new ExchangeService({
    cache: new RatesCache(config.db),
    fetchRates: (nowMs) =>
      fetchLatestRates(
        {
          ...(config.fetchFn ? { fetchFn: config.fetchFn } : {}),
          ...(config.apiKey ? { apiKey: config.apiKey } : {}),
          ...(config.apiSecret ? { apiSecret: config.apiSecret } : {}),
        },
        nowMs,
      ),
    ...(config.now ? { now: config.now } : {}),
  });

  return { exchange };
}