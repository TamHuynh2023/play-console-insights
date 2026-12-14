// why: bundled CommonJS dependencies expect require, __dirname and __filename.
import { createRequire as __playInsightsCreateRequire } from 'node:module';
import { fileURLToPath as __playInsightsFileURLToPath } from 'node:url';
import { dirname as __playInsightsDirname } from 'node:path';
const require = __playInsightsCreateRequire(import.meta.url);
const __filename = __playInsightsFileURLToPath(import.meta.url);
const __dirname = __playInsightsDirname(__filename);
import"./chunk-X6OBV3R2.js";import{mkdirSync as u}from"node:fs";import o from"node:path";import{DatabaseSync as m}from"node:sqlite";var T=`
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
`,a=class{db;constructor(e){this.db=e}close(){this.db.close()}upsertPoints(e){if(e.length===0)return;let i=this.db.prepare(`INSERT INTO points (app, kpi, date, dim, dim_value, value, currency)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(app, kpi, date, dim, dim_value)
       DO UPDATE SET value = excluded.value, currency = excluded.currency`);this.db.exec("BEGIN");try{for(let t of e){let r=Object.entries(t.dims)[0],d=r?.[0]??"",n=r?.[1]??"";i.run(t.app,t.kpi,t.date,d,n,t.value,t.currency??null)}this.db.exec("COMMIT")}catch(t){throw this.db.exec("ROLLBACK"),t}}readPoints(e){if(e.kpis.length===0)return[];let i=e.kpis.map(()=>"?").join(", "),t=e.dim===void 0?"dim = ''":"dim = ?",r=[e.app,...e.kpis,e.from,e.to];return e.dim!==void 0&&r.push(e.dim),this.db.prepare(`SELECT kpi, date, dim, dim_value, value, currency
         FROM points
         WHERE app = ? AND kpi IN (${i}) AND date >= ? AND date <= ? AND ${t}
         ORDER BY kpi, date, dim_value`).all(...r).map(n=>{let s=String(n.dim),c={kpi:String(n.kpi),app:e.app,date:String(n.date),value:Number(n.value),dims:s===""?{}:{[s]:String(n.dim_value)}};return n.currency!==null&&n.currency!==void 0&&(c.currency=String(n.currency)),c})}isSynced(e,i,t){return this.db.prepare("SELECT 1 AS found FROM synced_objects WHERE bucket = ? AND name = ? AND updated = ?").get(e,i,t)!==void 0}markSynced(e,i,t){this.db.prepare(`INSERT INTO synced_objects (bucket, name, updated) VALUES (?, ?, ?)
         ON CONFLICT(bucket, name) DO UPDATE SET updated = excluded.updated`).run(e,i,t)}listApps(){return this.db.prepare("SELECT DISTINCT app FROM points ORDER BY app").all().map(e=>String(e.app))}coverage(e){return this.db.prepare(`SELECT kpi, MIN(date) AS from_date, MAX(date) AS to_date, COUNT(*) AS point_count
         FROM points WHERE app = ? GROUP BY kpi ORDER BY kpi`).all(e).map(i=>({kpi:String(i.kpi),from:String(i.from_date),to:String(i.to_date),points:Number(i.point_count)}))}};function S(p){u(p,{recursive:!0});let e=new m(o.join(p,"insights.db"));return e.exec("PRAGMA journal_mode = WAL"),e.exec(T),new a(e)}export{a as Store,S as openStore};
