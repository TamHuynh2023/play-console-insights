import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { deflateRawSync } from "node:zlib";

const scriptsDir = path.dirname(fileURLToPath(import.meta.url));
const fixturesDir = path.resolve(
  scriptsDir,
  "../test/fixtures/storage.googleapis.com/pubsite_prod_rev_demo",
);

function writeText(relativePath, text) {
  const file = path.join(fixturesDir, relativePath);
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, text);
}

function writeUtf16(relativePath, text) {
  const body = Buffer.from(text, "utf16le");
  const file = path.join(fixturesDir, relativePath);
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, Buffer.concat([Buffer.from([0xff, 0xfe]), body]));
}

function csvText(header, rows) {
  return [header.join(","), ...rows.map((row) => row.map(csvField).join(","))].join("\r\n") + "\r\n";
}

function csvField(value) {
  return /[",\r\n]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value;
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let index = 0; index < 256; index += 1) {
    let value = index;
    for (let bit = 0; bit < 8; bit += 1) {
      value = (value & 1) === 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
    }
    table[index] = value >>> 0;
  }
  return table;
})();

function crc32(data) {
  let value = 0xffffffff;
  for (const byte of data) {
    value = CRC_TABLE[(value ^ byte) & 0xff] ^ (value >>> 8);
  }
  return (value ^ 0xffffffff) >>> 0;
}

function zipSingle(name, data) {
  const nameBytes = Buffer.from(name, "utf8");
  const compressed = deflateRawSync(data);
  const crc = crc32(data);
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(20, 4);
  local.writeUInt16LE(0x0800, 6);
  local.writeUInt16LE(8, 8);
  local.writeUInt16LE(0, 10);
  local.writeUInt16LE(0x21, 12);
  local.writeUInt32LE(crc, 14);
  local.writeUInt32LE(compressed.length, 18);
  local.writeUInt32LE(data.length, 22);
  local.writeUInt16LE(nameBytes.length, 26);
  local.writeUInt16LE(0, 28);
  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50, 0);
  central.writeUInt16LE(20, 4);
  central.writeUInt16LE(20, 6);
  central.writeUInt16LE(0x0800, 8);
  central.writeUInt16LE(8, 10);
  central.writeUInt16LE(0, 12);
  central.writeUInt16LE(0x21, 14);
  central.writeUInt32LE(crc, 16);
  central.writeUInt32LE(compressed.length, 20);
  central.writeUInt32LE(data.length, 24);
  central.writeUInt16LE(nameBytes.length, 28);
  central.writeUInt16LE(0, 30);
  central.writeUInt16LE(0, 32);
  central.writeUInt16LE(0, 34);
  central.writeUInt16LE(0, 36);
  central.writeUInt32LE(0, 38);
  central.writeUInt32LE(0, 42);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(1, 8);
  eocd.writeUInt16LE(1, 10);
  eocd.writeUInt32LE(central.length + nameBytes.length, 12);
  eocd.writeUInt32LE(local.length + nameBytes.length + compressed.length, 16);
  eocd.writeUInt16LE(0, 20);
  return Buffer.concat([local, nameBytes, compressed, central, nameBytes, eocd]);
}

const installsHeader = [
  "Date",
  "Package Name",
  "Current Device Installs",
  "Installs on active devices",
  "Daily Device Installs",
  "Daily Device Uninstalls",
  "Daily Device Upgrades",
  "Current User Installs",
  "Total User Installs",
  "Daily User Installs",
  "Daily User Uninstalls",
];

writeUtf16(
  "stats/installs/installs_com.example.app_202611_overview.csv",
  csvText(installsHeader, [
    ["2026-11-01", "com.example.app", 42000, 41800, 120, 30, 15, 45000, 5100, 110, 28],
    ["2026-11-02", "com.example.app", 42300, 42000, 110, 31, 16, 45200, 5210, 105, 29],
    ["2026-11-03", "com.example.app", 42100, 41900, 100, 29, 14, 45300, 5310, 98, 27],
    ["2026-11-04", "com.example.app", 42500, 42200, 130, 33, 18, 45600, 5440, 120, 31],
    ["2026-11-05", "com.example.app", 43000, 42600, 140, 35, 20, 46000, 5580, 130, 33],
    ["2026-11-06", "com.example.app", 42800, 42400, 125, 30, 17, 45800, 5705, 115, 28],
    ["2026-11-07", "com.example.app", 43100, 42700, 118, 32, 15, 46100, 5823, 108, 30],
  ]),
);

writeUtf16(
  "stats/installs/installs_com.example.app_202612_overview.csv",
  csvText(installsHeader, [
    ["2026-12-01", "com.example.app", 45000, 44800, 140, 38, 20, 48000, 10000, 140, 36],
    ["2026-12-02", "com.example.app", 45500, 45200, 150, 40, 22, 48500, 10150, 150, 38],
    ["2026-12-03", "com.example.app", 45700, 45500, 145, 37, 19, 48700, 10295, 145, 35],
    ["2026-12-04", "com.example.app", 46200, 45900, 160, 42, 24, 49200, 10455, 160, 40],
    ["2026-12-05", "com.example.app", 46500, 46200, 155, 41, 23, 49400, 10610, 155, 39],
    ["2026-12-06", "com.example.app", 47100, 46800, 170, 45, 25, 49900, 10780, 170, 43],
    ["2026-12-07", "com.example.app", 47600, 47300, 165, 44, 24, 50300, 10945, 165, 42],
  ]),
);

const installsCountryHeader = [
  "Date",
  "Package Name",
  "Country",
  "Current Device Installs",
  "Installs on active devices",
  "Daily Device Installs",
  "Daily Device Uninstalls",
  "Daily Device Upgrades",
  "Current User Installs",
  "Total User Installs",
  "Daily User Installs",
  "Daily User Uninstalls",
];

writeUtf16(
  "stats/installs/installs_com.example.app_202611_country.csv",
  csvText(installsCountryHeader, [
    ["2026-11-01", "com.example.app", "US", 30000, 29000, 80, 18, 10, 32000, 3800, 75, 17],
    ["2026-11-02", "com.example.app", "US", 30200, 29200, 75, 19, 11, 32200, 3900, 70, 18],
    ["2026-11-03", "com.example.app", "US", 30100, 29100, 68, 17, 9, 32100, 4000, 65, 16],
    ["2026-11-04", "com.example.app", "US", 30500, 29500, 90, 21, 12, 32500, 4100, 82, 20],
    ["2026-11-05", "com.example.app", "US", 30800, 29800, 96, 22, 13, 32800, 4200, 88, 21],
    ["2026-11-01", "com.example.app", "VN", 12000, 11500, 40, 12, 5, 13000, 1300, 35, 11],
    ["2026-11-02", "com.example.app", "VN", 12100, 11600, 35, 12, 5, 13100, 1310, 35, 11],
    ["2026-11-03", "com.example.app", "VN", 12000, 11500, 32, 12, 5, 13000, 1300, 33, 11],
    ["2026-11-04", "com.example.app", "VN", 12000, 11500, 40, 12, 6, 13000, 1300, 38, 11],
    ["2026-11-05", "com.example.app", "VN", 12200, 11700, 44, 13, 7, 13200, 1320, 42, 12],
  ]),
);

writeUtf16(
  "stats/installs/installs_com.example.app_202612_country.csv",
  csvText(installsCountryHeader, [
    ["2026-12-01", "com.example.app", "US", 33000, 32500, 95, 22, 13, 35000, 7200, 90, 21],
    ["2026-12-02", "com.example.app", "US", 33300, 32800, 100, 24, 14, 35300, 7300, 95, 23],
    ["2026-12-03", "com.example.app", "US", 33400, 32900, 98, 21, 12, 35400, 7400, 92, 20],
    ["2026-12-04", "com.example.app", "US", 33900, 33400, 110, 25, 16, 35900, 7500, 104, 24],
    ["2026-12-05", "com.example.app", "US", 34200, 33700, 105, 24, 15, 36200, 7600, 100, 23],
    ["2026-12-01", "com.example.app", "VN", 13000, 12700, 45, 14, 7, 13800, 2800, 42, 13],
    ["2026-12-02", "com.example.app", "VN", 13200, 12900, 50, 15, 8, 14000, 2850, 48, 14],
    ["2026-12-03", "com.example.app", "VN", 13300, 13000, 47, 15, 7, 14100, 2895, 45, 14],
    ["2026-12-04", "com.example.app", "VN", 13500, 13200, 50, 16, 8, 14300, 2955, 48, 15],
    ["2026-12-05", "com.example.app", "VN", 13700, 13400, 53, 17, 9, 14500, 3020, 50, 16],
  ]),
);

const ratingsHeader = ["Date", "Package Name", "Daily Average Rating", "Total Average Rating"];

writeUtf16(
  "stats/ratings/ratings_com.example.app_202611_overview.csv",
  csvText(ratingsHeader, [
    ["2026-11-01", "com.example.app", 4.2, 4.21],
    ["2026-11-02", "com.example.app", 4.3, 4.23],
    ["2026-11-03", "com.example.app", 4.1, 4.21],
    ["2026-11-04", "com.example.app", 4.4, 4.24],
    ["2026-11-05", "com.example.app", 4.35, 4.25],
    ["2026-11-06", "com.example.app", 4.5, 4.28],
    ["2026-11-07", "com.example.app", 4.4, 4.29],
  ]),
);

writeUtf16(
  "stats/ratings/ratings_com.example.app_202612_overview.csv",
  csvText(ratingsHeader, [
    ["2026-12-01", "com.example.app", 4.4, 4.31],
    ["2026-12-02", "com.example.app", 4.5, 4.33],
    ["2026-12-03", "com.example.app", 4.45, 4.34],
    ["2026-12-04", "com.example.app", 4.6, 4.37],
    ["2026-12-05", "com.example.app", 4.55, 4.39],
    ["2026-12-06", "com.example.app", 4.6, 4.41],
    ["2026-12-07", "com.example.app", 4.7, 4.43],
  ]),
);

const storeHeader = [
  "Date",
  "Package Name",
  "Country",
  "Store listing acquisitions",
  "Store listing visitors",
  "Store listing conversion rate",
];

writeUtf16(
  "stats/store_performance/store_performance_com.example.app_202611_country.csv",
  csvText(storeHeader, [
    ["2026-11-01", "com.example.app", "US", 120, 1800, "6.67%"],
    ["2026-11-02", "com.example.app", "US", 115, 1750, "6.57%"],
    ["2026-11-03", "com.example.app", "US", 110, 1700, "6.47%"],
    ["2026-11-04", "com.example.app", "US", 130, 1900, "6.84%"],
    ["2026-11-05", "com.example.app", "US", 125, 1850, "6.76%"],
    ["2026-11-01", "com.example.app", "VN", 60, 900, "6.67%"],
    ["2026-11-02", "com.example.app", "VN", 58, 880, "6.59%"],
    ["2026-11-03", "com.example.app", "VN", 55, 860, "6.40%"],
    ["2026-11-04", "com.example.app", "VN", 62, 920, "6.74%"],
    ["2026-11-05", "com.example.app", "VN", 61, 910, "6.70%"],
  ]),
);

writeUtf16(
  "stats/store_performance/store_performance_com.example.app_202612_country.csv",
  csvText(storeHeader, [
    ["2026-12-01", "com.example.app", "US", 150, 2100, "7.14%"],
    ["2026-12-02", "com.example.app", "US", 155, 2150, "7.21%"],
    ["2026-12-03", "com.example.app", "US", 148, 2080, "7.12%"],
    ["2026-12-04", "com.example.app", "US", 160, 2200, "7.27%"],
    ["2026-12-05", "com.example.app", "US", 158, 2180, "7.25%"],
    ["2026-12-01", "com.example.app", "VN", 70, 1000, "7.00%"],
    ["2026-12-02", "com.example.app", "VN", 72, 1020, "7.06%"],
    ["2026-12-03", "com.example.app", "VN", 68, 990, "6.87%"],
    ["2026-12-04", "com.example.app", "VN", 75, 1050, "7.14%"],
    ["2026-12-05", "com.example.app", "VN", 74, 1040, "7.12%"],
  ]),
);

const trafficSourceHeader = [
  "Date",
  "Package name",
  "Traffic source",
  "Search term",
  "UTM source",
  "UTM campaign",
  "Store listing acquisitions",
  "Store listing visitors",
  "Store listing conversion rate",
];

writeUtf16(
  "stats/store_performance/store_performance_com.example.app_202612_traffic_source.csv",
  csvText(trafficSourceHeader, [
    ["2026-12-01", "com.example.app", "Google Search", "crash monitor", "", "", 500, 4000, "12.50%"],
    ["2026-12-01", "com.example.app", "Play Store browse", "", "", "", 800, 7000, "11.43%"],
    ["2026-12-02", "com.example.app", "Google Search", "crash monitor", "", "", 510, 4050, "12.59%"],
  ]),
);

const crashesHeader = ["Date", "Package Name", "Daily Crashes", "Daily ANRs"];

writeUtf16(
  "stats/crashes/crashes_com.example.app_202612_overview.csv",
  csvText(crashesHeader, [
    ["2026-12-01", "com.example.app", 42, 12],
    ["2026-12-02", "com.example.app", 45, 13],
    ["2026-12-03", "com.example.app", 41, 11],
    ["2026-12-04", "com.example.app", 48, 14],
    ["2026-12-05", "com.example.app", 50, 15],
    ["2026-12-06", "com.example.app", 47, 13],
    ["2026-12-07", "com.example.app", 52, 16],
  ]),
);

const subscriptionsHeader = [
  "Date",
  "Package Name",
  "Product ID",
  "Country",
  "New Subscriptions",
  "Canceled Subscriptions",
  "Active Subscriptions",
  "Base Plan ID",
  "Offer ID",
];

writeUtf16(
  "financial-stats/subscriptions/subscriptions_com.example.app_premium_202611_country.csv",
  csvText(subscriptionsHeader, [
    ["2026-11-01", "com.example.app", "premium", "US", 12, 3, 400, "monthly", "base"],
    ["2026-11-01", "com.example.app", "premium", "VN", 5, 1, 150, "monthly", "base"],
    ["2026-11-02", "com.example.app", "premium", "US", 10, 2, 408, "monthly", "base"],
    ["2026-11-02", "com.example.app", "premium", "VN", 4, 2, 153, "monthly", "base"],
  ]),
);

const earningsHeader = [
  "Transaction Date",
  "Transaction Time",
  "Tax Type",
  "Transaction Type",
  "Refund Type",
  "Product Title",
  "Package ID",
  "Product Type",
  "SKU ID",
  "Hardware",
  "Buyer Country",
  "Buyer State",
  "Buyer Postcode",
  "Buyer Currency",
  "Amount (Buyer Currency)",
  "Currency Conversion Rate",
  "Merchant Currency",
  "Amount (Merchant Currency)",
];

const earningsCsv = csvText(earningsHeader, [
  [
    "Nov 3, 2026", "10:15:00", "", "Charge", "", "Premium", "com.example.app", "subs",
    "premium", "", "US", "CA", "94105", "USD", 12.99, 1, "USD", 12.99,
  ],
  [
    "Nov 3, 2026", "10:15:01", "", "Google fee", "", "Premium", "com.example.app", "subs",
    "premium", "", "US", "CA", "94105", "USD", -3.9, 1, "USD", -3.9,
  ],
  [
    "Nov 5, 2026", "08:00:00", "", "Charge", "", "Premium", "com.example.app", "subs",
    "premium", "", "VN", "", "", "VND", 125000, 0.00004, "USD", 5,
  ],
  [
    "Nov 6, 2026", "11:30:00", "", "Charge refund", "", "Premium", "com.example.app", "subs",
    "premium", "", "US", "CA", "94105", "USD", -12.99, 1, "USD", -12.99,
  ],
  [
    "Nov 6, 2026", "11:30:01", "", "Tax", "", "Premium", "com.example.app", "subs",
    "premium", "", "US", "CA", "94105", "USD", -1.1, 1, "USD", -1.1,
  ],
  [
    "Nov 7, 2026", "09:00:00", "", "Charge", "", "Other", "com.example.other", "subs",
    "other", "", "US", "WA", "98101", "USD", 99, 1, "USD", 99,
  ],
  [
    "Nov 8, 2026", "14:20:00", "", "Charge", "", "Premium", "com.example.app", "subs",
    "premium", "", "US", "NY", "10001", "USD", 7.5, 1, "USD", 7.5,
  ],
  [
    "Nov 9, 2026", "15:45:00", "", "Google fee", "", "Premium", "com.example.app", "subs",
    "premium", "", "US", "NY", "10001", "USD", -2.25, 1, "USD", -2.25,
  ],
]);

rmSync(path.join(fixturesDir, "earnings/earnings_202611_1234567890-1.zip"), { force: true });
const earningsZip = zipSingle("earnings_202611.csv", Buffer.from(earningsCsv, "utf8"));
const earningsZipFile = path.join(fixturesDir, "earnings/earnings_202611.zip");
mkdirSync(path.dirname(earningsZipFile), { recursive: true });
writeFileSync(earningsZipFile, earningsZip);

function listingItem(name, updated, size) {
  return { name, updated, size };
}

function writeListing(relativeDir, items) {
  writeText(path.join(relativeDir, "_listing.json"), JSON.stringify({ items }, null, 2) + "\n");
}

writeListing("stats/installs", [
  listingItem(
    "stats/installs/installs_com.example.app_202611_country.csv",
    "2026-12-04T06:15:00.000Z",
    "1204",
  ),
  listingItem(
    "stats/installs/installs_com.example.app_202611_device.csv",
    "2026-12-04T06:15:01.000Z",
    "988",
  ),
  listingItem(
    "stats/installs/installs_com.example.app_202611_overview.csv",
    "2026-12-04T06:15:02.000Z",
    "1132",
  ),
  listingItem(
    "stats/installs/installs_com.example.app_202612_country.csv",
    "2026-12-11T06:15:00.000Z",
    "1204",
  ),
  listingItem(
    "stats/installs/installs_com.example.app_202612_overview.csv",
    "2026-12-11T06:15:02.000Z",
    "1132",
  ),
  listingItem(
    "stats/installs/installs_com.example.app_202609_overview.csv",
    "2026-10-04T06:15:02.000Z",
    "1100",
  ),
  listingItem(
    "stats/installs/installs_com.example.other_202612_overview.csv",
    "2026-12-11T06:15:02.000Z",
    "1090",
  ),
]);

writeListing("stats/ratings", [
  listingItem(
    "stats/ratings/ratings_com.example.app_202611_overview.csv",
    "2026-12-04T06:16:00.000Z",
    "512",
  ),
  listingItem(
    "stats/ratings/ratings_com.example.app_202612_overview.csv",
    "2026-12-11T06:16:00.000Z",
    "512",
  ),
]);

writeListing("stats/store_performance", [
  listingItem(
    "stats/store_performance/store_performance_com.example.app_202611_country.csv",
    "2026-12-04T06:17:00.000Z",
    "890",
  ),
  listingItem(
    "stats/store_performance/store_performance_com.example.app_202612_country.csv",
    "2026-12-11T06:17:00.000Z",
    "890",
  ),
  listingItem(
    "stats/store_performance/store_performance_com.example.app_202612_traffic_source.csv",
    "2026-12-11T06:17:01.000Z",
    "760",
  ),
]);

writeListing("stats/crashes", [
  listingItem(
    "stats/crashes/crashes_com.example.app_202612_overview.csv",
    "2026-12-11T06:18:00.000Z",
    "420",
  ),
]);

writeListing("financial-stats/subscriptions", [
  listingItem(
    "financial-stats/subscriptions/subscriptions_com.example.app_premium_202611_country.csv",
    "2026-12-04T06:19:00.000Z",
    "640",
  ),
]);

writeListing("earnings", [
  listingItem(
    "earnings/earnings_202609_1234567890-1.zip",
    "2026-10-06T09:00:00.000Z",
    "620",
  ),
  listingItem("earnings/earnings_202611.zip", "2026-12-06T09:00:00.000Z", "640"),
]);

console.log(`Wrote reports fixtures under ${fixturesDir}`);
