import { beforeEach, describe, expect, it } from "vitest";
import { AlertsRepository } from "../src/alerts/alerts.repository";
import {
  AlertsService,
  TARGET_SANITY_FACTOR,
  checkTargetAgainstCurrent,
} from "../src/alerts/alerts.service";
import { MAX_ALERTS_PER_USER, MAX_TARGET_VALUE, isConditionMet, type NewAlert } from "../src/alerts/alerts.types";
import { createTestDb } from "./helpers/db";

const base: NewAlert = {
  telegramUserId: 1,
  chatId: 1,
  currency: "USD",
  source: "MARKET",
  rateType: "sell",
  condition: "gte",
  targetValue: 150,
};

describe("isConditionMet", () => {
  it("handles >= with equality", () => {
    expect(isConditionMet("gte", 150, 150)).toBe(true);
    expect(isConditionMet("gte", 150.01, 150)).toBe(true);
    expect(isConditionMet("gte", 149.99, 150)).toBe(false);
  });

  it("handles <= with equality", () => {
    expect(isConditionMet("lte", 150, 150)).toBe(true);
    expect(isConditionMet("lte", 149.99, 150)).toBe(true);
    expect(isConditionMet("lte", 150.01, 150)).toBe(false);
  });
});

describe("checkTargetAgainstCurrent", () => {
  it("accepts targets near the current price", () => {
    expect(checkTargetAgainstCurrent(150, 147)).toEqual({ ok: true });
    expect(checkTargetAgainstCurrent(100, 147)).toEqual({ ok: true });
  });

  it("suggests dividing by 100 when someone typed old pounds", () => {
    expect(checkTargetAgainstCurrent(15000, 147)).toEqual({ ok: false, suggestion: 150 });
  });

  it("rejects far-away targets without a suggestion when nothing fits", () => {
    expect(checkTargetAgainstCurrent(5_000_000, 147)).toEqual({ ok: false, suggestion: null });
    expect(checkTargetAgainstCurrent(0.5, 147)).toEqual({ ok: false, suggestion: null });
  });

  it("uses the documented factor", () => {
    expect(checkTargetAgainstCurrent(147 * TARGET_SANITY_FACTOR, 147).ok).toBe(true);
    expect(checkTargetAgainstCurrent(147 * TARGET_SANITY_FACTOR + 1, 147).ok).toBe(false);
  });
});

describe("AlertsService", () => {
  let service: AlertsService;
  let clock: number;

  beforeEach(() => {
    clock = Date.parse("2026-12-20T10:00:00Z");
    service = new AlertsService(new AlertsRepository(createTestDb()), () => clock);
  });

  it("creates an alert", async () => {
    const result = await service.create(base);
    expect(result.ok && result.created).toBe(true);
    expect(result.ok && result.alert.createdAt).toBe("2026-12-20T10:00:00.000Z");
  });

  it("supports buy, sell and mid, official and market", async () => {
    for (const rateType of ["buy", "sell", "mid"] as const) {
      expect((await service.create({ ...base, rateType, targetValue: 100 })).ok).toBe(true);
    }
    expect((await service.create({ ...base, source: "CBS", targetValue: 100 })).ok).toBe(true);
  });

  it.each([
    ["unsupported currency", { currency: "GBP" }],
    ["unknown source", { source: "BANK" }],
    ["unknown rate type", { rateType: "last" }],
    ["unknown condition", { condition: "eq" }],
    ["zero target", { targetValue: 0 }],
    ["negative target", { targetValue: -1 }],
    ["NaN target", { targetValue: Number.NaN }],
    ["Infinity target", { targetValue: Number.POSITIVE_INFINITY }],
    ["huge target", { targetValue: MAX_TARGET_VALUE + 1 }],
    ["fractional user id", { telegramUserId: 1.5 }],
  ])("rejects %s", async (_name, patch) => {
    const result = await service.create({ ...base, ...patch } as never);
    expect(result).toEqual({ ok: false, error: "invalid_input" });
  });

  it("returns the existing alert instead of creating a duplicate", async () => {
    const first = await service.create(base);
    const second = await service.create(base);

    expect(second.ok && !second.created).toBe(true);
    expect(second.ok && first.ok && second.alert.id === first.alert.id).toBe(true);
    expect(await service.list(1)).toHaveLength(1);
  });

  it("limits the number of alerts per user", async () => {
    for (let i = 1; i <= MAX_ALERTS_PER_USER; i += 1) {
      expect((await service.create({ ...base, targetValue: 100 + i })).ok).toBe(true);
    }
    expect(await service.create({ ...base, targetValue: 999 })).toEqual({ ok: false, error: "limit_reached" });
    // Another user is not affected.
    expect((await service.create({ ...base, telegramUserId: 2, chatId: 2 })).ok).toBe(true);
  });

  it("only lets the owner see and change an alert", async () => {
    const created = await service.create(base);
    if (!created.ok) throw new Error("setup failed");
    const id = created.alert.id;

    expect(await service.get(2, id)).toBeNull();
    expect(await service.pause(2, id)).toBeNull();
    expect(await service.resume(2, id)).toBeNull();
    expect(await service.remove(2, id)).toBe(false);
    expect(await service.list(2)).toEqual([]);

    expect((await service.pause(1, id))?.status).toBe("paused");
    expect((await service.resume(1, id))?.status).toBe("active");
    expect(await service.remove(1, id)).toBe(true);
  });

  it("claims a trigger once and can revert its own claim", async () => {
    const created = await service.create(base);
    if (!created.ok) throw new Error("setup failed");

    const claimedAt = await service.claimTrigger(created.alert.id, 151);
    expect(claimedAt).not.toBeNull();
    expect(await service.claimTrigger(created.alert.id, 151)).toBeNull();

    expect(await service.revertTrigger(created.alert.id, claimedAt ?? "")).toBe(true);
    expect((await service.get(1, created.alert.id))?.status).toBe("active");
  });
});