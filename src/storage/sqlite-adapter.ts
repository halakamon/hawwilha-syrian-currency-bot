import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import type { D1DatabaseLike, D1PreparedStatementLike } from "./database";

// A D1-compatible wrapper around Node's built-in SQLite.
// Used ONLY for local development (npm run dev) and tests. It is never imported by worker.ts.

export interface LocalD1 extends D1DatabaseLike {
  exec(sql: string): void;
  close(): void;
}

function createStatement(db: DatabaseSync, query: string, values: unknown[]): D1PreparedStatementLike {
  const params = values as SQLInputValue[];
  return {
    bind: (...next) => createStatement(db, query, next),
    first: async <T>() => {
      const row = db.prepare(query).get(...params);
      return (row ?? null) as T | null;
    },
    all: async <T>() => ({ results: db.prepare(query).all(...params) as T[] }),
    run: async () => {
      const result = db.prepare(query).run(...params);
      return { meta: { changes: Number(result.changes) } };
    },
  };
}

export function createLocalD1(path = ":memory:"): LocalD1 {
  const db = new DatabaseSync(path);
  return {
    prepare: (query) => createStatement(db, query, []),
    exec: (sql) => db.exec(sql),
    close: () => db.close(),
  };
}

// Applies every .sql file in the migrations folder, in file-name order.
// Migrations are written with IF NOT EXISTS so running them again is harmless.
export function applyMigrations(db: LocalD1, directory = join(process.cwd(), "migrations")): void {
  const files = readdirSync(directory)
    .filter((name) => name.endsWith(".sql"))
    .sort();
  for (const file of files) {
    db.exec(readFileSync(join(directory, file), "utf8"));
  }
}