import type { RatesCache } from "./exchange.cache";
import {
  ExchangeApiError,
  RatesUnavailableError,
  type ExchangeSnapshot,
  type SnapshotResult,
} from "./exchange.types";

export const RATES_TTL_MS = 5 * 60_000; // data younger than this is "fresh"
export const RATES_MAX_STALE_MS = 6 * 60 * 60_000; // older than this is never shown
const MIN_RETRY_MS = 60_000; // never hit the API again sooner than this after a failure
const MIN_FORCE_AGE_MS = 60_000; // forceRefresh is ignored if the cache is younger than this
const MAX_RETRY_MS = 10 * 60_000;

export interface ExchangeServiceDeps {
  cache: RatesCache;
  fetchRates: (nowMs: number) => Promise<ExchangeSnapshot>;
  now?: () => number;
}

export class ExchangeService {
  private readonly now: () => number;

  constructor(private readonly deps: ExchangeServiceDeps) {
    this.now = deps.now ?? Date.now;
  }

  // Order of preference: fresh cache -> live API -> stale cache (flagged) -> error.
  async getRates(options: { forceRefresh?: boolean } = {}): Promise<SnapshotResult> {
    const { cache, fetchRates } = this.deps;
    const nowMs = this.now();

    const cached = await cache.readSnapshot();
    const age = cached ? nowMs - cached.fetchedAtMs : Number.POSITIVE_INFINITY;

    const forced = options.forceRefresh === true && age >= MIN_FORCE_AGE_MS;
    if (cached && age < RATES_TTL_MS && !forced) {
      return { snapshot: cached, freshness: "fresh" };
    }

    const retryAfterMs = await cache.readRetryAfter();
    if (nowMs >= retryAfterMs) {
      try {
        const snapshot = await fetchRates(nowMs);
        await cache.writeSnapshot(snapshot, nowMs);
        return { snapshot, freshness: "fresh" };
      } catch (error) {
        await cache.writeRetryAfter(nowMs + backoffMs(error), nowMs);
      }
    }

    // The API failed (or we are backing off). Use what we have, but be honest about it.
    if (cached && age < RATES_TTL_MS) return { snapshot: cached, freshness: "fresh" };
    if (cached && age <= RATES_MAX_STALE_MS) return { snapshot: cached, freshness: "stale" };

    throw new RatesUnavailableError();
  }
}

function backoffMs(error: unknown): number {
  const requested =
    error instanceof ExchangeApiError && error.retryAfterSeconds !== undefined
      ? error.retryAfterSeconds * 1000
      : MIN_RETRY_MS;
  return Math.min(Math.max(requested, MIN_RETRY_MS), MAX_RETRY_MS);
}