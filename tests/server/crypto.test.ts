import { describe, expect, it } from "vitest";
import { hmac, randomOtp, randomToken, timingSafeEqual } from "../../server/utils/crypto";

describe("randomToken", () => {
  it("returns URL-safe base64 without padding", () => {
    const token = randomToken(32);
    expect(token).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(token.length).toBe(43); // 32 bytes base64url = 43 chars
  });

  it("respects custom byte length and generates distinct values", () => {
    const a = randomToken(16);
    const b = randomToken(16);
    expect(a.length).toBe(22);
    expect(a).not.toBe(b);
  });
});

describe("randomOtp", () => {
  it("always produces a 6-digit numeric string", () => {
    for (let i = 0; i < 50; i++) {
      expect(randomOtp()).toMatch(/^\d{6}$/);
    }
  });
});

describe("hmac", () => {
  it("computes deterministic lowercase hex HMAC-SHA256 digests", async () => {
    const digest1 = await hmac("123456", "test-secret");
    const digest2 = await hmac("123456", "test-secret");
    expect(digest1).toBe(digest2);
    expect(digest1).toMatch(/^[0-9a-f]{64}$/);
  });

  it("changes output when value or secret changes", async () => {
    const base = await hmac("123456", "secret-a");
    expect(await hmac("654321", "secret-a")).not.toBe(base);
    expect(await hmac("123456", "secret-b")).not.toBe(base);
  });
});

describe("timingSafeEqual", () => {
  it("returns true for identical strings", () => {
    expect(timingSafeEqual("abcdef", "abcdef")).toBe(true);
    expect(timingSafeEqual("", "")).toBe(true);
  });

  it("returns false for different strings or lengths", () => {
    expect(timingSafeEqual("abcdef", "abcdeg")).toBe(false);
    expect(timingSafeEqual("abc", "abcd")).toBe(false);
  });
});
