import { describe, expect, it } from "vitest";
import { loadConfig } from "../src/config.js";

describe("loadConfig", () => {
  it("turns empty and unsubstituted values into null", () => {
    const config = loadConfig({
      PCI_KEY_FILE: "   ",
      PCI_GCS_BUCKET: "${user_config.reports_bucket}",
      PCI_DEFAULT_PACKAGE: "${user_config.default_package}",
      PCI_FIXTURES: "",
      PCI_DATA_DIR: "${CLAUDE_PLUGIN_DATA}",
    });
    expect(config.keyFile).toBeNull();
    expect(config.reportsBucket).toBeNull();
    expect(config.defaultPackage).toBeNull();
    expect(config.fixturesDir).toBeNull();
    expect(config.dataDir).toBeNull();
  });

  it("keeps real values", () => {
    const config = loadConfig({
      PCI_KEY_FILE: "/keys/service-account.json",
      PCI_GCS_BUCKET: "pubsite_prod_rev_0123456789",
      PCI_DEFAULT_PACKAGE: "com.example.app",
      PCI_FIXTURES: "/fixtures",
      PCI_DATA_DIR: "/data",
    });
    expect(config.keyFile).toBe("/keys/service-account.json");
    expect(config.reportsBucket).toBe("pubsite_prod_rev_0123456789");
    expect(config.defaultPackage).toBe("com.example.app");
    expect(config.fixturesDir).toBe("/fixtures");
    expect(config.dataDir).toBe("/data");
  });

  it("enables writes only for the exact value true", () => {
    expect(loadConfig({ PCI_ENABLE_WRITES: "true" }).enableWrites).toBe(true);
    expect(loadConfig({ PCI_ENABLE_WRITES: "TRUE" }).enableWrites).toBe(false);
    expect(loadConfig({ PCI_ENABLE_WRITES: "1" }).enableWrites).toBe(false);
    expect(loadConfig({}).enableWrites).toBe(false);
  });
});
