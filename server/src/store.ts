import { mkdirSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { KpiPoint } from "./kpi.js";

export type KpiCoverage = {
  kpi: string;
  from: string;
  to: string;
  points: number;
};

export type SubscriptionPoint = {
  app: string;
  kpi: string;
  date: string;
  product: string;
  country: string;
  value: number;
};

export type ReadPointsOptions = {
  app: string;
  kpis: readonly string[];
  from: string;
  to: string;
  dim?: string;
};

const SCHEMA = `
CREATE TABLE IF NOT EXISTS points (
  app TEXT NOT NULL, kpi TEXT NOT NULL, date TEXT NOT NULL,
  dim TEXT NOT NULL DEFAULT '', dim_value TEXT NOT NULL DEFAULT '',
  value REAL NOT NULL, currency TEXT,
  PRIMARY KEY (app, kpi, date, dim, dim_value)
);
CREATE TABLE IF NOT EXISTS synced_objects (
  bucket TEXT NOT NULL, name TEXT NOT NULL, updated TEXT NOT NULL,
  PRIMARY KEY (bucket, name)
);
CREATE TABLE IF NOT EXISTS subscription_points (
  app TEXT NOT NULL, kpi TEXT NOT NULL, date TEXT NOT NULL,
  product TEXT NOT NULL, country TEXT NOT NULL, value REAL NOT NULL,
  PRIMARY KEY (app, kpi, date, product, country)
);
`;

export class Store {
  private readonly db: DatabaseSync;

  constructor(db: DatabaseSync) {
    this.db = db;
  }

  close(): void {
    this.db.close();
  }

  upsertPoints(points: readonly KpiPoint[]): void {
    if (points.length === 0) {
      return;
    }
    const statement = this.db.prepare(
      `INSERT INTO points (app, kpi, date, dim, dim_value, value, currency)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(app, kpi, date, dim, dim_value)
       DO UPDATE SET value = excluded.value, currency = excluded.currency`,
    );
    this.db.exec("BEGIN");
    try {
      for (const point of points) {
        const entry = Object.entries(point.dims)[0];
        const dim = entry?.[0] ?? "";
        const dimValue = entry?.[1] ?? "";
        statement.run(point.app, point.kpi, point.date, dim, dimValue, point.value, point.currency ?? null);
      }
      this.db.exec("COMMIT");
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
  }

  upsertSubscriptionPoints(points: readonly SubscriptionPoint[]): void {
    if (points.length === 0) {
      return;
    }
    const statement = this.db.prepare(
      `INSERT INTO subscription_points (app, kpi, date, product, country, value)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(app, kpi, date, product, country)
       DO UPDATE SET value = excluded.value`,
    );
    this.db.exec("BEGIN");
    try {
      for (const point of points) {
        statement.run(
          point.app,
          point.kpi,
          point.date,
          point.product,
          point.country,
          point.value,
        );
      }
      this.db.exec("COMMIT");
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
  }

  subscriptionApps(): string[] {
    return this.db
      .prepare("SELECT DISTINCT app FROM subscription_points ORDER BY app")
      .all()
      .map((row) => String(row.app));
  }

  rebuildSubscriptions(app: string, kpis: readonly string[]): number {
    if (kpis.length === 0) {
      return 0;
    }
    const placeholders = kpis.map(() => "?").join(", ");
    const countryRows = this.db
      .prepare(
        `SELECT kpi, date, country, SUM(value) AS total
         FROM subscription_points
         WHERE app = ? AND kpi IN (${placeholders})
         GROUP BY kpi, date, country`,
      )
      .all(app, ...kpis);
    const dateRows = this.db
      .prepare(
        `SELECT kpi, date, SUM(value) AS total
         FROM subscription_points
         WHERE app = ? AND kpi IN (${placeholders})
         GROUP BY kpi, date`,
      )
      .all(app, ...kpis);
    const points: KpiPoint[] = [];
    for (const row of countryRows) {
      points.push({
        kpi: String(row.kpi),
        app,
        date: String(row.date),
        value: Number(row.total),
        dims: { country: String(row.country) },
      });
    }
    for (const row of dateRows) {
      points.push({
        kpi: String(row.kpi),
        app,
        date: String(row.date),
        value: Number(row.total),
        dims: {},
      });
    }
    this.upsertPoints(points);
    return points.length;
  }

  readPoints(options: ReadPointsOptions): KpiPoint[] {
    if (options.kpis.length === 0) {
      return [];
    }
    const placeholders = options.kpis.map(() => "?").join(", ");
    const dimClause = options.dim === undefined ? "dim = ''" : "dim = ?";
    const params: (string | number)[] = [
      options.app,
      ...options.kpis,
      options.from,
      options.to,
    ];
    if (options.dim !== undefined) {
      params.push(options.dim);
    }
    const rows = this.db
      .prepare(
        `SELECT kpi, date, dim, dim_value, value, currency
         FROM points
         WHERE app = ? AND kpi IN (${placeholders}) AND date >= ? AND date <= ? AND ${dimClause}
         ORDER BY kpi, date, dim_value`,
      )
      .all(...params);

    return rows.map((row) => {
      const dim = String(row.dim);
      const point: KpiPoint = {
        kpi: String(row.kpi),
        app: options.app,
        date: String(row.date),
        value: Number(row.value),
        dims: dim === "" ? {} : { [dim]: String(row.dim_value) },
      };
      if (row.currency !== null && row.currency !== undefined) {
        point.currency = String(row.currency);
      }
      return point;
    });
  }

  isSynced(bucket: string, name: string, updated: string): boolean {
    const row = this.db
      .prepare("SELECT 1 AS found FROM synced_objects WHERE bucket = ? AND name = ? AND updated = ?")
      .get(bucket, name, updated);
    return row !== undefined;
  }

  markSynced(bucket: string, name: string, updated: string): void {
    this.db
      .prepare(
        `INSERT INTO synced_objects (bucket, name, updated) VALUES (?, ?, ?)
         ON CONFLICT(bucket, name) DO UPDATE SET updated = excluded.updated`,
      )
      .run(bucket, name, updated);
  }

  listApps(): string[] {
    return this.db
      .prepare("SELECT DISTINCT app FROM points ORDER BY app")
      .all()
      .map((row) => String(row.app));
  }

  coverage(app: string): KpiCoverage[] {
    return this.db
      .prepare(
        `SELECT kpi, MIN(date) AS from_date, MAX(date) AS to_date, COUNT(*) AS point_count
         FROM points WHERE app = ? GROUP BY kpi ORDER BY kpi`,
      )
      .all(app)
      .map((row) => ({
        kpi: String(row.kpi),
        from: String(row.from_date),
        to: String(row.to_date),
        points: Number(row.point_count),
      }));
  }
}

export function openStore(dataDir: string): Store {
  mkdirSync(dataDir, { recursive: true });
  const db = new DatabaseSync(path.join(dataDir, "insights.db"));
  db.exec("PRAGMA journal_mode = WAL");
  db.exec(SCHEMA);
  return new Store(db);
}
