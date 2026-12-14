import type { Unit } from "./catalog.js";

export function formatValue(unit: Unit, value: number): string {
  if (!Number.isFinite(value)) {
    return "—";
  }
  switch (unit) {
    case "ratio":
      return `${(value * 100).toFixed(2)}%`;
    case "count":
      return new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(Math.round(value));
    case "bytes":
      return `${(value / 1_000_000).toFixed(1)} MB`;
  }
}
