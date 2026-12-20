// Test-only data. These numbers are invented for the tests and never used by the bot itself.
export const SAMPLE_API_RESPONSE = {
  timestampUtc: "2026-12-19T12:00:00Z",
  cbsRates: [
    {
      currency: "USD",
      buy: 134,
      sell: 135,
      mid: 134.5,
      timestampUtc: "2026-12-18T02:38:33Z",
      isManualOverride: false,
      isCalculated: false,
    },
  ],
  marketRates: [
    { currency: "USD", buy: 146.5, sell: 147, mid: 146.75, timestampUtc: "2026-12-19T11:11:13Z", isCalculated: false },
    { currency: "EUR", buy: 168.3, sell: 170.2, mid: 169.25, timestampUtc: "2026-12-19T11:14:17Z", isCalculated: false },
    { currency: "AED", buy: 39.9, sell: 40.123456, mid: 40.011728, timestampUtc: "2026-12-19T11:14:17Z", isCalculated: true },
    { currency: "SAR", buy: 39, sell: 39.2, mid: 39.1, timestampUtc: "2026-12-19T11:14:17Z", isCalculated: true },
    { currency: "TRY", buy: 3.4, sell: 3.5, mid: 3.45, timestampUtc: "2026-12-19T11:14:17Z" },
  ],
  effectiveRates: [],
  disclaimer: "test",
};

export function jsonResponse(body: unknown, init: ResponseInit = {}): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "content-type": "application/json" },
    ...init,
  });
}