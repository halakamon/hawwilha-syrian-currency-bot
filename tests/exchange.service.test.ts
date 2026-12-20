import { beforeEach, describe, expect, it, vi } from "vitest";
import { RatesCache } from "../src/exchange/exchange.cache";
import { parseLatestRatesResponse } from "../src/exchange/exchange.api";
import { RATES_MAX_STALE_MS, RATES_TTL_MS, ExchangeService } from "../src/exchange/exchange.service";
import { ExchangeApiError, RatesUnavailableError } from "../src/exchange/exchange.types";
import type { LocalD1 } from "../src/storage/sqlite-adapter";
import { SAMPLE_API_RESPONSE } from "./helpers/fixtures";
import { createTestDb } from "./helpers/db";

const START = Date.parse("2026-12-19T12:00:00Z");

describe("ExchangeService", () => {
  let db: LocalD1;
  let clock: number;
  let fetchRates: ReturnType<typeof vi.fn<(nowMs: number) => Promise<ReturnType<typeof parseLatestRatesResponse>>>>;
  let service: ExchangeService;

  beforeEach(() => {
    db = createTestDb();
    clock = START;
    fetchRates = vi.fn(async (nowMs: number) => parseLatestRatesResponse(SAMPLE_API_RESPONSE, nowMs));
    service = new ExchangeService({ cache: new RatesCache(db), fetchRates, now: () => clock });
  });

  it("fetches on a cold cache and returns fresh data", async () => {
    const result = await service.getRates();
    expect(result.freshness).toBe("fresh");
    expect(fetchRates).toHaveBeenCalledTimes(1);
  });

  it("serves from the cache within the TTL without calling the API", async () => {
    await service.getRates();
    clock += RATES_TTL_MS - 1;
    const result = await service.getRates();

    expect(result.freshness).toBe("fresh");
    expect(result.snapshot.rates.MARKET.USD?.sell).toBe(147);
    expect(fetchRates).toHaveBeenCalledTimes(1);
  });

  it("refreshes once the TTL has passed", async () => {
    await service.getRates();
    clock += RATES_TTL_MS + 1;
    await service.getRates();
    expect(fetchRates).toHaveBeenCalledTimes(2);
  });

  it("falls back to stale data when the API fails, and says so", async () => {
    await service.getRates();
    clock += RATES_TTL_MS + 1;
    fetchRates.mockRejectedValue(new ExchangeApiError("network", "down"));

    const result = await service.getRates();
    expect(result.freshness).toBe("stale");
    expect(result.snapshot.rates.MARKET.USD?.sell).toBe(147);
  });

  it("does not hammer the API after a failure (back-off)", async () => {
    await service.getRates();
    clock += RATES_TTL_MS + 1;
    fetchRates.mockRejectedValue(new ExchangeApiError("http", "HTTP 503", { status: 503 }));

    await service.getRates(); // attempt 1 fails
    clock += 30_000;
    await service.getRates(); // inside the back-off window: no new call
    expect(fetchRates).toHaveBeenCalledTimes(2);

    clock += 31_000;
    await service.getRates(); // back-off over: tries again
    expect(fetchRates).toHaveBeenCalledTimes(3);
  });

  it("honours Retry-After from the API", async () => {
    await service.getRates();
    clock += RATES_TTL_MS + 1;
    fetchRates.mockRejectedValue(
      new ExchangeApiError("http", "HTTP 429", { status: 429, retryAfterSeconds: 300 }),
    );

    await service.getRates();
    clock += 200_000;
    await service.getRates();
    expect(fetchRates).toHaveBeenCalledTimes(2); // still waiting
    clock += 101_000;
    await service.getRates();
    expect(fetchRates).toHaveBeenCalledTimes(3);
  });

  it("throws when the API fails and there is nothing cached", async () => {
    fetchRates.mockRejectedValue(new ExchangeApiError("timeout", "slow"));
    await expect(service.getRates()).rejects.toBeInstanceOf(RatesUnavailableError);
  });

  it("never serves data older than the maximum stale age", async () => {
    await service.getRates();
    clock += RATES_MAX_STALE_MS + 1;
    fetchRates.mockRejectedValue(new ExchangeApiError("network", "down"));
    await expect(service.getRates()).rejects.toBeInstanceOf(RatesUnavailableError);
  });

  it("treats a corrupted cache as a miss", async () => {
    await db
      .prepare("INSERT INTO cache_entries (key, value, updated_at) VALUES (?, ?, ?)")
      .bind("rates:latest", "{not json", START)
      .run();

    const result = await service.getRates();
    expect(result.freshness).toBe("fresh");
    expect(fetchRates).toHaveBeenCalledTimes(1);
  });

  it("ignores forceRefresh when the cache is younger than a minute", async () => {
    await service.getRates();
    clock += 30_000;
    await service.getRates({ forceRefresh: true });
    expect(fetchRates).toHaveBeenCalledTimes(1);

    clock += 31_000;
    await service.getRates({ forceRefresh: true });
    expect(fetchRates).toHaveBeenCalledTimes(2);
  });
});