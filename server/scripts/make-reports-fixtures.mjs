import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { deflateRawSync } from "node:zlib";

const scriptsDir = path.dirname(fileURLToPath(import.meta.url));
const fixturesDir = path.resolve(
  scriptsDir,
  "../../plugins/play-console-insights/server/fixtures/storage.googleapis.com/pubsite_prod_rev_demo",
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
  "Daily Device Installs",
  "Daily Device Uninstalls",
  "Daily Device Upgrades",
  "Total User Installs",
  "Daily User Installs",
  "Daily User Uninstalls",
  "Active Device Installs",
  "Install events",
  "Update events",
  "Uninstall events",
];

writeUtf16(
  "stats/installs/installs_com.example.app_202611_overview.csv",
  csvText(installsHeader, [
    ["2026-11-01", "com.example.app", 120, 30, 15, 5100, 110, 28, 42000, 120, 15, 30],
    ["2026-11-02", "com.example.app", 110, 31, 16, 5210, 105, 29, 42300, 110, 16, 31],
    ["2026-11-03", "com.example.app", 100, 29, 14, 5310, 98, 27, 42100, 100, 14, 29],
    ["2026-11-04", "com.example.app", 130, 33, 18, 5440, 120, 31, 42500, 130, 18, 33],
    ["2026-11-05", "com.example.app", 140, 35, 20, 5580, 130, 33, 43000, 140, 20, 35],
    ["2026-11-06", "com.example.app", 125, 30, 17, 5705, 115, 28, 42800, 125, 17, 30],
    ["2026-11-07", "com.example.app", 118, 32, 15, 5823, 108, 30, 43100, 118, 15, 32],
  ]),
);

writeUtf16(
  "stats/installs/installs_com.example.app_202612_overview.csv",
  csvText(installsHeader, [
    ["2026-12-01", "com.example.app", 140, 38, 20, 10000, 140, 36, 45000, 140, 20, 38],
    ["2026-12-02", "com.example.app", 150, 40, 22, 10150, 150, 38, 45500, 150, 22, 40],
    ["2026-12-03", "com.example.app", 145, 37, 19, 10295, 145, 35, 45700, 145, 19, 37],
    ["2026-12-04", "com.example.app", 160, 42, 24, 10455, 160, 40, 46200, 160, 24, 42],
    ["2026-12-05", "com.example.app", 155, 41, 23, 10610, 155, 39, 46500, 155, 23, 41],
    ["2026-12-06", "com.example.app", 170, 45, 25, 10780, 170, 43, 47100, 170, 25, 45],
    ["2026-12-07", "com.example.app", 165, 44, 24, 10945, 165, 42, 47600, 165, 24, 44],
  ]),
);

const installsCountryHeader = [
  "Date",
  "Package Name",
  "Country",
  "Daily Device Installs",
  "Daily Device Uninstalls",
  "Daily User Installs",
  "Daily User Uninstalls",
  "Active Device Installs",
  "Install events",
  "Uninstall events",
];

writeUtf16(
  "stats/installs/installs_com.example.app_202611_country.csv",
  csvText(installsCountryHeader, [
    ["2026-11-01", "com.example.app", "US", 80, 18, 75, 17, 30000, 80, 18],
    ["2026-11-02", "com.example.app", "US", 75, 19, 70, 18, 30200, 75, 19],
    ["2026-11-03", "com.example.app", "US", 68, 17, 65, 16, 30100, 68, 17],
    ["2026-11-04", "com.example.app", "US", 90, 21, 82, 20, 30500, 90, 21],
    ["2026-11-05", "com.example.app", "US", 96, 22, 88, 21, 30800, 96, 22],
    ["2026-11-01", "com.example.app", "VN", 40, 12, 35, 11, 12000, 40, 12],
    ["2026-11-02", "com.example.app", "VN", 35, 12, 35, 11, 12100, 35, 12],
    ["2026-11-03", "com.example.app", "VN", 32, 12, 33, 11, 12000, 32, 12],
    ["2026-11-04", "com.example.app", "VN", 40, 12, 38, 11, 12000, 40, 12],
    ["2026-11-05", "com.example.app", "VN", 44, 13, 42, 12, 12200, 44, 13],
  ]),
);

writeUtf16(
  "stats/installs/installs_com.example.app_202612_country.csv",
  csvText(installsCountryHeader, [
    ["2026-12-01", "com.example.app", "US", 95, 22, 90, 21, 33000, 95, 22],
    ["2026-12-02", "com.example.app", "US", 100, 24, 95, 23, 33300, 100, 24],
    ["2026-12-03", "com.example.app", "US", 98, 21, 92, 20, 33400, 98, 21],
    ["2026-12-04", "com.example.app", "US", 110, 25, 104, 24, 33900, 110, 25],
    ["2026-12-05", "com.example.app", "US", 105, 24, 100, 23, 34200, 105, 24],
    ["2026-12-01", "com.example.app", "VN", 45, 14, 42, 13, 13000, 45, 14],
    ["2026-12-02", "com.example.app", "VN", 50, 15, 48, 14, 13200, 50, 15],
    ["2026-12-03", "com.example.app", "VN", 47, 15, 45, 14, 13300, 47, 15],
    ["2026-12-04", "com.example.app", "VN", 50, 16, 48, 15, 13500, 50, 16],
    ["2026-12-05", "com.example.app", "VN", 53, 17, 50, 16, 13700, 53, 17],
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
    ["2026-11-01", "com.example.app", "US", 120, 1800, 0.0667],
    ["2026-11-02", "com.example.app", "US", 115, 1750, 0.0657],
    ["2026-11-03", "com.example.app", "US", 110, 1700, 0.0647],
    ["2026-11-04", "com.example.app", "US", 130, 1900, 0.0684],
    ["2026-11-05", "com.example.app", "US", 125, 1850, 0.0676],
    ["2026-11-01", "com.example.app", "VN", 60, 900, 0.0667],
    ["2026-11-02", "com.example.app", "VN", 58, 880, 0.0659],
    ["2026-11-03", "com.example.app", "VN", 55, 860, 0.064],
    ["2026-11-04", "com.example.app", "VN", 62, 920, 0.0674],
    ["2026-11-05", "com.example.app", "VN", 61, 910, 0.067],
  ]),
);

writeUtf16(
  "stats/store_performance/store_performance_com.example.app_202612_country.csv",
  csvText(storeHeader, [
    ["2026-12-01", "com.example.app", "US", 150, 2100, 0.0714],
    ["2026-12-02", "com.example.app", "US", 155, 2150, 0.0721],
    ["2026-12-03", "com.example.app", "US", 148, 2080, 0.0712],
    ["2026-12-04", "com.example.app", "US", 160, 2200, 0.0727],
    ["2026-12-05", "com.example.app", "US", 158, 2180, 0.0725],
    ["2026-12-01", "com.example.app", "VN", 70, 1000, 0.07],
    ["2026-12-02", "com.example.app", "VN", 72, 1020, 0.0706],
    ["2026-12-03", "com.example.app", "VN", 68, 990, 0.0687],
    ["2026-12-04", "com.example.app", "VN", 75, 1050, 0.0714],
    ["2026-12-05", "com.example.app", "VN", 74, 1040, 0.0712],
  ]),
);

const earningsHeader = [
  "Transaction Date",
  "Transaction Type",
  "Product id",
  "Buyer Country",
  "Merchant Currency",
  "Amount (Merchant Currency)",
];

const earningsCsv = csvText(earningsHeader, [
  ["Nov 3, 2026", "Charge", "com.example.app", "US", "USD", 12.99],
  ["Nov 3, 2026", "Google fee", "com.example.app", "US", "USD", -3.9],
  ["Nov 5, 2026", "Charge", "com.example.app", "VN", "USD", 5],
  ["Nov 6, 2026", "Charge refund", "com.example.app", "US", "USD", -12.99],
  ["Nov 6, 2026", "Tax", "com.example.app", "US", "USD", -1.1],
  ["Nov 7, 2026", "Charge", "com.example.other", "US", "USD", 99],
  ["Nov 8, 2026", "Charge", "com.example.app", "US", "USD", 7.5],
  ["Nov 9, 2026", "Google fee", "com.example.app", "US", "USD", -2.25],
]);

const earningsZip = zipSingle("earnings_202611.csv", Buffer.from(earningsCsv, "utf8"));
const earningsZipFile = path.join(fixturesDir, "earnings/earnings_202611_1234567890-1.zip");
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
]);

writeListing("earnings", [
  listingItem(
    "earnings/earnings_202609_1234567890-1.zip",
    "2026-10-06T09:00:00.000Z",
    "620",
  ),
  listingItem(
    "earnings/earnings_202611_1234567890-1.zip",
    "2026-12-06T09:00:00.000Z",
    "640",
  ),
]);

console.log(`Wrote reports fixtures under ${fixturesDir}`);
