import { describe, expect, it, vi } from "vitest";
import { fetchLatestRates, parseLatestRatesResponse } from "../src/exchange/exchange.api";
import { ExchangeApiError } from "../src/exchange/exchange.types";
import { SAMPLE_API_RESPONSE, jsonResponse } from "./helpers/fixtures";

const NOW = Date.parse("2026-12-19T12:01:00Z");

async function errorOf(promise: Promise<unknown>): Promise<ExchangeApiError> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof ExchangeApiError) return error;
    throw error;
  }
  throw new Error("expected the promise to reject");
}

describe("parseLatestRatesResponse", () => {
  it("keeps the supported currencies and both price sources", () => {
    const snapshot = parseLatestRatesResponse(SAMPLE_API_RESPONSE, NOW);

    expect(snapshot.apiTimestampUtc).toBe("2026-12-19T12:00:00Z");
    expect(snapshot.fetchedAtMs).toBe(NOW);
    expect(snapshot.rates.CBS.USD).toMatchObject({ buy: 134, sell: 135, mid: 134.5 });
    expect(snapshot.rates.MARKET.EUR).toMatchObject({ buy: 168.3, sell: 170.2 });
    expect(snapshot.rates.MARKET.AED?.isCalculated).toBe(true);
  });

  it("ignores currencies the bot does not support", () => {
    const snapshot = parseLatestRatesResponse(SAMPLE_API_RESPONSE, NOW);
    expect(Object.keys(snapshot.rates.MARKET).sort()).toEqual(["AED", "EUR", "SAR", "USD"]);
  });

  it("does not invent a rate for a missing official currency", () => {
    const snapshot = parseLatestRatesResponse(SAMPLE_API_RESPONSE, NOW);
    expect(snapshot.rates.CBS.EUR).toBeUndefined();
  });

  it("drops entries without usable numbers", () => {
    const snapshot = parseLatestRatesResponse(
      {
        ...SAMPLE_API_RESPONSE,
        marketRates: [
          { currency: "USD", buy: Number.NaN, sell: -5, mid: "x" },
          { currency: "EUR", buy: null, sell: 170, mid: null },
        ],
      },
      NOW,
    );
    expect(snapshot.rates.MARKET.USD).toBeUndefined();
    expect(snapshot.rates.MARKET.EUR).toMatchObject({ buy: null, sell: 170 });
  });

  it("works when only one source is present", () => {
    const snapshot = parseLatestRatesResponse({ ...SAMPLE_API_RESPONSE, cbsRates: undefined }, NOW);
    expect(snapshot.rates.CBS).toEqual({});
    expect(snapshot.rates.MARKET.USD).toBeDefined();
  });

  it.each([
    ["not an object", "oops"],
    ["null", null],
    ["no timestamp", { cbsRates: [], marketRates: [{ currency: "USD", sell: 1 }] }],
    ["bad timestamp", { timestampUtc: "yesterday", marketRates: [{ currency: "USD", sell: 1 }] }],
    ["no supported currency", { timestampUtc: "2026-12-19T12:00:00Z", cbsRates: [], marketRates: [] }],
  ])("rejects %s", (_name, body) => {
    expect(() => parseLatestRatesResponse(body, NOW)).toThrowError(ExchangeApiError);
  });
});

describe("fetchLatestRates", () => {
  it("sends a User-Agent and asks for the four currencies", async () => {
    const fetchFn = vi.fn<typeof fetch>(async () => jsonResponse(SAMPLE_API_RESPONSE));
    await fetchLatestRates({ fetchFn }, NOW);

    const [url, init] = fetchFn.mock.calls[0] ?? [];
    expect(String(url)).toBe(
      "https://lirascope.syria-cloud.sy/api/v1/rates/latest?currencies=USD,EUR,AED,SAR",
    );
    const headers = init?.headers as Record<string, string>;
    expect(headers["User-Agent"]).toContain("Hawwilha");
    expect(headers["X-Api-Key"]).toBeUndefined();
  });

  it("uses the /client endpoint and key headers when an API key is configured", async () => {
    const fetchFn = vi.fn<typeof fetch>(async () => jsonResponse(SAMPLE_API_RESPONSE));
    await fetchLatestRates({ fetchFn, apiKey: "pub", apiSecret: "prv" }, NOW);

    const [url, init] = fetchFn.mock.calls[0] ?? [];
    expect(String(url)).toContain("/api/v1/client/rates/latest");
    const headers = init?.headers as Record<string, string>;
    expect(headers["X-Api-Key"]).toBe("pub");
    expect(headers["X-Api-Secret"]).toBe("prv");
  });

  it("reports 429 with Retry-After", async () => {
    const fetchFn = vi.fn<typeof fetch>(
      async () => new Response("slow down", { status: 429, headers: { "Retry-After": "42" } }),
    );
    const error = await errorOf(fetchLatestRates({ fetchFn }, NOW));
    expect(error).toMatchObject({ kind: "http", status: 429, retryAfterSeconds: 42 });
  });

  it("reports 503", async () => {
    const fetchFn = vi.fn<typeof fetch>(async () => new Response("down", { status: 503 }));
    const error = await errorOf(fetchLatestRates({ fetchFn }, NOW));
    expect(error).toMatchObject({ kind: "http", status: 503 });
  });

  it("reports network failures and timeouts", async () => {
    const network = await errorOf(
      fetchLatestRates({ fetchFn: vi.fn<typeof fetch>(async () => Promise.reject(new TypeError("fetch failed"))) }, NOW),
    );
    expect(network.kind).toBe("network");

    const timeout = new DOMException("timed out", "TimeoutError");
    const timedOut = await errorOf(
      fetchLatestRates({ fetchFn: vi.fn<typeof fetch>(async () => Promise.reject(timeout)) }, NOW),
    );
    expect(timedOut.kind).toBe("timeout");
  });

  it("rejects a body that is not JSON", async () => {
    const fetchFn = vi.fn<typeof fetch>(async () => new Response("<html>", { status: 200 }));
    const error = await errorOf(fetchLatestRates({ fetchFn }, NOW));
    expect(error.kind).toBe("invalid_response");
  });
});