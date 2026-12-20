import { applyMigrations, createLocalD1, type LocalD1 } from "../../src/storage/sqlite-adapter";

// A fresh in-memory SQLite database with the real migrations applied (same SQL dialect as D1).
export function createTestDb(): LocalD1 {
  const db = createLocalD1(":memory:");
  applyMigrations(db);
  return db;
}