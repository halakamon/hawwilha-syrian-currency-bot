import { afterEach, describe, expect, it, vi } from "vitest";
import worker from "../src/worker";
import type { Env } from "../src/env";
import { createTestDb } from "./helpers/db";

afterEach(() => vi.restoreAllMocks());

async function runScheduled(env: Env): Promise<void> {
  const pending: Promise<unknown>[] = [];
  await worker.scheduled({ cron: "*/5 * * * *", scheduledTime: Date.now() }, env, {
    waitUntil: (promise) => void pending.push(promise),
  });
  await Promise.all(pending);
}

describe("worker", () => {
  it("answers a browser visit (GET)", async () => {
    const response = await worker.fetch(new Request("https://example.test/"), {});
    expect(await response.text()).toContain("running");
  });

  it("refuses webhook calls when it is not configured", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const response = await worker.fetch(new Request("https://example.test/", { method: "POST", body: "{}" }), {});
    expect(response.status).toBe(500);
  });

  it("scheduled() does not throw when it is not configured", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    await expect(runScheduled({})).resolves.toBeUndefined();
    expect(error).toHaveBeenCalled();
  });

  it("scheduled() runs a check against the database (no alerts = no work)", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => undefined);
    await runScheduled({ BOT_TOKEN: "123456:TEST", WEBHOOK_SECRET: "secret-secret-secret", DB: createTestDb() });
    expect(log).toHaveBeenCalledWith("alerts check:", expect.stringContaining('"status":"no_alerts"'));
  });

  it("exposes both fetch() and scheduled()", () => {
    expect(typeof worker.fetch).toBe("function");
    expect(typeof worker.scheduled).toBe("function");
  });
});