import { isCurrencyCode, isRateSource } from "../exchange/exchange.types";
import type { D1DatabaseLike } from "../storage/database";
import { isRecord } from "../utils/validation";
import {
  isAlertCondition,
  isAlertRateType,
  isAlertStatus,
  type Alert,
  type NewAlert,
} from "./alerts.types";

const COLUMNS = `id, telegram_user_id, chat_id, currency, source, rate_type, condition, target_value,
  status, created_at, updated_at, activated_at, triggered_at, triggered_value`;

// Turns a raw database row into an Alert, or null if the row is not valid (never trust storage blindly).
export function toAlert(row: unknown): Alert | null {
  if (!isRecord(row)) return null;

  const { currency, source, rate_type, condition, status } = row;
  if (
    typeof row.id !== "number" ||
    typeof row.telegram_user_id !== "number" ||
    typeof row.chat_id !== "number" ||
    typeof currency !== "string" || !isCurrencyCode(currency) ||
    typeof source !== "string" || !isRateSource(source) ||
    typeof rate_type !== "string" || !isAlertRateType(rate_type) ||
    typeof condition !== "string" || !isAlertCondition(condition) ||
    typeof status !== "string" || !isAlertStatus(status) ||
    typeof row.target_value !== "number" ||
    typeof row.created_at !== "string" ||
    typeof row.updated_at !== "string" ||
    typeof row.activated_at !== "string"
  ) {
    return null;
  }

  return {
    id: row.id,
    telegramUserId: row.telegram_user_id,
    chatId: row.chat_id,
    currency,
    source,
    rateType: rate_type,
    condition,
    targetValue: row.target_value,
    status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    activatedAt: row.activated_at,
    triggeredAt: typeof row.triggered_at === "string" ? row.triggered_at : null,
    triggeredValue: typeof row.triggered_value === "number" ? row.triggered_value : null,
  };
}

function toAlerts(rows: unknown[]): Alert[] {
  return rows.flatMap((row) => {
    const alert = toAlert(row);
    return alert ? [alert] : [];
  });
}

// All SQL for alerts lives here. Every method that touches ONE alert on behalf of a user
// also filters by telegram_user_id, so a user can never reach somebody else's alert.
export class AlertsRepository {
  constructor(private readonly db: D1DatabaseLike) {}

  async insert(alert: NewAlert, nowIso: string): Promise<Alert> {
    const row = await this.db
      .prepare(
        `INSERT INTO alerts (telegram_user_id, chat_id, currency, source, rate_type, condition,
                             target_value, status, created_at, updated_at, activated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?)
         RETURNING ${COLUMNS}`,
      )
      .bind(
        alert.telegramUserId,
        alert.chatId,
        alert.currency,
        alert.source,
        alert.rateType,
        alert.condition,
        alert.targetValue,
        nowIso,
        nowIso,
        nowIso,
      )
      .first();

    const created = toAlert(row);
    if (!created) throw new Error("Failed to create the alert");
    return created;
  }

  async countByUser(userId: number): Promise<number> {
    const row = await this.db
      .prepare("SELECT COUNT(*) AS total FROM alerts WHERE telegram_user_id = ?")
      .bind(userId)
      .first<{ total: number }>();
    return row?.total ?? 0;
  }

  async listByUser(userId: number): Promise<Alert[]> {
    const { results } = await this.db
      .prepare(`SELECT ${COLUMNS} FROM alerts WHERE telegram_user_id = ? ORDER BY id`)
      .bind(userId)
      .all();
    return toAlerts(results);
  }

  async findByUser(userId: number, id: number): Promise<Alert | null> {
    const row = await this.db
      .prepare(`SELECT ${COLUMNS} FROM alerts WHERE id = ? AND telegram_user_id = ?`)
      .bind(id, userId)
      .first();
    return toAlert(row);
  }

  // An identical alert that is still waiting (active or paused) for the same user.
  async findDuplicate(alert: NewAlert): Promise<Alert | null> {
    const row = await this.db
      .prepare(
        `SELECT ${COLUMNS} FROM alerts
         WHERE telegram_user_id = ? AND currency = ? AND source = ? AND rate_type = ?
           AND condition = ? AND target_value = ? AND status IN ('active', 'paused')
         LIMIT 1`,
      )
      .bind(
        alert.telegramUserId,
        alert.currency,
        alert.source,
        alert.rateType,
        alert.condition,
        alert.targetValue,
      )
      .first();
    return toAlert(row);
  }

  // Only an active alert can be paused.
  async pause(userId: number, id: number, nowIso: string): Promise<boolean> {
    const result = await this.db
      .prepare(
        `UPDATE alerts SET status = 'paused', updated_at = ?
         WHERE id = ? AND telegram_user_id = ? AND status = 'active'`,
      )
      .bind(nowIso, id, userId)
      .run();
    return result.meta.changes === 1;
  }

  // Re-arms a paused or already-triggered alert.
  async resume(userId: number, id: number, nowIso: string): Promise<boolean> {
    const result = await this.db
      .prepare(
        `UPDATE alerts
         SET status = 'active', activated_at = ?, updated_at = ?, triggered_at = NULL, triggered_value = NULL
         WHERE id = ? AND telegram_user_id = ? AND status IN ('paused', 'triggered')`,
      )
      .bind(nowIso, nowIso, id, userId)
      .run();
    return result.meta.changes === 1;
  }

  async delete(userId: number, id: number): Promise<boolean> {
    const result = await this.db
      .prepare("DELETE FROM alerts WHERE id = ? AND telegram_user_id = ?")
      .bind(id, userId)
      .run();
    return result.meta.changes === 1;
  }

  // ----- used by the scheduled check (not tied to one user) -----

  async listActive(limit: number): Promise<Alert[]> {
    const { results } = await this.db
      .prepare(`SELECT ${COLUMNS} FROM alerts WHERE status = 'active' ORDER BY id LIMIT ?`)
      .bind(limit)
      .all();
    return toAlerts(results);
  }

  // Atomically moves active -> triggered. Returns false if somebody else got there first
  // (or the user paused/deleted the alert meanwhile), so the same alert is never sent twice.
  async claimTrigger(id: number, value: number, nowIso: string): Promise<boolean> {
    const result = await this.db
      .prepare(
        `UPDATE alerts SET status = 'triggered', triggered_at = ?, triggered_value = ?, updated_at = ?
         WHERE id = ? AND status = 'active'`,
      )
      .bind(nowIso, value, nowIso, id)
      .run();
    return result.meta.changes === 1;
  }

  // Undoes OUR claim (identified by its timestamp) after a temporary sending failure.
  async revertTrigger(id: number, claimedAtIso: string, nowIso: string): Promise<boolean> {
    const result = await this.db
      .prepare(
        `UPDATE alerts SET status = 'active', triggered_at = NULL, triggered_value = NULL, updated_at = ?
         WHERE id = ? AND status = 'triggered' AND triggered_at = ?`,
      )
      .bind(nowIso, id, claimedAtIso)
      .run();
    return result.meta.changes === 1;
  }
}