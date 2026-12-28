import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const migrationsDir = resolve(here, "../../migrations");

function toSqlValue(value: unknown): SQLInputValue {
  if (value === undefined || value === null) return null;
  if (typeof value === "string" || typeof value === "number" || typeof value === "bigint") {
    return value;
  }
  if (value instanceof Date) {
    return value.toISOString();
  }
  if (typeof value === "boolean") {
    return value ? 1 : 0;
  }
  if (value instanceof Uint8Array) {
    return value;
  }
  return String(value);
}

/** Create an in-memory SQLite database implementing the D1 methods used by Kysely and Worker SQL. */
export function createTestD1(): { db: D1Database; sqlite: DatabaseSync } {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec("PRAGMA foreign_keys = ON;");

  const authSql = readFileSync(resolve(migrationsDir, "0001_auth.sql"), "utf8");
  const adminsSql = readFileSync(resolve(migrationsDir, "0002_admins.sql"), "utf8");
  const bakeriesSql = readFileSync(resolve(migrationsDir, "0003_bakeries.sql"), "utf8");
  const catalogSql = readFileSync(resolve(migrationsDir, "0004_catalog_media.sql"), "utf8");
  const ordersSql = readFileSync(resolve(migrationsDir, "0005_orders.sql"), "utf8");
  const quotesSql = readFileSync(resolve(migrationsDir, "0006_quotes.sql"), "utf8");
  const paymentsSql = readFileSync(resolve(migrationsDir, "0007_payments.sql"), "utf8");
  const subscriptionsSql = readFileSync(resolve(migrationsDir, "0008_subscriptions.sql"), "utf8");
  const subApprovalSql = readFileSync(resolve(migrationsDir, "0009_subscription_approval.sql"), "utf8");
  const subLifecycleSql = readFileSync(resolve(migrationsDir, "0010_subscription_lifecycle.sql"), "utf8");
  const subProofSql = readFileSync(resolve(migrationsDir, "0011_subscription_proof.sql"), "utf8");
  const emailsSql = readFileSync(resolve(migrationsDir, "0012_emails.sql"), "utf8");
  const orderGuestEmailSql = readFileSync(resolve(migrationsDir, "0013_order_guest_email.sql"), "utf8");
  const requestGuestEmailSql = readFileSync(resolve(migrationsDir, "0014_request_guest_email.sql"), "utf8");
  sqlite.exec(authSql);
  sqlite.exec(adminsSql);
  sqlite.exec(bakeriesSql);
  sqlite.exec(catalogSql);
  sqlite.exec(ordersSql);
  sqlite.exec(quotesSql);
  sqlite.exec(paymentsSql);
  sqlite.exec(subscriptionsSql);
  sqlite.exec(subApprovalSql);
  sqlite.exec(subLifecycleSql);
  sqlite.exec(subProofSql);
  sqlite.exec(emailsSql);
  sqlite.exec(orderGuestEmailSql);
  sqlite.exec(requestGuestEmailSql);

  function createStatement(sqlText: string, boundParams: unknown[] = []): D1PreparedStatement {
    const runAll = () => {
      const stmt = sqlite.prepare(sqlText);
      const args = boundParams.map(toSqlValue);
      const hasResultCols = stmt.columns().length > 0;
      if (hasResultCols) {
        const rows = stmt.all(...args) as Record<string, unknown>[];
        return {
          results: rows,
          success: true,
          meta: {
            duration: 0,
            size_after: 0,
            rows_read: rows.length,
            rows_written: 0,
            last_row_id: 0,
            changed_db: false,
            changes: 0,
          },
        };
      }
      const info = stmt.run(...args);
      return {
        results: [] as Record<string, unknown>[],
        success: true,
        meta: {
          duration: 0,
          size_after: 0,
          rows_read: 0,
          rows_written: info.changes,
          last_row_id: Number(info.lastInsertRowid),
          changed_db: info.changes > 0,
          changes: Number(info.changes),
        },
      };
    };

    const statement = {
      bind(...values: unknown[]) {
        return createStatement(sqlText, values);
      },
      async first<T = Record<string, unknown>>(colName?: string): Promise<T | null> {
        const res = runAll();
        const row = res.results[0];
        if (!row) return null;
        if (colName) {
          return (row[colName] as T) ?? null;
        }
        return row as T;
      },
      async all<T = Record<string, unknown>>() {
        return runAll() as unknown as D1Result<T>;
      },
      async run<T = Record<string, unknown>>() {
        return runAll() as unknown as D1Result<T>;
      },
      async raw<T = unknown[]>() {
        const res = runAll();
        return res.results.map((r) => Object.values(r)) as unknown as T[];
      },
    };

    return statement as unknown as D1PreparedStatement;
  }

  const db = {
    prepare(query: string) {
      return createStatement(query);
    },
    async batch(statements: D1PreparedStatement[]) {
      const results: D1Result[] = [];
      sqlite.exec('BEGIN');
      try {
        for (const stmt of statements) {
          results.push(await stmt.all());
        }
        sqlite.exec('COMMIT');
        return results;
      } catch (err) {
        sqlite.exec('ROLLBACK');
        throw err;
      }
    },
    async exec(query: string) {
      sqlite.exec(query);
      return { count: 1, duration: 0 };
    },
    withSession() {
      return db;
    },
    async dump() {
      return new ArrayBuffer(0);
    },
  } as unknown as D1Database;

  return { db, sqlite };
}
