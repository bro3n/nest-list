import { beforeEach, describe, expect, it, vi } from "vitest";
import type { H3Event } from "h3";
import { createFakeDb } from "../helpers/fakeDb";
import { rateLimit } from "../../server/utils/rate-limit";

const event = {} as H3Event;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-29T12:00:00Z"));
});

describe("rateLimit", () => {
  it("allows and initializes a window when no entry exists", async () => {
    const db = createFakeDb({ first: () => null });
    vi.stubGlobal("useDb", () => db);

    expect(await rateLimit(event, "otp:alice", 5, 60_000)).toBe(true);
    expect(db.queries[1]?.sql).toContain("INSERT INTO rate_limits");
    expect(db.queries[1]?.args).toEqual(["otp:alice", Date.now()]);
  });

  it("resets the window when the previous window has elapsed", async () => {
    const db = createFakeDb({
      first: () => ({ count: 5, windowStart: Date.now() - 60_001 }),
    });
    vi.stubGlobal("useDb", () => db);

    expect(await rateLimit(event, "otp:alice", 5, 60_000)).toBe(true);
    expect(db.queries[1]?.sql).toContain("INSERT INTO rate_limits");
  });

  it("increments and allows when under the limit within the active window", async () => {
    const db = createFakeDb({
      first: () => ({ count: 3, windowStart: Date.now() - 10_000 }),
    });
    vi.stubGlobal("useDb", () => db);

    expect(await rateLimit(event, "otp:alice", 5, 60_000)).toBe(true);
    expect(db.queries[1]?.sql).toContain("UPDATE rate_limits SET count = count + 1");
  });

  it("blocks without updating when count has reached the limit", async () => {
    const db = createFakeDb({
      first: () => ({ count: 5, windowStart: Date.now() - 10_000 }),
    });
    vi.stubGlobal("useDb", () => db);

    expect(await rateLimit(event, "otp:alice", 5, 60_000)).toBe(false);
    expect(db.queries).toHaveLength(1);
  });
});
