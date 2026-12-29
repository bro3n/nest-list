import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const LOCALES = ["fr", "en", "es", "zh"] as const;

const flattenKeys = (obj: Record<string, unknown>, prefix = ""): Record<string, unknown> => {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(obj)) {
    const full = prefix ? `${prefix}.${key}` : key;
    if (value && typeof value === "object" && !Array.isArray(value)) {
      Object.assign(out, flattenKeys(value as Record<string, unknown>, full));
    } else {
      out[full] = value;
    }
  }
  return out;
};

const loadLocale = (code: string) =>
  flattenKeys(JSON.parse(readFileSync(resolve("locales", `${code}.json`), "utf-8")));

describe("i18n locale files", () => {
  const tables = Object.fromEntries(LOCALES.map((code) => [code, loadLocale(code)]));
  const referenceKeys = Object.keys(tables.fr!).sort();

  for (const code of LOCALES) {
    it(`${code}.json has the exact same keys as fr.json`, () => {
      const keys = Object.keys(tables[code]!).sort();
      expect(keys).toEqual(referenceKeys);
    });

    it(`${code}.json contains no empty translation strings`, () => {
      const empty = Object.entries(tables[code]!)
        .filter(([, val]) => typeof val !== "string" || !val.trim())
        .map(([key]) => key);
      expect(empty).toEqual([]);
    });
  }
});
