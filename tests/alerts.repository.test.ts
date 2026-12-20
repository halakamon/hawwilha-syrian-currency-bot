import { beforeEach, describe, expect, it } from "vitest";
import { AlertsRepository } from "../src/alerts/alerts.repository";
import type { NewAlert } from "../src/alerts/alerts.types";
import type { LocalD1 } from "../src/storage/sqlite-adapter";
import { createTestDb } from "./helpers/db";

const T0 = "2026-12-20T10:00:00.000Z";
const T1 = "2026-12-20T10:05:00.000Z";

const base: NewAlert = {
  telegramUserId: 1,
  chatId: 1,
  currency: "USD",
  source: "MARKET",
  rateType: "sell",
  condition: "gte",
  targetValue: 150,
};

describe("AlertsRepository", () => {
  let db: LocalD1;
  let repo: AlertsRepository;

  beforeEach(() => {
    db = createTestDb();
    repo = new AlertsRepository(db);
  });

  it("stores an alert with its owner, chat and dates", async () => {
    const alert = await repo.insert({ ...base, telegramUserId: 42, chatId: -1001 }, T0);

    expect(alert).toMatchObject({
      telegramUserId: 42,
      chatId: -1001,
      currency: "USD",
      source: "MARKET",
      rateType: "sell",
      condition: "gte",
      targetValue: 150,
      status: "active",
      createdAt: T0,
      activatedAt: T0,
      triggeredAt: null,
      triggeredValue: null,
    });
    expect(alert.id).toBeGreaterThan(0);
  });

  it("lists only the owner's alerts, in order", async () => {
    await repo.insert(base, T0);
    await repo.insert({ ...base, targetValue: 160 }, T0);
    await repo.insert({ ...base, telegramUserId: 2, chatId: 2 }, T0);

    const mine = await repo.listByUser(1);
    expect(mine.map((a) => a.targetValue)).toEqual([150, 160]);
    expect(await repo.countByUser(1)).toBe(2);
    expect(await repo.countByUser(2)).toBe(1);
  });

  it("never lets another user read, pause, resume or delete an alert", async () => {
    const alert = await repo.insert(base, T0);

    expect(await repo.findByUser(2, alert.id)).toBeNull();
    expect(await repo.pause(2, alert.id, T1)).toBe(false);
    expect(await repo.resume(2, alert.id, T1)).toBe(false);
    expect(await repo.delete(2, alert.id)).toBe(false);

    const untouched = await repo.findByUser(1, alert.id);
    expect(untouched?.status).toBe("active");
  });

  it("pauses, resumes and deletes for the owner", async () => {
    const alert = await repo.insert(base, T0);

    expect(await repo.pause(1, alert.id, T1)).toBe(true);
    expect((await repo.findByUser(1, alert.id))?.status).toBe("paused");
    expect(await repo.pause(1, alert.id, T1)).toBe(false); // already paused

    expect(await repo.resume(1, alert.id, T1)).toBe(true);
    const resumed = await repo.findByUser(1, alert.id);
    expect(resumed).toMatchObject({ status: "active", activatedAt: T1, createdAt: T0 });

    expect(await repo.delete(1, alert.id)).toBe(true);
    expect(await repo.findByUser(1, alert.id)).toBeNull();
  });

  it("only lists ACTIVE alerts for the scheduler", async () => {
    const a = await repo.insert(base, T0);
    const b = await repo.insert({ ...base, targetValue: 160 }, T0);
    const c = await repo.insert({ ...base, targetValue: 170 }, T0);
    await repo.pause(1, b.id, T1);
    await repo.claimTrigger(c.id, 171, T1);

    const active = await repo.listActive(100);
    expect(active.map((alert) => alert.id)).toEqual([a.id]);
  });

  it("claims a trigger exactly once", async () => {
    const alert = await repo.insert(base, T0);

    expect(await repo.claimTrigger(alert.id, 151, T1)).toBe(true);
    expect(await repo.claimTrigger(alert.id, 151, T1)).toBe(false); // second claim loses

    expect(await repo.findByUser(1, alert.id)).toMatchObject({
      status: "triggered",
      triggeredAt: T1,
      triggeredValue: 151,
    });
  });

  it("does not claim a paused alert", async () => {
    const alert = await repo.insert(base, T0);
    await repo.pause(1, alert.id, T1);
    expect(await repo.claimTrigger(alert.id, 151, T1)).toBe(false);
  });

  it("reverts only the claim it made", async () => {
    const alert = await repo.insert(base, T0);
    await repo.claimTrigger(alert.id, 151, T1);

    expect(await repo.revertTrigger(alert.id, "some-other-claim", T1)).toBe(false);
    expect(await repo.revertTrigger(alert.id, T1, T1)).toBe(true);
    expect(await repo.findByUser(1, alert.id)).toMatchObject({ status: "active", triggeredAt: null });
  });

  it("re-arms a triggered alert with resume", async () => {
    const alert = await repo.insert(base, T0);
    await repo.claimTrigger(alert.id, 151, T1);
    expect(await repo.resume(1, alert.id, "2026-12-21T09:00:00.000Z")).toBe(true);
    expect(await repo.findByUser(1, alert.id)).toMatchObject({
      status: "active",
      triggeredAt: null,
      triggeredValue: null,
    });
  });

  it("finds identical waiting alerts only", async () => {
    const alert = await repo.insert(base, T0);
    expect((await repo.findDuplicate(base))?.id).toBe(alert.id);
    expect(await repo.findDuplicate({ ...base, targetValue: 151 })).toBeNull();
    expect(await repo.findDuplicate({ ...base, telegramUserId: 2 })).toBeNull();
    await repo.claimTrigger(alert.id, 151, T1);
    expect(await repo.findDuplicate(base)).toBeNull(); // a triggered alert is not "waiting"
  });

  it("is protected by database constraints", async () => {
    const insert = (currency: string, source: string, rateType: string, condition: string, target: number) =>
      db
        .prepare(
          `INSERT INTO alerts (telegram_user_id, chat_id, currency, source, rate_type, condition,
                               target_value, created_at, updated_at, activated_at)
           VALUES (1, 1, ?, ?, ?, ?, ?, 'x', 'x', 'x')`,
        )
        .bind(currency, source, rateType, condition, target)
        .run();

    await expect(insert("GBP", "MARKET", "sell", "gte", 1)).rejects.toThrow();
    await expect(insert("USD", "BANK", "sell", "gte", 1)).rejects.toThrow();
    await expect(insert("USD", "MARKET", "last", "gte", 1)).rejects.toThrow();
    await expect(insert("USD", "MARKET", "sell", "eq", 1)).rejects.toThrow();
    await expect(insert("USD", "MARKET", "sell", "gte", 0)).rejects.toThrow();
    await expect(insert("USD", "MARKET", "sell", "gte", -5)).rejects.toThrow();
    await expect(insert("USD", "MARKET", "mid", "lte", 1)).resolves.toBeDefined();
  });

  it("ignores rows that are not valid alerts instead of crashing", async () => {
    await repo.insert(base, T0);
    db.exec("PRAGMA ignore_check_constraints = ON");
    db.exec(
      `INSERT INTO alerts (telegram_user_id, chat_id, currency, source, rate_type, condition,
                           target_value, created_at, updated_at, activated_at)
       VALUES (1, 1, 'XXX', 'MARKET', 'sell', 'gte', 1, 'x', 'x', 'x')`,
    );
    expect(await repo.listByUser(1)).toHaveLength(1);
  });
});