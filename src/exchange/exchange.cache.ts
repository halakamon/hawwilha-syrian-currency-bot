import type { D1DatabaseLike } from "../storage/database";
import { isRecord } from "../utils/validation";
import { parseLatestRatesResponse } from "./exchange.api";
import type { ExchangeSnapshot } from "./exchange.types";

const SNAPSHOT_KEY = "rates:latest";
const RETRY_AFTER_KEY = "rates:retry_after";

// Why D1 and not the Workers Cache API?
//  - The Cache API does not work on *.workers.dev domains (our current URL),
//  - and its contents are per data centre, so the webhook and the cron job could see different data.
// D1 is shared, consistent, and also gives us the "last known rates" fallback for free.
export class RatesCache {
  constructor(private readonly db: D1DatabaseLike) {}

  private async read(key: string): Promise<string | null> {
    const row = await this.db
      .prepare("SELECT value FROM cache_entries WHERE key = ?")
      .bind(key)
      .first<{ value: string }>();
    return row?.value ?? null;
  }

  private async write(key: string, value: string, nowMs: number): Promise<void> {
    await this.db
      .prepare(
        `INSERT INTO cache_entries (key, value, updated_at) VALUES (?, ?, ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
      )
      .bind(key, value, nowMs)
      .run();
  }

  async readSnapshot(): Promise<ExchangeSnapshot | null> {
    const raw = await this.read(SNAPSHOT_KEY);
    if (raw === null) return null;

    try {
      const stored: unknown = JSON.parse(raw);
      if (!isRecord(stored) || typeof stored.fetchedAtMs !== "number") return null;
      // Re-validate through the same parser as live data, so a corrupted cache is simply a miss.
      return parseLatestRatesResponse(
        {
          timestampUtc: stored.apiTimestampUtc,
          cbsRates: toList(stored.rates, "CBS"),
          marketRates: toList(stored.rates, "MARKET"),
        },
        stored.fetchedAtMs,
      );
    } catch {
      return null;
    }
  }

  async writeSnapshot(snapshot: ExchangeSnapshot, nowMs: number): Promise<void> {
    await this.write(SNAPSHOT_KEY, JSON.stringify(snapshot), nowMs);
    await this.write(RETRY_AFTER_KEY, "0", nowMs);
  }

  async readRetryAfter(): Promise<number> {
    const raw = await this.read(RETRY_AFTER_KEY);
    const value = raw === null ? 0 : Number(raw);
    return Number.isFinite(value) ? value : 0;
  }

  async writeRetryAfter(retryAfterMs: number, nowMs: number): Promise<void> {
    await this.write(RETRY_AFTER_KEY, String(retryAfterMs), nowMs);
  }
}

// Converts our stored { CBS: { USD: quote } } shape back into the API's list shape.
function toList(rates: unknown, source: "CBS" | "MARKET"): unknown[] {
  if (!isRecord(rates)) return [];
  const bySource = rates[source];
  if (!isRecord(bySource)) return [];
  return Object.entries(bySource).map(([currency, quote]) => ({
    currency,
    ...(isRecord(quote) ? quote : {}),
  }));
}