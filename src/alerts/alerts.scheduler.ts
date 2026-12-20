import { Api, GrammyError } from "grammy";
import type { ExchangeService } from "../exchange/exchange.service";
import { RatesUnavailableError } from "../exchange/exchange.types";
import { formatTriggerMessage, triggerKeyboard } from "./alerts.formatter";
import type { AlertsService } from "./alerts.service";
import { currentValue } from "./alerts.service";
import { isConditionMet, type Alert } from "./alerts.types";

// Cloudflare free plan: 50 outgoing requests and 50 D1 queries per invocation.
// 20 notifications (+1 rates call) keeps us comfortably inside both. Extra matches wait for the next run.
export const MAX_NOTIFICATIONS_PER_RUN = 20;
export const MAX_ALERTS_PER_RUN = 1000;

export class NotifyError extends Error {
  constructor(
    message: string,
    readonly permanent: boolean,
  ) {
    super(message);
    this.name = "NotifyError";
  }
}

export interface Notifier {
  // Throws NotifyError. permanent = retrying will never help (blocked bot, deleted chat...).
  send(chatId: number, text: string, replyMarkup?: unknown): Promise<void>;
}

export type RunStatus = "ok" | "no_alerts" | "rates_unavailable" | "stale_rates" | "db_error";

export interface RunSummary {
  status: RunStatus;
  checked: number;
  matched: number;
  sent: number;
  failed: number;
  deferred: number;
}

export interface SchedulerDeps {
  alerts: AlertsService;
  exchange: ExchangeService;
  notifier: Notifier;
}

const emptySummary = (status: RunStatus): RunSummary => ({
  status,
  checked: 0,
  matched: 0,
  sent: 0,
  failed: 0,
  deferred: 0,
});

// One scheduled check: fetch the rates ONCE, compare with every active alert, notify, never twice.
export async function runAlertCheck(deps: SchedulerDeps): Promise<RunSummary> {
  const { alerts, exchange, notifier } = deps;

  let active: Alert[];
  try {
    active = await alerts.listActive(MAX_ALERTS_PER_RUN);
  } catch (error) {
    console.error("alerts: cannot read active alerts", errorName(error));
    return emptySummary("db_error");
  }
  // No alerts, no API call: saves our rate limit.
  if (active.length === 0) return emptySummary("no_alerts");

  let rates;
  try {
    rates = await exchange.getRates({ forceRefresh: true });
  } catch (error) {
    if (error instanceof RatesUnavailableError) return { ...emptySummary("rates_unavailable"), checked: active.length };
    console.error("alerts: unexpected error while loading rates", errorName(error));
    return { ...emptySummary("db_error"), checked: active.length };
  }
  // Never fire an alert from old data: the user would be told a price that may be long gone.
  if (rates.freshness === "stale") return { ...emptySummary("stale_rates"), checked: active.length };

  const matches: { alert: Alert; value: number }[] = [];
  for (const alert of active) {
    const value = currentValue(rates.snapshot, alert.source, alert.currency, alert.rateType);
    if (value !== null && isConditionMet(alert.condition, value, alert.targetValue)) {
      matches.push({ alert, value });
    }
  }

  const summary: RunSummary = {
    ...emptySummary("ok"),
    checked: active.length,
    matched: matches.length,
    deferred: Math.max(0, matches.length - MAX_NOTIFICATIONS_PER_RUN),
  };

  for (const { alert, value } of matches.slice(0, MAX_NOTIFICATIONS_PER_RUN)) {
    // Claim first (atomic): if this fails, another run or the user already took it.
    let claimedAt: string | null;
    try {
      claimedAt = await alerts.claimTrigger(alert.id, value);
    } catch (error) {
      console.error("alerts: claim failed", errorName(error));
      summary.failed += 1;
      continue;
    }
    if (claimedAt === null) continue;

    try {
      await notifier.send(
        alert.chatId,
        formatTriggerMessage(alert, value, rates.snapshot),
        triggerKeyboard(),
      );
      summary.sent += 1;
    } catch (error) {
      summary.failed += 1;
      const permanent = error instanceof NotifyError && error.permanent;
      if (!permanent) {
        // Temporary problem (network, Telegram 5xx/429): give the alert back so the next run retries.
        try {
          await alerts.revertTrigger(alert.id, claimedAt);
        } catch (revertError) {
          console.error("alerts: revert failed", errorName(revertError));
        }
      }
    }
  }

  return summary;
}

function errorName(error: unknown): string {
  return error instanceof Error ? error.name : "UnknownError";
}

// ----- Telegram implementation of Notifier -----

function isPermanentTelegramError(error: GrammyError): boolean {
  if (error.error_code === 403) return true; // bot blocked / kicked
  return error.error_code === 400 && /chat not found|user is deactivated|PEER_ID_INVALID/i.test(error.description);
}

export function createTelegramNotifier(api: Pick<Api, "sendMessage">): Notifier {
  return {
    async send(chatId, text, replyMarkup) {
      try {
        await api.sendMessage(chatId, text, {
          parse_mode: "HTML",
          link_preview_options: { is_disabled: true },
          ...(replyMarkup ? { reply_markup: replyMarkup as never } : {}),
        });
      } catch (error) {
        if (error instanceof GrammyError) {
          throw new NotifyError(`Telegram error ${error.error_code}`, isPermanentTelegramError(error));
        }
        throw new NotifyError("Network error while sending", false);
      }
    },
  };
}