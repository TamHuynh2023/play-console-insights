// why: bundled CommonJS dependencies expect require, __dirname and __filename.
import { createRequire as __playInsightsCreateRequire } from 'node:module';
import { fileURLToPath as __playInsightsFileURLToPath } from 'node:url';
import { dirname as __playInsightsDirname } from 'node:path';
const require = __playInsightsCreateRequire(import.meta.url);
const __filename = __playInsightsFileURLToPath(import.meta.url);
const __dirname = __playInsightsDirname(__filename);
import "./chunk-ULITBZ6W.js";

// node_modules/fflate/esm/index.mjs
import { createRequire } from "module";
var require2 = createRequire("/");
var _a;
var Worker;
var isMarkedAsUntransferable;
try {
  _a = require2("worker_threads"), Worker = _a.Worker, isMarkedAsUntransferable = _a.isMarkedAsUntransferable;
} catch (e) {
}
var u8 = Uint8Array;
var u16 = Uint16Array;
var i32 = Int32Array;
var fleb = new u8([
  0,
  0,
  0,
  0,
  0,
  0,
  0,
  0,
  1,
  1,
  1,
  1,
  2,
  2,
  2,
  2,
  3,
  3,
  3,
  3,
  4,
  4,
  4,
  4,
  5,
  5,
  5,
  5,
  0,
  /* unused */
  0,
  0,
  /* impossible */
  0
]);
var fdeb = new u8([
  0,
  0,
  0,
  0,
  1,
  1,
  2,
  2,
  3,
  3,
  4,
  4,
  5,
  5,
  6,
  6,
  7,
  7,
  8,
  8,
  9,
  9,
  10,
  10,
  11,
  11,
  12,
  12,
  13,
  13,
  /* unused */
  0,
  0
]);
var clim = new u8([16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15]);
var freb = function(eb, start) {
  var b = new u16(31);
  for (var i = 0; i < 31; ++i) {
    b[i] = start += 1 << eb[i - 1];
  }
  var r = new i32(b[30]);
  for (var i = 1; i < 30; ++i) {
    for (var j = b[i]; j < b[i + 1]; ++j) {
      r[j] = j - b[i] << 5 | i;
    }
  }
  return { b, r };
};
var _a = freb(fleb, 2);
var fl = _a.b;
var revfl = _a.r;
fl[28] = 258, revfl[258] = 28;
var _b = freb(fdeb, 0);
var fd = _b.b;
var revfd = _b.r;
var rev = new u16(32768);
for (i = 0; i < 32768; ++i) {
  x = (i & 43690) >> 1 | (i & 21845) << 1;
  x = (x & 52428) >> 2 | (x & 13107) << 2;
  x = (x & 61680) >> 4 | (x & 3855) << 4;
  rev[i] = ((x & 65280) >> 8 | (x & 255) << 8) >> 1;
}
var x;
var i;
var hMap = (function(cd, mb, r) {
  var s = cd.length;
  var i = 0;
  var l = new u16(mb);
  for (; i < s; ++i) {
    if (cd[i])
      ++l[cd[i] - 1];
  }
  var le = new u16(mb);
  for (i = 1; i < mb; ++i) {
    le[i] = le[i - 1] + l[i - 1] << 1;
  }
  var co;
  if (r) {
    co = new u16(1 << mb);
    var rvb = 15 - mb;
    for (i = 0; i < s; ++i) {
      if (cd[i]) {
        var sv = i << 4 | cd[i];
        var r_1 = mb - cd[i];
        var v = le[cd[i] - 1]++ << r_1;
        for (var m = v | (1 << r_1) - 1; v <= m; ++v) {
          co[rev[v] >> rvb] = sv;
        }
      }
    }
  } else {
    co = new u16(s);
    for (i = 0; i < s; ++i) {
      if (cd[i]) {
        co[i] = rev[le[cd[i] - 1]++] >> 15 - cd[i];
      }
    }
  }
  return co;
});
var flt = new u8(288);
for (i = 0; i < 144; ++i)
  flt[i] = 8;
var i;
for (i = 144; i < 256; ++i)
  flt[i] = 9;
var i;
for (i = 256; i < 280; ++i)
  flt[i] = 7;
var i;
for (i = 280; i < 288; ++i)
  flt[i] = 8;
var i;
var fdt = new u8(32);
for (i = 0; i < 32; ++i)
  fdt[i] = 5;
var i;
var flrm = /* @__PURE__ */ hMap(flt, 9, 1);
var fdrm = /* @__PURE__ */ hMap(fdt, 5, 1);
var max = function(a) {
  var m = a[0];
  for (var i = 1; i < a.length; ++i) {
    if (a[i] > m)
      m = a[i];
  }
  return m;
};
var bits = function(d, p, m) {
  var o = p / 8 | 0;
  return (d[o] | d[o + 1] << 8) >> (p & 7) & m;
};
var bits16 = function(d, p) {
  var o = p / 8 | 0;
  return (d[o] | d[o + 1] << 8 | d[o + 2] << 16) >> (p & 7);
};
var shft = function(p) {
  return (p + 7) / 8 | 0;
};
var slc = function(v, s, e) {
  if (s == null || s < 0)
    s = 0;
  if (e == null || e > v.length)
    e = v.length;
  return new u8(v.subarray(s, e));
};
var ec = [
  "unexpected EOF",
  "invalid block type",
  "invalid length/literal",
  "invalid distance",
  "stream finished",
  "no stream handler",
  ,
  // determined by compression function
  "no callback",
  "invalid UTF-8 data",
  "invalid extra field",
  "date not in range 1980-2099",
  "filename too long",
  "stream finishing",
  "invalid zip data",
  // determined by unknown compression method
  "comment too long"
];
var err = function(ind, msg, nt) {
  var e = new Error(msg || ec[ind]);
  e.code = ind;
  if (Error.captureStackTrace)
    Error.captureStackTrace(e, err);
  if (!nt)
    throw e;
  return e;
};
var inflt = function(dat, st, buf, dict) {
  var sl = dat.length, dl = dict ? dict.length : 0, tbts = sl * 8;
  var noBuf = !buf, fst = st.i;
  var resize = noBuf || fst != 2;
  var final = st.f || 0, pos = st.p || 0, bt = st.b || 0, lm = st.l, dm = st.d, lbt = st.m, dbt = st.n;
  if (!sl || final && !lm)
    return noBuf ? new u8(0) : buf.subarray(0, st.b || 0);
  if (noBuf)
    buf = new u8(sl * 3);
  var cbuf = function(l2) {
    var bl = buf.length;
    if (l2 > bl) {
      var nbuf = new u8(Math.max(bl * 2, l2));
      nbuf.set(buf);
      buf = nbuf;
    }
  };
  do {
    if (!lm) {
      final = bits(dat, pos, 1);
      var type = bits(dat, pos + 1, 3);
      pos += 3;
      if (!type) {
        var s = shft(pos) + 4, l = dat[s - 4] | dat[s - 3] << 8, t = s + l;
        if (t > sl) {
          if (fst)
            err(0);
          break;
        }
        if (resize)
          cbuf(bt + l);
        buf.set(dat.subarray(s, Math.min(t, s + buf.length - bt)), bt);
        st.b = bt += l, st.p = pos = t * 8, st.f = final;
        continue;
      } else if (type == 1)
        lm = flrm, dm = fdrm, lbt = 9, dbt = 5;
      else if (type == 2) {
        var hLit = bits(dat, pos, 31) + 257, hcLen = bits(dat, pos + 10, 15) + 4;
        var tl = hLit + bits(dat, pos + 5, 31) + 1;
        pos += 14;
        var ldt = new u8(tl);
        var clt = new u8(19);
        for (var i = 0; i < hcLen; ++i) {
          clt[clim[i]] = bits(dat, pos + i * 3, 7);
        }
        pos += hcLen * 3;
        var clb = max(clt), clbmsk = (1 << clb) - 1;
        var clm = hMap(clt, clb, 1);
        for (var i = 0; i < tl; ) {
          var r = clm[bits(dat, pos, clbmsk)];
          pos += r & 15;
          var s = r >> 4;
          if (s < 16) {
            ldt[i++] = s;
          } else {
            var c = 0, n = 0;
            if (s == 16)
              n = 3 + bits(dat, pos, 3), pos += 2, c = ldt[i - 1];
            else if (s == 17)
              n = 3 + bits(dat, pos, 7), pos += 3;
            else if (s == 18)
              n = 11 + bits(dat, pos, 127), pos += 7;
            while (n--)
              ldt[i++] = c;
          }
        }
        var lt = ldt.subarray(0, hLit), dt = ldt.subarray(hLit);
        lbt = max(lt);
        dbt = max(dt);
        lm = hMap(lt, lbt, 1);
        dm = hMap(dt, dbt, 1);
      } else
        err(1);
      if (pos > tbts) {
        if (fst)
          err(0);
        break;
      }
    }
    if (resize)
      cbuf(bt + 131072);
    var lms = (1 << lbt) - 1, dms = (1 << dbt) - 1;
    var lpos = pos;
    for (; ; lpos = pos) {
      var c = lm[bits16(dat, pos) & lms], sym = c >> 4;
      pos += c & 15;
      if (pos > tbts) {
        if (fst)
          err(0);
        break;
      }
      if (!c)
        err(2);
      if (sym < 256)
        buf[bt++] = sym;
      else if (sym == 256) {
        lpos = pos, lm = null;
        break;
      } else {
        var add = sym - 254;
        if (sym > 264) {
          var i = sym - 257, b = fleb[i];
          add = bits(dat, pos, (1 << b) - 1) + fl[i];
          pos += b;
        }
        var d = dm[bits16(dat, pos) & dms], dsym = d >> 4;
        if (!d)
          err(3);
        pos += d & 15;
        var dt = fd[dsym];
        if (dsym > 3) {
          var b = fdeb[dsym];
          dt += bits16(dat, pos) & (1 << b) - 1, pos += b;
        }
        if (pos > tbts) {
          if (fst)
            err(0);
          break;
        }
        if (resize)
          cbuf(bt + 131072);
        var end = bt + add;
        if (bt < dt) {
          var shift = dl - dt, dend = Math.min(dt, end);
          if (shift + bt < 0)
            err(3);
          for (; bt < dend; ++bt)
            buf[bt] = dict[shift + bt];
        }
        for (; bt < end; ++bt)
          buf[bt] = buf[bt - dt];
      }
    }
    st.l = lm, st.p = lpos, st.b = bt, st.f = final;
    if (lm)
      final = 1, st.m = lbt, st.d = dm, st.n = dbt;
  } while (!final && (resize || bt < buf.length));
  return bt != buf.length && noBuf ? slc(buf, 0, bt) : buf.subarray(0, bt);
};
var et = /* @__PURE__ */ new u8(0);
var b2 = function(d, b) {
  return d[b] | d[b + 1] << 8;
};
var b4 = function(d, b) {
  return (d[b] | d[b + 1] << 8 | d[b + 2] << 16 | d[b + 3] << 24) >>> 0;
};
var b8 = function(d, b) {
  return b4(d, b) + b4(d, b + 4) * 4294967296;
};
function inflateSync(data, opts) {
  return inflt(data, { i: 2 }, opts && opts.out, opts && opts.dictionary);
}
var td = typeof TextDecoder != "undefined" && /* @__PURE__ */ new TextDecoder();
var tds = 0;
try {
  td.decode(et, { stream: true });
  tds = 1;
} catch (e) {
}
var dutf8 = function(d) {
  for (var r = "", i = 0; ; ) {
    var c = d[i++];
    var eb = (c > 127) + (c > 223) + (c > 239);
    if (i + eb > d.length)
      return { s: r, r: slc(d, i - 1) };
    if (!eb)
      r += String.fromCharCode(c);
    else if (eb == 3) {
      c = ((c & 15) << 18 | (d[i++] & 63) << 12 | (d[i++] & 63) << 6 | d[i++] & 63) - 65536, r += String.fromCharCode(55296 | c >> 10, 56320 | c & 1023);
    } else if (eb & 1)
      r += String.fromCharCode((c & 31) << 6 | d[i++] & 63);
    else
      r += String.fromCharCode((c & 15) << 12 | (d[i++] & 63) << 6 | d[i++] & 63);
  }
};
function strFromU8(dat, latin1) {
  if (latin1) {
    var r = "";
    for (var i = 0; i < dat.length; i += 16384)
      r += String.fromCharCode.apply(null, dat.subarray(i, i + 16384));
    return r;
  } else if (td) {
    return td.decode(dat);
  } else {
    var _a2 = dutf8(dat), s = _a2.s, r = _a2.r;
    if (r.length)
      err(8);
    return s;
  }
}
var slzh = function(d, b) {
  return b + 30 + b2(d, b + 26) + b2(d, b + 28);
};
var dzs = function(d, u, c) {
  return u ? strFromU8(d) : c ? c(d) : strFromU8(d, true);
};
var rzd = function(e) {
  return new Date((e >> 25) + 1980, (e >> 21 & 15) - 1, e >> 16 & 31, e >> 11 & 31, e >> 5 & 63, (e & 31) << 1);
};
var zh = function(d, b, c) {
  var fnl = b2(d, b + 28), efl = b2(d, b + 30), fn = dzs(d.subarray(b + 46, b + 46 + fnl), b2(d, b + 8) & 2048, c), es = b + 46 + fnl;
  var _a2 = z64hs(d, es, efl, b4(d, b + 20), b4(d, b + 24), b4(d, b + 42)), sc = _a2[0], su = _a2[1], off = _a2[2];
  return [b2(d, b + 10), rzd(b4(d, b + 12)), sc, su, fn, es + efl + b2(d, b + 32), b4(d, b + 38), off];
};
var z64hs = function(d, b, l, sc, su, off) {
  var nsc = sc == 4294967295, nsu = su == 4294967295, noff = off == 4294967295, e = b + l;
  var nf = nsc + nsu + noff;
  if (nf) {
    for (; b + 4 < e; b += 4 + b2(d, b + 2)) {
      if (b2(d, b) == 1) {
        return [
          nsc ? b8(d, b + 4 + 8 * nsu) : sc,
          nsu ? b8(d, b + 4) : su,
          noff ? b8(d, b + 4 + 8 * (nsu + nsc)) : off,
          1
        ];
      }
    }
  }
  return [sc, su, off, 0];
};
function unzipSync(data, opts) {
  var files = /* @__PURE__ */ Object.create(null);
  var l = data.length;
  var e = l - 22;
  for (; b4(data, e) != 101010256; --e) {
    if (e < 0 || l - e > 65558)
      err(13);
  }
  ;
  var c = b2(data, e + 8);
  var o = b4(data, e + 16);
  if (b4(data, e - 20) == 117853008) {
    var ze = b8(data, e - 12);
    if (b4(data, ze) == 101075792) {
      c = b4(data, ze + 32);
      o = b8(data, ze + 48);
    }
  }
  if (!c)
    return files;
  var fltr = opts && opts.filter;
  var fnd = opts && opts.filenameDecoder;
  for (var i = 0; i < c; ++i) {
    var _a2 = zh(data, o, fnd), c_1 = _a2[0], mtm = _a2[1], sc = _a2[2], su = _a2[3], fn = _a2[4], no = _a2[5], ea = _a2[6], off = _a2[7], b = slzh(data, off);
    o = no;
    if (o > l || b + sc > l || c_1 == 8 && su > sc * 1032)
      err(13);
    if (!fltr || fltr({
      name: fn,
      compression: c_1,
      mtime: mtm,
      attrs: ea,
      size: sc,
      originalSize: su
    })) {
      if (!c_1)
        files[fn] = slc(data, b, b + sc);
      else if (c_1 == 8)
        files[fn] = inflateSync(data.subarray(b, b + sc), { out: new u8(su) });
      else
        err(14, "unknown compression type " + c_1);
    }
  }
  return files;
}

// src/reports.ts
var INSTALLS_SPEC = {
  pattern: /^stats\/installs\/installs_(.+)_(\d{6})_(overview|country|app_version)\.csv$/,
  dimensions: {
    overview: null,
    country: { name: "country", aliases: ["Country"] },
    app_version: {
      name: "app_version",
      aliases: ["App Version Code", "App Version", "Version Code"]
    }
  },
  kpis: [
    { id: "daily_device_installs", aliases: ["Daily Device Installs"] },
    { id: "daily_device_uninstalls", aliases: ["Daily Device Uninstalls"] },
    { id: "daily_device_upgrades", aliases: ["Daily Device Upgrades"] },
    { id: "daily_user_installs", aliases: ["Daily User Installs"] },
    { id: "daily_user_uninstalls", aliases: ["Daily User Uninstalls"] },
    {
      id: "active_device_installs",
      aliases: ["Installs on active devices", "Active Device Installs", "Active Devices"]
    },
    { id: "current_device_installs", aliases: ["Current Device Installs"] },
    { id: "current_user_installs", aliases: ["Current User Installs"] },
    { id: "total_user_installs", aliases: ["Total User Installs"] },
    { id: "install_events", aliases: ["Install events"], optional: true },
    { id: "uninstall_events", aliases: ["Uninstall events"], optional: true }
  ]
};
var RATINGS_SPEC = {
  pattern: /^stats\/ratings\/ratings_(.+)_(\d{6})_(overview|country|app_version)\.csv$/,
  dimensions: {
    overview: null,
    country: { name: "country", aliases: ["Country"] },
    app_version: {
      name: "app_version",
      aliases: ["App Version Code", "App Version", "Version Code"]
    }
  },
  kpis: [
    { id: "daily_average_rating", aliases: ["Daily Average Rating"] },
    { id: "total_average_rating", aliases: ["Total Average Rating"] }
  ]
};
var STORE_PERFORMANCE_SPEC = {
  pattern: /^stats\/store_performance\/store_performance_(.+)_(\d{6})_(country|traffic_source)\.csv$/,
  dimensions: {
    country: { name: "country", aliases: ["Country"] },
    traffic_source: {
      name: "traffic_source",
      aliases: ["Traffic Source", "Traffic source", "Referrer"]
    }
  },
  kpis: [
    { id: "store_listing_visitors", aliases: ["Store listing visitors"] },
    { id: "store_listing_acquisitions", aliases: ["Store listing acquisitions"] },
    {
      id: "store_listing_conversion_rate",
      aliases: ["Store listing conversion rate"],
      ratio: true
    }
  ],
  overall: {
    dimension: "country",
    sums: ["store_listing_visitors", "store_listing_acquisitions"],
    ratios: [
      {
        id: "store_listing_conversion_rate",
        numerator: "store_listing_acquisitions",
        denominator: "store_listing_visitors"
      }
    ]
  }
};
var CRASHES_SPEC = {
  pattern: /^stats\/crashes\/crashes_(.+)_(\d{6})_(overview|app_version)\.csv$/,
  dimensions: {
    overview: null,
    app_version: {
      name: "app_version",
      aliases: ["App Version Code", "App Version", "Version Code"]
    }
  },
  kpis: [
    { id: "daily_crashes", aliases: ["Daily Crashes"] },
    { id: "daily_anrs", aliases: ["Daily ANRs"] }
  ]
};
var STATS_SPECS = [
  INSTALLS_SPEC,
  RATINGS_SPEC,
  STORE_PERFORMANCE_SPEC,
  CRASHES_SPEC
];
var EARNINGS_PATTERN = /^earnings\/earnings_(\d{6})(?:_[^/]+)?\.zip$/;
var SUBSCRIPTIONS_PREFIX = "financial-stats/subscriptions/subscriptions_";
var SUBSCRIPTIONS_PATTERN = /^financial-stats\/subscriptions\/subscriptions_(.+)_(\d{6})_country\.csv$/;
var SUBSCRIPTIONS_REST = /^(.+)_(\d{6})_country\.csv$/;
var SUBSCRIPTION_KPIS = [
  { id: "new_subscriptions", aliases: ["New Subscriptions"] },
  { id: "canceled_subscriptions", aliases: ["Canceled Subscriptions"] },
  { id: "active_subscriptions", aliases: ["Active Subscriptions"] }
];
var SUBSCRIPTION_KPI_IDS = SUBSCRIPTION_KPIS.map((kpi) => kpi.id);
var LISTING_PREFIXES = [
  "stats/installs/",
  "stats/ratings/",
  "stats/store_performance/",
  "stats/crashes/",
  "financial-stats/subscriptions/",
  "earnings/"
];
var GCS_ENDPOINT = "https://storage.googleapis.com/storage/v1/b";
var MONTH_NUMBERS = {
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
  dec: 12
};
function decodeText(bytes) {
  if (bytes.length >= 2 && bytes[0] === 255 && bytes[1] === 254) {
    return new TextDecoder("utf-16le").decode(bytes.subarray(2));
  }
  const offset = bytes.length >= 3 && bytes[0] === 239 && bytes[1] === 187 && bytes[2] === 191 ? 3 : 0;
  return new TextDecoder("utf-8").decode(bytes.subarray(offset));
}
function parseCsv(bytes) {
  const text = decodeText(bytes);
  const records = [];
  let record = [];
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
    (row) => !(row.length === 1 && (row[0] ?? "") === "")
  );
  return {
    header: populated[0] ?? [],
    rows: populated.slice(1)
  };
}
function normalizeName(value) {
  return value.trim().toLowerCase().replace(/\s+/g, " ");
}
function headerIndex(table) {
  const columns = /* @__PURE__ */ new Map();
  table.header.forEach((name, index) => {
    const key = normalizeName(name);
    if (key !== "" && !columns.has(key)) {
      columns.set(key, index);
    }
  });
  return columns;
}
function findColumn(columns, aliases) {
  for (const alias of aliases) {
    const index = columns.get(normalizeName(alias));
    if (index !== void 0) {
      return index;
    }
  }
  return null;
}
function parseNumber(value, ratio = false) {
  if (value === void 0) {
    return null;
  }
  let cleaned = value.trim().replaceAll(",", "");
  if (cleaned === "") {
    return null;
  }
  const percent = cleaned.endsWith("%");
  if (percent) {
    cleaned = cleaned.slice(0, -1).trim();
  }
  const parsed = Number(cleaned);
  if (!Number.isFinite(parsed)) {
    return null;
  }
  return percent && ratio ? parsed / 100 : parsed;
}
function isoDate(year, month, day) {
  const check = new Date(Date.UTC(year, month - 1, day));
  if (check.getUTCFullYear() !== year || check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day) {
    return null;
  }
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}
function parseIsoDate(value) {
  if (value === void 0) {
    return null;
  }
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (match === null || match[1] === void 0 || match[2] === void 0 || match[3] === void 0) {
    return null;
  }
  return isoDate(Number(match[1]), Number(match[2]), Number(match[3]));
}
function parseEarningsDate(value) {
  const trimmed = value.trim();
  const iso = parseIsoDate(trimmed);
  if (iso !== null) {
    return iso;
  }
  const match = /^([A-Za-z]{3,9})\.?\s+(\d{1,2}),?\s*(\d{4})$/.exec(trimmed);
  if (match === null || match[1] === void 0 || match[2] === void 0 || match[3] === void 0) {
    return null;
  }
  const month = MONTH_NUMBERS[match[1].slice(0, 3).toLowerCase()];
  if (month === void 0) {
    return null;
  }
  return isoDate(Number(match[3]), month, Number(match[2]));
}
function parseStatsReport(spec, table, dimensionToken, app, objectName, warnings) {
  const dimension = spec.dimensions[dimensionToken];
  if (dimension === void 0) {
    return [];
  }
  const columns = headerIndex(table);
  const dateIndex = findColumn(columns, ["Date"]);
  if (dateIndex === null) {
    warnings.push(`${objectName}: missing required column Date, skipped.`);
    return [];
  }
  let dimensionIndex = null;
  if (dimension !== null) {
    const index = findColumn(columns, dimension.aliases);
    if (index === null) {
      warnings.push(`${objectName}: missing required column ${dimension.name}, skipped.`);
      return [];
    }
    dimensionIndex = index;
  }
  const kpiColumns = [];
  for (const kpi of spec.kpis) {
    const index = findColumn(columns, kpi.aliases);
    if (index === null) {
      if (kpi.optional !== true) {
        warnings.push(`${objectName}: missing required column ${kpi.aliases[0] ?? kpi.id}, skipped KPI ${kpi.id}.`);
      }
      continue;
    }
    kpiColumns.push({ id: kpi.id, index, ratio: kpi.ratio === true });
  }
  if (kpiColumns.length === 0) {
    return [];
  }
  const overall = spec.overall !== void 0 && dimension !== null && dimension.name === spec.overall.dimension ? spec.overall : null;
  const overallTotals = /* @__PURE__ */ new Map();
  const points = [];
  for (const row of table.rows) {
    const date = parseIsoDate(row[dateIndex]);
    if (date === null) {
      continue;
    }
    const dims = {};
    if (dimension !== null && dimensionIndex !== null) {
      const dimValue = (row[dimensionIndex] ?? "").trim();
      if (dimValue === "") {
        continue;
      }
      dims[dimension.name] = dimValue;
    }
    for (const kpi of kpiColumns) {
      const value = parseNumber(row[kpi.index], kpi.ratio);
      if (value === null) {
        continue;
      }
      points.push({ kpi: kpi.id, app, date, value, dims: { ...dims } });
      if (overall !== null) {
        let totals = overallTotals.get(date);
        if (totals === void 0) {
          totals = /* @__PURE__ */ new Map();
          overallTotals.set(date, totals);
        }
        totals.set(kpi.id, (totals.get(kpi.id) ?? 0) + value);
      }
    }
  }
  if (overall !== null) {
    for (const [date, totals] of overallTotals) {
      for (const id of overall.sums) {
        const total = totals.get(id);
        if (total === void 0) {
          continue;
        }
        points.push({ kpi: id, app, date, value: total, dims: {} });
      }
      for (const ratio of overall.ratios) {
        const numerator = totals.get(ratio.numerator) ?? 0;
        const denominator = totals.get(ratio.denominator) ?? 0;
        if (denominator <= 0) {
          continue;
        }
        points.push({
          kpi: ratio.id,
          app,
          date,
          value: numerator / denominator,
          dims: {}
        });
      }
    }
  }
  return points;
}
function addAmount(map, key, bucket) {
  const existing = map.get(key);
  if (existing === void 0) {
    map.set(key, bucket);
    return;
  }
  existing.value += bucket.value;
}
function moneyPoints(map, kpi, currencies) {
  return [...map.values()].map((bucket) => {
    const point = {
      kpi,
      app: bucket.product,
      date: bucket.date,
      value: bucket.value,
      dims: bucket.country === null ? {} : { country: bucket.country }
    };
    const currency = currencies.get(bucket.product);
    if (currency !== void 0) {
      point.currency = currency;
    }
    return point;
  });
}
function parseEarningsZip(bytes, options) {
  const label = options.objectName ?? `earnings_${options.month}`;
  const warnings = [];
  let entries;
  try {
    entries = unzipSync(bytes);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    warnings.push(`${label}: could not unzip earnings report (${message}), skipped.`);
    return { points: [], warnings };
  }
  const csvName = Object.keys(entries).find((name) => name.toLowerCase().endsWith(".csv"));
  const csvBytes = csvName === void 0 ? void 0 : entries[csvName];
  if (csvName === void 0 || csvBytes === void 0) {
    warnings.push(`${label}: no CSV entry in the earnings zip, skipped.`);
    return { points: [], warnings };
  }
  const table = parseCsv(csvBytes);
  const columns = headerIndex(table);
  const dateIndex = findColumn(columns, ["Transaction Date", "Date"]);
  const typeIndex = findColumn(columns, ["Transaction Type", "Type"]);
  const productIndex = findColumn(columns, [
    "Package ID",
    "Product id",
    "Product ID",
    "Package Name"
  ]);
  const currencyIndex = findColumn(columns, ["Merchant Currency"]);
  const amountIndex = findColumn(columns, [
    "Amount (Merchant Currency)",
    "Merchant Currency Amount",
    "Amount"
  ]);
  const countryIndex = findColumn(columns, ["Buyer Country", "Country"]);
  const missing = [];
  if (dateIndex === null) {
    missing.push("Transaction Date");
  }
  if (typeIndex === null) {
    missing.push("Transaction Type");
  }
  if (productIndex === null) {
    missing.push("Package ID");
  }
  if (currencyIndex === null) {
    missing.push("Merchant Currency");
  }
  if (amountIndex === null) {
    missing.push("Amount (Merchant Currency)");
  }
  if (missing.length > 0 || dateIndex === null || typeIndex === null || productIndex === null || currencyIndex === null || amountIndex === null) {
    warnings.push(`${label}: missing required column(s) ${missing.join(", ")}, skipped.`);
    return { points: [], warnings };
  }
  const netOverall = /* @__PURE__ */ new Map();
  const grossOverall = /* @__PURE__ */ new Map();
  const netByCountry = /* @__PURE__ */ new Map();
  const grossByCountry = /* @__PURE__ */ new Map();
  const currencies = /* @__PURE__ */ new Map();
  const warnedCurrencies = /* @__PURE__ */ new Set();
  for (const row of table.rows) {
    const product = (row[productIndex] ?? "").trim();
    if (product === "" || options.apps !== null && !options.apps.includes(product)) {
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
      if (first === void 0) {
        currencies.set(product, currency);
      } else if (first !== currency && !warnedCurrencies.has(product)) {
        warnedCurrencies.add(product);
        warnings.push(
          `${label}: ${product} uses more than one merchant currency (${first}, ${currency}); keeping ${first}.`
        );
      }
    }
    const type = (row[typeIndex] ?? "").trim().toLowerCase();
    const overallKey = `${product}\0${date}`;
    addAmount(netOverall, overallKey, {
      product,
      date,
      country: null,
      value: amount
    });
    if (type === "charge") {
      addAmount(grossOverall, overallKey, {
        product,
        date,
        country: null,
        value: amount
      });
    }
    if (countryIndex !== null) {
      const country = (row[countryIndex] ?? "").trim();
      if (country !== "") {
        const countryKey = `${overallKey}\0${country}`;
        addAmount(netByCountry, countryKey, {
          product,
          date,
          country,
          value: amount
        });
        if (type === "charge") {
          addAmount(grossByCountry, countryKey, {
            product,
            date,
            country,
            value: amount
          });
        }
      }
    }
  }
  const points = [
    ...moneyPoints(netOverall, "revenue_net", currencies),
    ...moneyPoints(grossOverall, "revenue_gross", currencies),
    ...moneyPoints(netByCountry, "revenue_net", currencies),
    ...moneyPoints(grossByCountry, "revenue_gross", currencies)
  ];
  return { points, warnings };
}
function subscriptionTarget(objectName, apps, table) {
  if (apps !== null) {
    for (const app2 of apps) {
      const prefix2 = `${SUBSCRIPTIONS_PREFIX}${app2}_`;
      if (!objectName.startsWith(prefix2)) {
        continue;
      }
      const match2 = SUBSCRIPTIONS_REST.exec(objectName.slice(prefix2.length));
      if (match2 !== null && (match2[1] ?? "") !== "") {
        return { app: app2, product: match2[1] ?? "" };
      }
    }
    return null;
  }
  if (SUBSCRIPTIONS_PATTERN.exec(objectName) === null) {
    return null;
  }
  const columns = headerIndex(table);
  const packageIndex = findColumn(columns, ["Package Name"]);
  if (packageIndex === null) {
    return null;
  }
  const packages = /* @__PURE__ */ new Set();
  for (const row of table.rows) {
    const value = (row[packageIndex] ?? "").trim();
    if (value !== "") {
      packages.add(value);
    }
  }
  if (packages.size !== 1) {
    return null;
  }
  const app = [...packages][0] ?? "";
  const prefix = `${SUBSCRIPTIONS_PREFIX}${app}_`;
  if (!objectName.startsWith(prefix)) {
    return null;
  }
  const match = SUBSCRIPTIONS_REST.exec(objectName.slice(prefix.length));
  if (match === null || (match[1] ?? "") === "") {
    return null;
  }
  return { app, product: match[1] ?? "" };
}
function parseSubscriptionsReport(table, objectName, apps, warnings) {
  const target = subscriptionTarget(objectName, apps, table);
  if (target === null) {
    if (apps === null) {
      warnings.push(`${objectName}: could not determine the package, skipped.`);
    }
    return { points: [], warnings };
  }
  const columns = headerIndex(table);
  const dateIndex = findColumn(columns, ["Date"]);
  const countryIndex = findColumn(columns, ["Country"]);
  const missing = [];
  if (dateIndex === null) {
    missing.push("Date");
  }
  if (countryIndex === null) {
    missing.push("Country");
  }
  if (missing.length > 0 || dateIndex === null || countryIndex === null) {
    warnings.push(`${objectName}: missing required column(s) ${missing.join(", ")}, skipped.`);
    return { points: [], warnings };
  }
  const kpiColumns = [];
  for (const kpi of SUBSCRIPTION_KPIS) {
    const index = findColumn(columns, kpi.aliases);
    if (index === null) {
      warnings.push(
        `${objectName}: missing required column ${kpi.aliases[0] ?? kpi.id}, skipped KPI ${kpi.id}.`
      );
      continue;
    }
    kpiColumns.push({ id: kpi.id, index });
  }
  if (kpiColumns.length === 0) {
    return { points: [], warnings };
  }
  const points = [];
  const subscriptionPoints = [];
  for (const row of table.rows) {
    const date = parseIsoDate(row[dateIndex]);
    if (date === null) {
      continue;
    }
    const country = (row[countryIndex] ?? "").trim();
    if (country === "") {
      continue;
    }
    for (const kpi of kpiColumns) {
      const value = parseNumber(row[kpi.index]);
      if (value === null) {
        continue;
      }
      points.push({
        kpi: kpi.id,
        app: target.app,
        date,
        value,
        dims: { country }
      });
      subscriptionPoints.push({
        app: target.app,
        kpi: kpi.id,
        date,
        product: target.product,
        country,
        value
      });
    }
  }
  return { points, subscriptionPoints, warnings };
}
function parseReportObject(objectName, bytes, apps) {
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
    const warnings = [];
    const points = parseStatsReport(
      spec,
      parseCsv(bytes),
      dimensionToken,
      app,
      objectName,
      warnings
    );
    return { points, warnings };
  }
  if (SUBSCRIPTIONS_PATTERN.exec(objectName) !== null) {
    const warnings = [];
    return parseSubscriptionsReport(parseCsv(bytes), objectName, apps, warnings);
  }
  const earnings = EARNINGS_PATTERN.exec(objectName);
  if (earnings !== null) {
    return parseEarningsZip(bytes, {
      month: earnings[1] ?? "",
      apps,
      objectName
    });
  }
  return { points: [], warnings: [] };
}
function subscriptionApp(name, apps) {
  if (apps === null) {
    return null;
  }
  for (const app of apps) {
    const prefix = `${SUBSCRIPTIONS_PREFIX}${app}_`;
    if (!name.startsWith(prefix)) {
      continue;
    }
    const match = SUBSCRIPTIONS_REST.exec(name.slice(prefix.length));
    if (match !== null && (match[1] ?? "") !== "") {
      return app;
    }
  }
  return null;
}
function reportInfo(name, apps) {
  for (const spec of STATS_SPECS) {
    const match = spec.pattern.exec(name);
    if (match === null) {
      continue;
    }
    const dimensionToken = match[3] ?? "";
    if (spec.dimensions[dimensionToken] === void 0) {
      return null;
    }
    return {
      kind: "stats",
      app: match[1] ?? "",
      month: match[2] ?? ""
    };
  }
  const subscriptions = SUBSCRIPTIONS_PATTERN.exec(name);
  if (subscriptions !== null) {
    const app = subscriptionApp(name, apps);
    if (apps !== null && app === null) {
      return null;
    }
    return { kind: "subscriptions", app, month: subscriptions[2] ?? "" };
  }
  const earnings = EARNINGS_PATTERN.exec(name);
  if (earnings !== null) {
    return { kind: "earnings", app: null, month: earnings[1] ?? "" };
  }
  return null;
}
async function listObjects(client, bucket, prefix) {
  const items = [];
  let pageToken;
  do {
    const query = { prefix };
    if (pageToken !== void 0) {
      query.pageToken = pageToken;
    }
    const response = await client.request({
      method: "GET",
      url: `${GCS_ENDPOINT}/${encodeURIComponent(bucket)}/o`,
      query
    });
    items.push(...response.items ?? []);
    pageToken = response.nextPageToken;
  } while (pageToken !== void 0 && pageToken !== "");
  return items;
}
function monthsBack(months, now) {
  const keys = /* @__PURE__ */ new Set();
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
function isSelected(info, apps, months) {
  if (!months.has(info.month)) {
    return false;
  }
  if (apps !== null) {
    if (apps.length === 0) {
      return false;
    }
    if (info.kind !== "earnings" && !apps.includes(info.app ?? "")) {
      return false;
    }
  }
  return true;
}
async function syncReports(client, store, options) {
  const apps = options.apps === void 0 ? null : [...options.apps];
  const months = monthsBack(options.months, options.now ?? /* @__PURE__ */ new Date());
  const objects = /* @__PURE__ */ new Map();
  for (const prefix of LISTING_PREFIXES) {
    for (const item of await listObjects(client, options.bucket, prefix)) {
      if (item.name === void 0 || item.updated === void 0) {
        continue;
      }
      const info = reportInfo(item.name, apps);
      if (info === null || !isSelected(info, apps, months)) {
        continue;
      }
      if (!objects.has(item.name)) {
        objects.set(item.name, { name: item.name, updated: item.updated });
      }
    }
  }
  const selected = [...objects.values()].sort(
    (left, right) => left.name.localeCompare(right.name)
  );
  const warnings = [];
  let downloaded = 0;
  let skipped = 0;
  let points = 0;
  for (const item of selected) {
    if (store.isSynced(options.bucket, item.name, item.updated)) {
      skipped += 1;
      continue;
    }
    let bytes;
    try {
      bytes = await client.requestBytes({
        method: "GET",
        url: `${GCS_ENDPOINT}/${encodeURIComponent(options.bucket)}/o/${encodeURIComponent(item.name)}`,
        query: { alt: "media" }
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      warnings.push(`${item.name}: download failed (${message}), skipped.`);
      continue;
    }
    let parsed;
    try {
      parsed = parseReportObject(item.name, bytes, apps);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      warnings.push(`${item.name}: parse failed (${message}), skipped.`);
      continue;
    }
    downloaded += 1;
    const subscriptionPoints = parsed.subscriptionPoints;
    points += subscriptionPoints?.length ?? parsed.points.length;
    warnings.push(...parsed.warnings);
    if (subscriptionPoints === void 0 && parsed.points.length > 0) {
      store.upsertPoints(parsed.points);
    }
    if (subscriptionPoints !== void 0 && subscriptionPoints.length > 0) {
      store.upsertSubscriptionPoints(subscriptionPoints);
    }
    store.markSynced(options.bucket, item.name, item.updated);
  }
  for (const app of store.subscriptionApps()) {
    store.rebuildSubscriptions(app, SUBSCRIPTION_KPI_IDS);
  }
  const storedApps = store.listApps();
  const coverage = storedApps.flatMap(
    (app) => store.coverage(app).map((entry) => ({ app, ...entry }))
  );
  return {
    downloaded,
    skipped,
    points,
    warnings,
    apps: storedApps,
    coverage
  };
}
export {
  parseCsv,
  parseEarningsDate,
  parseEarningsZip,
  parseReportObject,
  syncReports
};
