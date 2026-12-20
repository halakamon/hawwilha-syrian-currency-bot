import type { CurrencyCode, RateSource } from "../exchange/exchange.types";

export const ALERT_RATE_TYPES = ["buy", "sell", "mid"] as const;
export type AlertRateType = (typeof ALERT_RATE_TYPES)[number];

export const ALERT_CONDITIONS = ["gte", "lte"] as const;
export type AlertCondition = (typeof ALERT_CONDITIONS)[number];

export const ALERT_STATUSES = ["active", "paused", "triggered"] as const;
export type AlertStatus = (typeof ALERT_STATUSES)[number];

export function isAlertRateType(value: string): value is AlertRateType {
  return (ALERT_RATE_TYPES as readonly string[]).includes(value);
}

export function isAlertCondition(value: string): value is AlertCondition {
  return (ALERT_CONDITIONS as readonly string[]).includes(value);
}

export function isAlertStatus(value: string): value is AlertStatus {
  return (ALERT_STATUSES as readonly string[]).includes(value);
}

// Free-plan friendly limits.
export const MAX_ALERTS_PER_USER = 15;
export const MAX_TARGET_VALUE = 100_000_000; // new Syrian pounds

export interface NewAlert {
  telegramUserId: number;
  chatId: number;
  currency: CurrencyCode;
  source: RateSource;
  rateType: AlertRateType;
  condition: AlertCondition;
  targetValue: number; // NEW Syrian pounds per unit, same unit as the API
}

export interface Alert extends NewAlert {
  id: number;
  status: AlertStatus;
  createdAt: string;
  updatedAt: string;
  activatedAt: string; // last time the alert became active (creation or re-activation)
  triggeredAt: string | null;
  triggeredValue: number | null;
}

// gte: price >= target, lte: price <= target (equality counts as reached).
export function isConditionMet(condition: AlertCondition, value: number, target: number): boolean {
  return condition === "gte" ? value >= target : value <= target;
}