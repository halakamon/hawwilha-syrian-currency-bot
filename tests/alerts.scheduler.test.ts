import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  MAX_NOTIFICATIONS_PER_RUN,
  NotifyError,
  runAlertCheck,
  type Notifier,
} from "../src/alerts/alerts.scheduler";
import type { AlertsService } from "../src/alerts/alerts.service";
import type { NewAlert } from "../src/alerts/alerts.types";
import { RATES_TTL_MS } from "../src/exchange/exchange.service";
import { createServices, type Services } from "../src/services";
import type { LocalD1 } from "../src/storage/sqlite-adapter";
import { SAMPLE_API_RESPONSE, jsonResponse } from "./helpers/fixtures";
import { createTestDb } from "./helpers/db";

// Sample prices: USD market buy 146.5 / sell 147 / mid 146.75, USD official buy 134 / sell 135.
const base: NewAlert = {
  telegramUserId: 1,
  chatId: 1,
  currency: "USD",
  source: "MARKET",
  rateType: "sell",
  condition: "gte",
  targetValue: 140,
};

describe("runAlertCheck", () => {
  let db: LocalD1;
  let clock: number;
  let services: Services;
  let fetchMock: ReturnType<typeof vi.fn<typeof fetch>>;
  let sent: { chatId: number; text: string }[];
  let failures: Map<number, NotifyError>;
  let notifier: Notifier;

  const run = () => runAlertCheck({ alerts: services.alerts, exchange: services.exchange, notifier });

  async function add(patch: Partial<NewAlert> = {}) {
    const result = await services.alerts.create({ ...base, ...patch });
    if (!result.ok) throw new Error("setup failed");
    return result.alert;
  }

  beforeEach(() => {
    db = createTestDb();
    clock = Date.parse("2026-12-20T10:00:00Z");
    fetchMock = vi.fn<typeof fetch>(async () => jsonResponse(SAMPLE_API_RESPONSE));
    services = createServices({ db, fetchFn: fetchMock, now: () => clock });
    sent = [];
    failures = new Map();
    notifier = {
      async send(chatId, text) {
        const failure = failures.get(chatId);
        if (failure) throw failure;
        sent.push({ chatId, text });
      },
    };
  });

  it("notifies only the alerts whose condition is met", async () => {
    await add({ chatId: 1, telegramUserId: 1 }); // sell 147 >= 140 -> match
    await add({ chatId: 2, telegramUserId: 2, targetValue: 150 }); // 147 >= 150 -> no
    await add({ chatId: 3, telegramUserId: 3, rateType: "buy", condition: "lte", targetValue: 150 }); // 146.5 <= 150 -> match
    await add({ chatId: 4, telegramUserId: 4, source: "CBS", condition: "lte", targetValue: 135 }); // 135 <= 135 -> match (equality)
    await add({ chatId: 5, telegramUserId: 5, rateType: "mid", condition: "gte", targetValue: 146.75 }); // equality -> match

    const summary = await run();

    expect(summary).toMatchObject({ status: "ok", checked: 5, matched: 4, sent: 4, failed: 0 });
    expect(sent.map((message) => message.chatId).sort()).toEqual([1, 3, 4, 5]);
  });

  it("fetches the rates only once per run, however many alerts exist", async () => {
    for (let user = 1; user <= 6; user += 1) await add({ telegramUserId: user, chatId: user });
    await run();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("never sends the same alert twice", async () => {
    await add();
    await run();
    await run();
    clock += RATES_TTL_MS + 1;
    await run();

    expect(sent).toHaveLength(1);
    expect((await services.alerts.list(1))[0]).toMatchObject({ status: "triggered", triggeredValue: 147 });
  });

  it("writes the real price and a clear message", async () => {
    await add({ targetValue: 140 });
    await run();

    expect(sent[0]?.text).toContain("تنبيه سعر");
    expect(sent[0]?.text).toContain("147 ل.س (14,700 قديمة)");
    expect(sent[0]?.text).toContain("أكبر من أو يساوي");
    expect(sent[0]?.text).toContain("لن يتكرر");
  });

  it("skips paused and deleted alerts", async () => {
    const paused = await add({ telegramUserId: 1, chatId: 1 });
    const deleted = await add({ telegramUserId: 2, chatId: 2 });
    await add({ telegramUserId: 3, chatId: 3 });
    await services.alerts.pause(1, paused.id);
    await services.alerts.remove(2, deleted.id);

    await run();
    expect(sent.map((message) => message.chatId)).toEqual([3]);
  });

  it("can fire again after the user re-activates a triggered alert", async () => {
    const alert = await add();
    await run();
    expect(sent).toHaveLength(1);

    await services.alerts.resume(1, alert.id);
    clock += RATES_TTL_MS + 1;
    await run();
    expect(sent).toHaveLength(2);
  });

  it("skips prices the source does not publish (official EUR)", async () => {
    await add({ currency: "EUR", source: "CBS", targetValue: 1 });
    const summary = await run();

    expect(summary).toMatchObject({ status: "ok", matched: 0, sent: 0 });
    expect(sent).toHaveLength(0);
  });

  it("does not call the API when there are no active alerts", async () => {
    const summary = await run();
    expect(summary.status).toBe("no_alerts");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("limits the notifications per run and finishes the rest on the next run", async () => {
    for (let user = 1; user <= MAX_NOTIFICATIONS_PER_RUN + 5; user += 1) {
      await add({ telegramUserId: user, chatId: user });
    }

    const first = await run();
    expect(first).toMatchObject({ sent: MAX_NOTIFICATIONS_PER_RUN, deferred: 5 });

    const second = await run();
    expect(second).toMatchObject({ sent: 5, deferred: 0 });
    expect(new Set(sent.map((message) => message.chatId)).size).toBe(MAX_NOTIFICATIONS_PER_RUN + 5);
  });

  it("keeps going when sending to one user fails, and retries temporary failures", async () => {
    await add({ telegramUserId: 1, chatId: 1 });
    const flaky = await add({ telegramUserId: 2, chatId: 2 });
    await add({ telegramUserId: 3, chatId: 3 });
    failures.set(2, new NotifyError("Telegram error 500", false));

    const first = await run();
    expect(first).toMatchObject({ sent: 2, failed: 1 });
    expect((await services.alerts.get(2, flaky.id))?.status).toBe("active"); // given back

    failures.clear();
    const second = await run();
    expect(second).toMatchObject({ sent: 1, failed: 0 });
    expect(sent.map((message) => message.chatId).sort()).toEqual([1, 2, 3]);
  });

  it("does not retry forever when the user blocked the bot", async () => {
    const blocked = await add();
    failures.set(1, new NotifyError("Telegram error 403", true));

    expect(await run()).toMatchObject({ sent: 0, failed: 1 });
    expect((await services.alerts.get(1, blocked.id))?.status).toBe("triggered");

    failures.clear();
    clock += RATES_TTL_MS + 1;
    expect(await run()).toMatchObject({ status: "no_alerts" });
    expect(sent).toHaveLength(0);
  });

  it("treats unexpected sending errors as temporary", async () => {
    const alert = await add();
    notifier = {
      async send() {
        throw new Error("boom");
      },
    };
    await run();
    expect((await services.alerts.get(1, alert.id))?.status).toBe("active");
  });

  it("does nothing, and invents nothing, when the API is down and nothing is cached", async () => {
    fetchMock.mockImplementation(async () => new Response("down", { status: 503 }));
    const alert = await add();

    const summary = await run();
    expect(summary).toMatchObject({ status: "rates_unavailable", sent: 0 });
    expect(sent).toHaveLength(0);
    expect((await services.alerts.get(1, alert.id))?.status).toBe("active");
  });

  it("does not fire alerts from stale data", async () => {
    await add({ targetValue: 500 }); // no match on first run, just fills the cache
    await run();

    await add({ telegramUserId: 2, chatId: 2 }); // would match 147
    clock += RATES_TTL_MS + 1;
    fetchMock.mockImplementation(async () => new Response("down", { status: 503 }));

    const summary = await run();
    expect(summary.status).toBe("stale_rates");
    expect(sent).toHaveLength(0);
  });

  it("survives a database failure", async () => {
    const brokenAlerts = {
      listActive: async () => {
        throw new Error("D1 is down");
      },
    } as unknown as AlertsService;

    const summary = await runAlertCheck({ alerts: brokenAlerts, exchange: services.exchange, notifier });
    expect(summary.status).toBe("db_error");
    expect(sent).toHaveLength(0);
  });

  it("does not notify when another run already claimed the alert", async () => {
    const alert = await add();
    const racing = {
      listActive: services.alerts.listActive.bind(services.alerts),
      claimTrigger: async () => null,
      revertTrigger: async () => false,
    } as unknown as AlertsService;

    const summary = await runAlertCheck({ alerts: racing, exchange: services.exchange, notifier });
    expect(summary).toMatchObject({ matched: 1, sent: 0 });
    expect(sent).toHaveLength(0);
    expect((await services.alerts.get(1, alert.id))?.status).toBe("active");
  });
});