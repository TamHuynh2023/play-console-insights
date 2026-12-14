import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { openStore } from "../src/store.js";

function tempStore(): { dir: string; cleanup: () => void } {
  const dir = mkdtempSync(path.join(tmpdir(), "pci-store-"));
  return {
    dir,
    cleanup: () => {
      rmSync(dir, { recursive: true, force: true });
    },
  };
}

describe("store", () => {
  it("stores, upserts and reads overall and dimensional points", () => {
    const { dir, cleanup } = tempStore();
    const store = openStore(dir);
    try {
      store.upsertPoints([
        {
          kpi: "revenue_net",
          app: "com.example.app",
          date: "2026-11-03",
          value: 9.09,
          dims: {},
          currency: "USD",
        },
        {
          kpi: "revenue_net",
          app: "com.example.app",
          date: "2026-11-03",
          value: 9.09,
          dims: { country: "US" },
          currency: "USD",
        },
        {
          kpi: "daily_user_installs",
          app: "com.example.app",
          date: "2026-11-03",
          value: 100,
          dims: {},
        },
      ]);

      const overall = store.readPoints({
        app: "com.example.app",
        kpis: ["revenue_net"],
        from: "2026-11-01",
        to: "2026-11-30",
      });
      expect(overall).toEqual([
        {
          kpi: "revenue_net",
          app: "com.example.app",
          date: "2026-11-03",
          value: 9.09,
          dims: {},
          currency: "USD",
        },
      ]);

      const byCountry = store.readPoints({
        app: "com.example.app",
        kpis: ["revenue_net"],
        from: "2026-11-01",
        to: "2026-11-30",
        dim: "country",
      });
      expect(byCountry).toHaveLength(1);
      expect(byCountry[0]?.dims).toEqual({ country: "US" });

      store.upsertPoints([
        {
          kpi: "revenue_net",
          app: "com.example.app",
          date: "2026-11-03",
          value: 10.5,
          dims: {},
          currency: "EUR",
        },
      ]);
      const updated = store.readPoints({
        app: "com.example.app",
        kpis: ["revenue_net"],
        from: "2026-11-01",
        to: "2026-11-30",
      });
      expect(updated).toHaveLength(1);
      expect(updated[0]).toMatchObject({ value: 10.5, currency: "EUR" });

      expect(store.listApps()).toEqual(["com.example.app"]);
      expect(store.coverage("com.example.app")).toEqual([
        { kpi: "daily_user_installs", from: "2026-11-03", to: "2026-11-03", points: 1 },
        { kpi: "revenue_net", from: "2026-11-03", to: "2026-11-03", points: 2 },
      ]);
    } finally {
      store.close();
      cleanup();
    }
  });

  it("aggregates subscription products into country and overall points", () => {
    const { dir, cleanup } = tempStore();
    const store = openStore(dir);
    try {
      store.upsertSubscriptionPoints([
        {
          app: "com.example.app",
          kpi: "new_subscriptions",
          date: "2026-11-01",
          product: "premium",
          country: "US",
          value: 10,
        },
        {
          app: "com.example.app",
          kpi: "new_subscriptions",
          date: "2026-11-01",
          product: "premium",
          country: "VN",
          value: 4,
        },
        {
          app: "com.example.app",
          kpi: "new_subscriptions",
          date: "2026-11-01",
          product: "addon",
          country: "US",
          value: 2,
        },
      ]);
      expect(store.subscriptionApps()).toEqual(["com.example.app"]);
      store.rebuildSubscriptions("com.example.app", ["new_subscriptions"]);

      const overall = store.readPoints({
        app: "com.example.app",
        kpis: ["new_subscriptions"],
        from: "2026-11-01",
        to: "2026-11-01",
      });
      expect(overall).toHaveLength(1);
      expect(overall[0]?.value).toBe(16);

      const byCountry = store.readPoints({
        app: "com.example.app",
        kpis: ["new_subscriptions"],
        from: "2026-11-01",
        to: "2026-11-01",
        dim: "country",
      });
      expect(byCountry.find((point) => point.dims.country === "US")?.value).toBe(12);
      expect(byCountry.find((point) => point.dims.country === "VN")?.value).toBe(4);

      store.upsertSubscriptionPoints([
        {
          app: "com.example.app",
          kpi: "new_subscriptions",
          date: "2026-11-01",
          product: "addon",
          country: "US",
          value: 5,
        },
      ]);
      store.rebuildSubscriptions("com.example.app", ["new_subscriptions"]);
      const updated = store.readPoints({
        app: "com.example.app",
        kpis: ["new_subscriptions"],
        from: "2026-11-01",
        to: "2026-11-01",
      });
      expect(updated[0]?.value).toBe(19);
    } finally {
      store.close();
      cleanup();
    }
  });

  it("tracks synced objects by bucket, name and updated timestamp", () => {
    const { dir, cleanup } = tempStore();
    const store = openStore(dir);
    try {
      expect(store.isSynced("bucket", "object.csv", "2026-12-01T00:00:00Z")).toBe(false);
      store.markSynced("bucket", "object.csv", "2026-12-01T00:00:00Z");
      expect(store.isSynced("bucket", "object.csv", "2026-12-01T00:00:00Z")).toBe(true);
      expect(store.isSynced("bucket", "object.csv", "2026-12-02T00:00:00Z")).toBe(false);
      store.markSynced("bucket", "object.csv", "2026-12-02T00:00:00Z");
      expect(store.isSynced("bucket", "object.csv", "2026-12-02T00:00:00Z")).toBe(true);
      expect(store.isSynced("other-bucket", "object.csv", "2026-12-02T00:00:00Z")).toBe(false);
    } finally {
      store.close();
      cleanup();
    }
  });
});
