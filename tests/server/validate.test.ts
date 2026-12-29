import { describe, expect, it } from "vitest";
import {
  LIMITS,
  isValidIsoDate,
  isValidUuid,
  normalizeEmail,
  normalizeLocale,
  validateListInput,
} from "../../server/utils/validate";

describe("normalizeEmail", () => {
  it("trims and lowercases valid emails", () => {
    expect(normalizeEmail("  Alice.Smith@Example.COM  ")).toBe("alice.smith@example.com");
  });

  it("rejects non-strings and malformed emails", () => {
    expect(normalizeEmail(null)).toBeNull();
    expect(normalizeEmail(123)).toBeNull();
    expect(normalizeEmail("")).toBeNull();
    expect(normalizeEmail("not-an-email")).toBeNull();
    expect(normalizeEmail("alice @example.com")).toBeNull();
    expect(normalizeEmail("alice@localhost")).toBeNull();
  });
});

describe("isValidUuid", () => {
  it("accepts valid UUIDs (case-insensitive)", () => {
    expect(isValidUuid("550e8400-e29b-41d4-a716-446655440000")).toBe(true);
    expect(isValidUuid("550E8400-E29B-41D4-A716-446655440000")).toBe(true);
  });

  it("rejects invalid UUIDs and non-strings", () => {
    expect(isValidUuid(undefined)).toBe(false);
    expect(isValidUuid("")).toBe(false);
    expect(isValidUuid("550e8400-e29b-41d4-a716-44665544000")).toBe(false);
    expect(isValidUuid("not-a-uuid-at-all")).toBe(false);
  });
});

describe("isValidIsoDate", () => {
  it("accepts valid ISO date strings within length cap", () => {
    expect(isValidIsoDate("2026-12-29T16:45:00.000Z")).toBe(true);
    expect(isValidIsoDate("2026-12-29")).toBe(true);
  });

  it("rejects invalid dates, overly long strings, and non-strings", () => {
    expect(isValidIsoDate(12345)).toBe(false);
    expect(isValidIsoDate("not-a-date")).toBe(false);
    expect(isValidIsoDate("2026-12-29T16:45:00.000Z" + " ".repeat(20))).toBe(false);
  });
});

describe("validateListInput", () => {
  it("returns null for valid partial or full payloads", () => {
    expect(validateListInput({})).toBeNull();
    expect(
      validateListInput({
        title: "Groceries",
        items: [{ id: "550e8400-e29b-41d4-a716-446655440000", text: "Milk" }],
        tags: ["home", "weekly"],
      }),
    ).toBeNull();
  });

  it("ignores surrounding whitespace when checking title length", () => {
    expect(validateListInput({ title: `  ${"a".repeat(LIMITS.title)}  ` })).toBeNull();
  });

  it("rejects titles longer than LIMITS.title", () => {
    expect(validateListInput({ title: "a".repeat(LIMITS.title + 1) })).toBe("title_too_long");
  });

  it("rejects too many items or malformed items", () => {
    const tooMany = Array.from({ length: LIMITS.items + 1 }, (_, i) => ({
      id: String(i),
      text: "x",
    }));
    expect(validateListInput({ items: tooMany })).toBe("too_many_items");
    expect(validateListInput({ items: [{ id: 123, text: "x" }] })).toBe("invalid_item");
    expect(validateListInput({ items: [{ id: "a".repeat(LIMITS.itemId + 1), text: "x" }] })).toBe(
      "invalid_item",
    );
    expect(validateListInput({ items: [{ id: "1", text: 42 }] })).toBe("invalid_item");
    expect(validateListInput({ items: [{ id: "1", text: "x".repeat(LIMITS.itemText + 1) }] })).toBe(
      "invalid_item",
    );
  });

  it("rejects too many tags or invalid tags", () => {
    const tooMany = Array.from({ length: LIMITS.tags + 1 }, (_, i) => `t${i}`);
    expect(validateListInput({ tags: tooMany })).toBe("too_many_tags");
    expect(validateListInput({ tags: [123] })).toBe("invalid_tag");
    expect(validateListInput({ tags: ["a".repeat(LIMITS.tagLen + 1)] })).toBe("invalid_tag");
  });
});

describe("normalizeLocale", () => {
  it("keeps supported locales", () => {
    expect(normalizeLocale("fr")).toBe("fr");
    expect(normalizeLocale("en")).toBe("en");
    expect(normalizeLocale("es")).toBe("es");
    expect(normalizeLocale("zh")).toBe("zh");
  });

  it("falls back to English for unknown or non-string values", () => {
    expect(normalizeLocale("de")).toBe("en");
    expect(normalizeLocale("")).toBe("en");
    expect(normalizeLocale(null)).toBe("en");
  });
});
