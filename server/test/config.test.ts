import { describe, expect, it } from "vitest";
import { DEFAULT_DATA_DIR, loadConfig, resolveDataDir } from "../src/config.js";

describe("loadConfig", () => {
  it("turns empty and unsubstituted values into null", () => {
    const config = loadConfig({
      CLAUDE_PLUGIN_OPTION_SERVICE_ACCOUNT_KEY: "   ",
      CLAUDE_PLUGIN_OPTION_REPORTS_BUCKET: "${user_config.reports_bucket}",
      CLAUDE_PLUGIN_OPTION_DEFAULT_PACKAGE: "${user_config.default_package}",
      PCI_FIXTURES: "",
      CLAUDE_PLUGIN_DATA: "${CLAUDE_PLUGIN_DATA}",
    });
    expect(config.serviceAccountKey).toBeNull();
    expect(config.reportsBucket).toBeNull();
    expect(config.defaultPackage).toBeNull();
    expect(config.fixturesDir).toBeNull();
    expect(config.dataDir).toBeNull();
  });

  it("keeps real values", () => {
    const config = loadConfig({
      CLAUDE_PLUGIN_OPTION_SERVICE_ACCOUNT_KEY: '{"type":"service_account"}',
      CLAUDE_PLUGIN_OPTION_REPORTS_BUCKET: "pubsite_prod_rev_0123456789",
      CLAUDE_PLUGIN_OPTION_DEFAULT_PACKAGE: "com.example.app",
      PCI_FIXTURES: "/fixtures",
      CLAUDE_PLUGIN_DATA: "/data",
    });
    expect(config.serviceAccountKey).toBe('{"type":"service_account"}');
    expect(config.reportsBucket).toBe("pubsite_prod_rev_0123456789");
    expect(config.defaultPackage).toBe("com.example.app");
    expect(config.fixturesDir).toBe("/fixtures");
    expect(config.dataDir).toBe("/data");
  });

  it("enables writes only for the exact value true", () => {
    expect(loadConfig({ CLAUDE_PLUGIN_OPTION_ENABLE_WRITE_TOOLS: "true" }).enableWrites).toBe(true);
    expect(loadConfig({ CLAUDE_PLUGIN_OPTION_ENABLE_WRITE_TOOLS: "TRUE" }).enableWrites).toBe(false);
    expect(loadConfig({ CLAUDE_PLUGIN_OPTION_ENABLE_WRITE_TOOLS: "1" }).enableWrites).toBe(false);
    expect(loadConfig({}).enableWrites).toBe(false);
  });

  it("falls back to the default data directory", () => {
    expect(resolveDataDir(loadConfig({}))).toBe(DEFAULT_DATA_DIR);
    expect(resolveDataDir(loadConfig({ CLAUDE_PLUGIN_DATA: "/data" }))).toBe("/data");
  });
});
