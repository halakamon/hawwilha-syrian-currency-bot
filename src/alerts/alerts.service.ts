import { isCurrencyCode, isRateSource, type CurrencyCode, type ExchangeSnapshot, type RateSource } from "../exchange/exchange.types";
import type { AlertsRepository } from "./alerts.repository";
import {
  MAX_ALERTS_PER_USER,
  MAX_TARGET_VALUE,
  isAlertCondition,
  isAlertRateType,
  type Alert,
  type AlertRateType,
  type NewAlert,
} from "./alerts.types";

export type CreateAlertResult =
  | { ok: true; alert: Alert; created: boolean } // created=false: an identical alert already existed
  | { ok: false; error: "invalid_input" | "limit_reached" };

// How far (as a factor) a target may be from the current price before we suspect a typo,
// for example someone typing old pounds (x100) instead of new pounds.
export const TARGET_SANITY_FACTOR = 20;

export type TargetCheck = { ok: true } | { ok: false; suggestion: number | null };

export function currentValue(
  snapshot: ExchangeSnapshot,
  source: RateSource,
  currency: CurrencyCode,
  rateType: AlertRateType,
): number | null {
  return snapshot.rates[source][currency]?.[rateType] ?? null;
}

// Pure helper: is the target plausible next to today's price?
export function checkTargetAgainstCurrent(target: number, current: number): TargetCheck {
  if (!(current > 0)) return { ok: true };

  const tooHigh = target > current * TARGET_SANITY_FACTOR;
  const tooLow = target < current / TARGET_SANITY_FACTOR;
  if (!tooHigh && !tooLow) return { ok: true };

  // "15000" next to a price of 147 most likely means 15000 OLD pounds = 150 new pounds.
  const asOld = target / 100;
  const plausible = asOld <= current * TARGET_SANITY_FACTOR && asOld >= current / TARGET_SANITY_FACTOR;
  return { ok: false, suggestion: tooHigh && plausible ? asOld : null };
}

function isValidTarget(value: number): boolean {
  return Number.isFinite(value) && value > 0 && value <= MAX_TARGET_VALUE;
}

export class AlertsService {
  private readonly now: () => number;

  constructor(
    private readonly repo: AlertsRepository,
    now?: () => number,
  ) {
    this.now = now ?? Date.now;
  }

  private nowIso(): string {
    return new Date(this.now()).toISOString();
  }

  async create(input: NewAlert): Promise<CreateAlertResult> {
    // Inputs usually come from button data, so validate everything again here.
    if (
      !Number.isSafeInteger(input.telegramUserId) ||
      !Number.isSafeInteger(input.chatId) ||
      !isCurrencyCode(input.currency) ||
      !isRateSource(input.source) ||
      !isAlertRateType(input.rateType) ||
      !isAlertCondition(input.condition) ||
      !isValidTarget(input.targetValue)
    ) {
      return { ok: false, error: "invalid_input" };
    }

    const duplicate = await this.repo.findDuplicate(input);
    if (duplicate) return { ok: true, alert: duplicate, created: false };

    if ((await this.repo.countByUser(input.telegramUserId)) >= MAX_ALERTS_PER_USER) {
      return { ok: false, error: "limit_reached" };
    }

    return { ok: true, alert: await this.repo.insert(input, this.nowIso()), created: true };
  }

  list(userId: number): Promise<Alert[]> {
    return this.repo.listByUser(userId);
  }

  get(userId: number, id: number): Promise<Alert | null> {
    return this.repo.findByUser(userId, id);
  }

  // Each action returns the updated alert, or null if it does not exist / belongs to someone else /
  // is in a state where the action makes no sense.
  async pause(userId: number, id: number): Promise<Alert | null> {
    return (await this.repo.pause(userId, id, this.nowIso())) ? this.repo.findByUser(userId, id) : null;
  }

  async resume(userId: number, id: number): Promise<Alert | null> {
    return (await this.repo.resume(userId, id, this.nowIso())) ? this.repo.findByUser(userId, id) : null;
  }

  remove(userId: number, id: number): Promise<boolean> {
    return this.repo.delete(userId, id);
  }

  // ----- scheduled check -----

  listActive(limit: number): Promise<Alert[]> {
    return this.repo.listActive(limit);
  }

  // Returns the claim timestamp when this run won the right to notify, otherwise null.
  async claimTrigger(id: number, value: number): Promise<string | null> {
    const claimedAt = this.nowIso();
    return (await this.repo.claimTrigger(id, value, claimedAt)) ? claimedAt : null;
  }

  revertTrigger(id: number, claimedAt: string): Promise<boolean> {
    return this.repo.revertTrigger(id, claimedAt, this.nowIso());
  }
}