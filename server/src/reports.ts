import { unzipSync } from "fflate";
import type { GoogleClient } from "./http.js";
import type { KpiPoint } from "./kpi.js";
import type { KpiCoverage, Store } from "./store.js";

export type CsvTable = {
  header: string[];
  rows: string[][];
};

export type ParsedReport = {
  points: KpiPoint[];
  warnings: string[];
};

export type SyncOptions = {
  bucket: string;
  apps?: readonly string[];
  months: number;
  now?: Date;
};

export type SyncCoverage = KpiCoverage & {
  app: string;
};

export type SyncResult = {
  downloaded: number;
  skipped: number;
  points: number;
  warnings: string[];
  apps: string[];
  coverage: SyncCoverage[];
};

type DimensionDef = {
  name: string;
  aliases: readonly string[];
};

type StatsKpiDef = {
  id: string;
  aliases: readonly string[];
};

type StatsReportSpec = {
  pattern: RegExp;
  dimensions: Record<string, DimensionDef | null>;
  kpis: readonly StatsKpiDef[];
};

const INSTALLS_SPEC: StatsReportSpec = {
  pattern: /^stats\/installs\/installs_(.+)_(\d{6})_(overview|country|app_version)\.csv$/,
  dimensions: {
    overview: null,
    country: { name: "country", aliases: ["Country"] },
    app_version: {
      name: "app_version",
      aliases: ["App Version Code", "App Version", "Version Code"],
    },
  },
  kpis: [
    { id: "daily_device_installs", aliases: ["Daily Device Installs"] },
    { id: "daily_device_uninstalls", aliases: ["Daily Device Uninstalls"] },
    { id: "daily_user_installs", aliases: ["Daily User Installs"] },
    { id: "daily_user_uninstalls", aliases: ["Daily User Uninstalls"] },
    { id: "active_device_installs", aliases: ["Active Device Installs", "Active Devices"] },
    { id: "install_events", aliases: ["Install events"] },
    { id: "uninstall_events", aliases: ["Uninstall events"] },
  ],
};

const RATINGS_SPEC: StatsReportSpec = {
  pattern: /^stats\/ratings\/ratings_(.+)_(\d{6})_(overview|country|app_version)\.csv$/,
  dimensions: {
    overview: null,
    country: { name: "country", aliases: ["Country"] },
    app_version: {
      name: "app_version",
      aliases: ["App Version Code", "App Version", "Version Code"],
    },
  },
  kpis: [
    { id: "daily_average_rating", aliases: ["Daily Average Rating"] },
    { id: "total_average_rating", aliases: ["Total Average Rating"] },
  ],
};

const STORE_PERFORMANCE_SPEC: StatsReportSpec = {
  pattern:
    /^stats\/store_performance\/store_performance_(.+)_(\d{6})_(overview|country|traffic_source)\.csv$/,
  dimensions: {
    overview: null,
    country: { name: "country", aliases: ["Country"] },
    traffic_source: {
      name: "traffic_source",
      aliases: ["Traffic Source", "Traffic source", "Referrer"],
    },
  },
  kpis: [
    { id: "store_listing_visitors", aliases: ["Store listing visitors"] },
    { id: "store_listing_acquisitions", aliases: ["Store listing acquisitions"] },
    { id: "store_listing_conversion_rate", aliases: ["Store listing conversion rate"] },
  ],
};

const STATS_SPECS: readonly StatsReportSpec[] = [
  INSTALLS_SPEC,
  RATINGS_SPEC,
  STORE_PERFORMANCE_SPEC,
];

const EARNINGS_PATTERN = /^earnings\/earnings_(\d{6})_[^/]+\.zip$/;

const LISTING_PREFIXES = [
  "stats/installs/",
  "stats/ratings/",
  "stats/store_performance/",
  "earnings/",
] as const;

const GCS_ENDPOINT = "https://storage.googleapis.com/storage/v1/b";

const MONTH_NUMBERS: Record<string, number> = {
  jan: 1,
  feb: 2,
  mar: 3,
  apr: 4,
  may: 5,
  jun: 6,
  jul: 7,
  aug: 8,
  sep: 9,
  oct: 10,
  nov: 11,
  dec: 12,
};

function decodeText(bytes: Uint8Array): string {
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
    return new TextDecoder("utf-16le").decode(bytes.subarray(2));
  }
  const offset =
    bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf ? 3 : 0;
  return new TextDecoder("utf-8").decode(bytes.subarray(offset));
}

export function parseCsv(bytes: Uint8Array): CsvTable {
  const text = decodeText(bytes);
  const records: string[][] = [];
  let record: string[] = [];
  let field = "";
  let quoted = false;

  for (let index = 0; index < text.length; index += 1) {
    const char = text[index] ?? "";
    if (quoted) {
      if (char === '"') {
        if (text[index + 1] === '"') {
          field += '"';
          index += 1;
        } else {
          quoted = false;
        }
      } else {
        field += char;
      }
      continue;
    }
    if (char === '"' && field === "") {
      quoted = true;
      continue;
    }
    if (char === ",") {
      record.push(field);
      field = "";
      continue;
    }
    if (char === "\n" || char === "\r") {
      if (char === "\r" && text[index + 1] === "\n") {
        index += 1;
      }
      record.push(field);
      records.push(record);
      record = [];
      field = "";
      continue;
    }
    field += char;
  }

  if (field !== "" || record.length > 0) {
    record.push(field);
    records.push(record);
  }

  const populated = records.filter(
    (row) => !(row.length === 1 && (row[0] ?? "") === ""),
  );
  return {
    header: populated[0] ?? [],
    rows: populated.slice(1),
  };
}

function normalizeName(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, " ");
}

function headerIndex(table: CsvTable): Map<string, number> {
  const columns = new Map<string, number>();
  table.header.forEach((name, index) => {
    const key = normalizeName(name);
    if (key !== "" && !columns.has(key)) {
      columns.set(key, index);
    }
  });
  return columns;
}

function findColumn(columns: Map<string, number>, aliases: readonly string[]): number | null {
  for (const alias of aliases) {
    const index = columns.get(normalizeName(alias));
    if (index !== undefined) {
      return index;
    }
  }
  return null;
}

function parseNumber(value: string | undefined): number | null {
  if (value === undefined) {
    return null;
  }
  const cleaned = value.trim().replaceAll(",", "");
  if (cleaned === "") {
    return null;
  }
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? parsed : null;
}

function isoDate(year: number, month: number, day: number): string | null {
  const check = new Date(Date.UTC(year, month - 1, day));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null;
  }
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function parseIsoDate(value: string | undefined): string | null {
  if (value === undefined) {
    return null;
  }
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (
    match === null ||
    match[1] === undefined ||
    match[2] === undefined ||
    match[3] === undefined
  ) {
    return null;
  }
  return isoDate(Number(match[1]), Number(match[2]), Number(match[3]));
}

export function parseEarningsDate(value: string): string | null {
  const trimmed = value.trim();
  const iso = parseIsoDate(trimmed);
  if (iso !== null) {
    return iso;
  }
  const match = /^([A-Za-z]{3,9})\.?\s+(\d{1,2}),?\s*(\d{4})$/.exec(trimmed);
  if (
    match === null ||
    match[1] === undefined ||
    match[2] === undefined ||
    match[3] === undefined
  ) {
    return null;
  }
  const month = MONTH_NUMBERS[match[1].slice(0, 3).toLowerCase()];
  if (month === undefined) {
    return null;
  }
  return isoDate(Number(match[3]), month, Number(match[2]));
}

function parseStatsReport(
  spec: StatsReportSpec,
  table: CsvTable,
  dimensionToken: string,
  app: string,
  objectName: string,
  warnings: string[],
): KpiPoint[] {
  const dimension = spec.dimensions[dimensionToken];
  if (dimension === undefined) {
    return [];
  }
  const columns = headerIndex(table);
  const dateIndex = findColumn(columns, ["Date"]);
  if (dateIndex === null) {
    warnings.push(`${objectName}: missing required column Date, skipped.`);
    return [];
  }

  let dimensionIndex: number | null = null;
  if (dimension !== null) {
    const index = findColumn(columns, dimension.aliases);
    if (index === null) {
      warnings.push(`${objectName}: missing required column ${dimension.name}, skipped.`);
      return [];
    }
    dimensionIndex = index;
  }

  const kpiColumns: { id: string; index: number }[] = [];
  for (const kpi of spec.kpis) {
    const index = findColumn(columns, kpi.aliases);
    if (index === null) {
      warnings.push(`${objectName}: missing required column ${kpi.aliases[0] ?? kpi.id}, skipped KPI ${kpi.id}.`);
      continue;
    }
    kpiColumns.push({ id: kpi.id, index });
  }
  if (kpiColumns.length === 0) {
    return [];
  }

  const points: KpiPoint[] = [];
  for (const row of table.rows) {
    const date = parseIsoDate(row[dateIndex]);
    if (date === null) {
      continue;
    }
    const dims: Record<string, string> = {};
    if (dimension !== null && dimensionIndex !== null) {
      const dimValue = (row[dimensionIndex] ?? "").trim();
      if (dimValue === "") {
        continue;
      }
      dims[dimension.name] = dimValue;
    }
    for (const kpi of kpiColumns) {
      const value = parseNumber(row[kpi.index]);
      if (value === null) {
        continue;
      }
      points.push({ kpi: kpi.id, app, date, value, dims: { ...dims } });
    }
  }
  return points;
}

type MoneyBucket = {
  product: string;
  date: string;
  country: string | null;
  value: number;
};

function addAmount(map: Map<string, MoneyBucket>, key: string, bucket: MoneyBucket): void {
  const existing = map.get(key);
  if (existing === undefined) {
    map.set(key, bucket);
    return;
  }
  existing.value += bucket.value;
}

function moneyPoints(
  map: Map<string, MoneyBucket>,
  kpi: string,
  currencies: Map<string, string>,
): KpiPoint[] {
  return [...map.values()].map((bucket) => {
    const point: KpiPoint = {
      kpi,
      app: bucket.product,
      date: bucket.date,
      value: bucket.value,
      dims: bucket.country === null ? {} : { country: bucket.country },
    };
    const currency = currencies.get(bucket.product);
    if (currency !== undefined) {
      point.currency = currency;
    }
    return point;
  });
}

type EarningsOptions = {
  month: string;
  apps: readonly string[] | null;
  objectName?: string;
};

export function parseEarningsZip(bytes: Uint8Array, options: EarningsOptions): ParsedReport {
  const label = options.objectName ?? `earnings_${options.month}`;
  const warnings: string[] = [];
  let entries: Record<string, Uint8Array>;
  try {
    entries = unzipSync(bytes);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    warnings.push(`${label}: could not unzip earnings report (${message}), skipped.`);
    return { points: [], warnings };
  }

  const csvName = Object.keys(entries).find((name) => name.toLowerCase().endsWith(".csv"));
  const csvBytes = csvName === undefined ? undefined : entries[csvName];
  if (csvName === undefined || csvBytes === undefined) {
    warnings.push(`${label}: no CSV entry in the earnings zip, skipped.`);
    return { points: [], warnings };
  }

  const table = parseCsv(csvBytes);
  const columns = headerIndex(table);
  const dateIndex = findColumn(columns, ["Transaction Date", "Date"]);
  const typeIndex = findColumn(columns, ["Transaction Type", "Type"]);
  const productIndex = findColumn(columns, ["Product id", "Product ID", "Package Name"]);
  const currencyIndex = findColumn(columns, ["Merchant Currency"]);
  const amountIndex = findColumn(columns, [
    "Amount (Merchant Currency)",
    "Merchant Currency Amount",
    "Amount",
  ]);
  const countryIndex = findColumn(columns, ["Buyer Country", "Country"]);

  const missing: string[] = [];
  if (dateIndex === null) {
    missing.push("Transaction Date");
  }
  if (typeIndex === null) {
    missing.push("Transaction Type");
  }
  if (productIndex === null) {
    missing.push("Product id");
  }
  if (currencyIndex === null) {
    missing.push("Merchant Currency");
  }
  if (amountIndex === null) {
    missing.push("Amount (Merchant Currency)");
  }
  if (
    missing.length > 0 ||
    dateIndex === null ||
    typeIndex === null ||
    productIndex === null ||
    currencyIndex === null ||
    amountIndex === null
  ) {
    warnings.push(`${label}: missing required column(s) ${missing.join(", ")}, skipped.`);
    return { points: [], warnings };
  }

  const netOverall = new Map<string, MoneyBucket>();
  const grossOverall = new Map<string, MoneyBucket>();
  const netByCountry = new Map<string, MoneyBucket>();
  const grossByCountry = new Map<string, MoneyBucket>();
  const currencies = new Map<string, string>();
  const warnedCurrencies = new Set<string>();

  for (const row of table.rows) {
    const product = (row[productIndex] ?? "").trim();
    if (product === "" || (options.apps !== null && !options.apps.includes(product))) {
      continue;
    }
    const date = parseEarningsDate(row[dateIndex] ?? "");
    if (date === null) {
      continue;
    }
    const amount = parseNumber(row[amountIndex]);
    if (amount === null) {
      continue;
    }

    const currency = (row[currencyIndex] ?? "").trim();
    if (currency !== "") {
      const first = currencies.get(product);
      if (first === undefined) {
        currencies.set(product, currency);
      } else if (first !== currency && !warnedCurrencies.has(product)) {
        warnedCurrencies.add(product);
        warnings.push(
          `${label}: ${product} uses more than one merchant currency (${first}, ${currency}); keeping ${first}.`,
        );
      }
    }

    const type = (row[typeIndex] ?? "").trim().toLowerCase();
    const overallKey = `${product}\u0000${date}`;
    addAmount(netOverall, overallKey, {
      product,
      date,
      country: null,
      value: amount,
    });
    if (type === "charge") {
      addAmount(grossOverall, overallKey, {
        product,
        date,
        country: null,
        value: amount,
      });
    }

    if (countryIndex !== null) {
      const country = (row[countryIndex] ?? "").trim();
      if (country !== "") {
        const countryKey = `${overallKey}\u0000${country}`;
        addAmount(netByCountry, countryKey, {
          product,
          date,
          country,
          value: amount,
        });
        if (type === "charge") {
          addAmount(grossByCountry, countryKey, {
            product,
            date,
            country,
            value: amount,
          });
        }
      }
    }
  }

  const points = [
    ...moneyPoints(netOverall, "revenue_net", currencies),
    ...moneyPoints(grossOverall, "revenue_gross", currencies),
    ...moneyPoints(netByCountry, "revenue_net", currencies),
    ...moneyPoints(grossByCountry, "revenue_gross", currencies),
  ];
  return { points, warnings };
}

export function parseReportObject(
  objectName: string,
  bytes: Uint8Array,
  apps: readonly string[] | null,
): ParsedReport {
  for (const spec of STATS_SPECS) {
    const match = spec.pattern.exec(objectName);
    if (match === null) {
      continue;
    }
    const app = match[1] ?? "";
    const dimensionToken = match[3] ?? "";
    if (apps !== null && !apps.includes(app)) {
      return { points: [], warnings: [] };
    }
    const warnings: string[] = [];
    const points = parseStatsReport(
      spec,
      parseCsv(bytes),
      dimensionToken,
      app,
      objectName,
      warnings,
    );
    return { points, warnings };
  }

  const earnings = EARNINGS_PATTERN.exec(objectName);
  if (earnings !== null) {
    return parseEarningsZip(bytes, {
      month: earnings[1] ?? "",
      apps,
      objectName,
    });
  }

  return { points: [], warnings: [] };
}

type GcsListingItem = {
  name?: string;
  updated?: string;
  size?: string;
};

type GcsListingResponse = {
  items?: GcsListingItem[];
  nextPageToken?: string;
};

type ReportInfo = {
  kind: "stats" | "earnings";
  app: string | null;
  month: string;
};

function reportInfo(name: string): ReportInfo | null {
  for (const spec of STATS_SPECS) {
    const match = spec.pattern.exec(name);
    if (match === null) {
      continue;
    }
    const dimensionToken = match[3] ?? "";
    if (spec.dimensions[dimensionToken] === undefined) {
      return null;
    }
    return {
      kind: "stats",
      app: match[1] ?? "",
      month: match[2] ?? "",
    };
  }
  const earnings = EARNINGS_PATTERN.exec(name);
  if (earnings !== null) {
    return { kind: "earnings", app: null, month: earnings[1] ?? "" };
  }
  return null;
}

async function listObjects(
  client: GoogleClient,
  bucket: string,
  prefix: string,
): Promise<GcsListingItem[]> {
  const items: GcsListingItem[] = [];
  let pageToken: string | undefined;
  do {
    const query: Record<string, string | undefined> = { prefix };
    if (pageToken !== undefined) {
      query.pageToken = pageToken;
    }
    const response = await client.request<GcsListingResponse>({
      method: "GET",
      url: `${GCS_ENDPOINT}/${encodeURIComponent(bucket)}/o`,
      query,
    });
    items.push(...(response.items ?? []));
    pageToken = response.nextPageToken;
  } while (pageToken !== undefined && pageToken !== "");
  return items;
}

function monthsBack(months: number, now: Date): Set<string> {
  const keys = new Set<string>();
  const count = Math.min(24, Math.max(1, Math.floor(months)));
  let year = now.getUTCFullYear();
  let month = now.getUTCMonth() + 1;
  for (let index = 0; index < count; index += 1) {
    keys.add(`${String(year).padStart(4, "0")}${String(month).padStart(2, "0")}`);
    month -= 1;
    if (month === 0) {
      month = 12;
      year -= 1;
    }
  }
  return keys;
}

function isSelected(
  info: ReportInfo,
  apps: readonly string[] | null,
  months: Set<string>,
): boolean {
  if (!months.has(info.month)) {
    return false;
  }
  if (apps !== null) {
    if (apps.length === 0) {
      return false;
    }
    if (info.kind === "stats" && !apps.includes(info.app ?? "")) {
      return false;
    }
  }
  return true;
}

export async function syncReports(
  client: GoogleClient,
  store: Store,
  options: SyncOptions,
): Promise<SyncResult> {
  const apps = options.apps === undefined ? null : [...options.apps];
  const months = monthsBack(options.months, options.now ?? new Date());
  const objects = new Map<string, { name: string; updated: string }>();

  for (const prefix of LISTING_PREFIXES) {
    for (const item of await listObjects(client, options.bucket, prefix)) {
      if (item.name === undefined || item.updated === undefined) {
        continue;
      }
      const info = reportInfo(item.name);
      if (info === null || !isSelected(info, apps, months)) {
        continue;
      }
      if (!objects.has(item.name)) {
        objects.set(item.name, { name: item.name, updated: item.updated });
      }
    }
  }

  const selected = [...objects.values()].sort((left, right) =>
    left.name.localeCompare(right.name),
  );
  const warnings: string[] = [];
  let downloaded = 0;
  let skipped = 0;
  let points = 0;

  for (const item of selected) {
    if (store.isSynced(options.bucket, item.name, item.updated)) {
      skipped += 1;
      continue;
    }
    let bytes: Uint8Array;
    try {
      bytes = await client.requestBytes({
        method: "GET",
        url: `${GCS_ENDPOINT}/${encodeURIComponent(options.bucket)}/o/${encodeURIComponent(item.name)}`,
        query: { alt: "media" },
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      warnings.push(`${item.name}: download failed (${message}), skipped.`);
      continue;
    }

    let parsed: ParsedReport;
    try {
      parsed = parseReportObject(item.name, bytes, apps);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      warnings.push(`${item.name}: parse failed (${message}), skipped.`);
      continue;
    }

    downloaded += 1;
    points += parsed.points.length;
    warnings.push(...parsed.warnings);
    if (parsed.points.length > 0) {
      store.upsertPoints(parsed.points);
    }
    store.markSynced(options.bucket, item.name, item.updated);
  }

  const storedApps = store.listApps();
  const coverage = storedApps.flatMap((app) =>
    store.coverage(app).map((entry) => ({ app, ...entry })),
  );

  return {
    downloaded,
    skipped,
    points,
    warnings,
    apps: storedApps,
    coverage,
  };
}
