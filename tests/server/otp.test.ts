import { beforeEach, describe, expect, it, vi } from "vitest";
import type { H3Event } from "h3";
import { createFakeDb } from "../helpers/fakeDb";
import { hmac, randomOtp, timingSafeEqual } from "../../server/utils/crypto";
import { issueOtp, verifyOtp } from "../../server/utils/otp";

const SECRET = "unit-test-secret";
const event = {} as H3Event;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-29T12:00:00Z"));
  vi.stubGlobal("sessionSecret", () => SECRET);
  vi.stubGlobal("hmac", hmac);
  vi.stubGlobal("randomOtp", randomOtp);
  vi.stubGlobal("timingSafeEqual", timingSafeEqual);
});

describe("issueOtp", () => {
  it("stores the HMAC hash with a 10-minute expiration and returns the raw code", async () => {
    const db = createFakeDb();
    vi.stubGlobal("useDb", () => db);

    const code = await issueOtp(event, "alice@example.com");
    expect(code).toMatch(/^\d{6}$/);
    expect(db.queries).toHaveLength(1);

    const [email, codeHash, expiresAt, createdAt] = db.queries[0]!.args;
    expect(email).toBe("alice@example.com");
    expect(codeHash).toBe(await hmac(code, SECRET));
    expect(codeHash).not.toBe(code);
    expect(createdAt).toBe(Date.now());
    expect(expiresAt).toBe(Date.now() + 10 * 60 * 1000);
  });
});

describe("verifyOtp", () => {
  it("returns invalid when no OTP exists", async () => {
    const db = createFakeDb({ first: () => null });
    vi.stubGlobal("useDb", () => db);

    expect(await verifyOtp(event, "alice@example.com", "123456")).toBe("invalid");
  });

  it("deletes and returns expired when past TTL", async () => {
    const db = createFakeDb({
      first: () => ({
        codeHash: "irrelevant",
        expiresAt: Date.now() - 1,
        attempts: 0,
      }),
    });
    vi.stubGlobal("useDb", () => db);

    expect(await verifyOtp(event, "alice@example.com", "123456")).toBe("expired");
    expect(db.queries[1]?.sql).toContain("DELETE FROM otp_codes");
  });

  it("deletes and returns too_many_attempts when attempts reached 5", async () => {
    const db = createFakeDb({
      first: () => ({
        codeHash: "irrelevant",
        expiresAt: Date.now() + 60_000,
        attempts: 5,
      }),
    });
    vi.stubGlobal("useDb", () => db);

    expect(await verifyOtp(event, "alice@example.com", "123456")).toBe("too_many_attempts");
    expect(db.queries[1]?.sql).toContain("DELETE FROM otp_codes");
  });

  it("increments attempts and returns invalid on wrong code", async () => {
    const rightHash = await hmac("111111", SECRET);
    const db = createFakeDb({
      first: () => ({
        codeHash: rightHash,
        expiresAt: Date.now() + 60_000,
        attempts: 2,
      }),
    });
    vi.stubGlobal("useDb", () => db);

    expect(await verifyOtp(event, "alice@example.com", "999999")).toBe("invalid");
    expect(db.queries[1]?.sql).toContain("UPDATE otp_codes SET attempts = attempts + 1");
  });

  it("deletes OTP and returns ok on matching code", async () => {
    const rightHash = await hmac("123456", SECRET);
    const db = createFakeDb({
      first: () => ({
        codeHash: rightHash,
        expiresAt: Date.now() + 60_000,
        attempts: 0,
      }),
    });
    vi.stubGlobal("useDb", () => db);

    expect(await verifyOtp(event, "alice@example.com", "123456")).toBe("ok");
    expect(db.queries[1]?.sql).toContain("DELETE FROM otp_codes");
  });
});
