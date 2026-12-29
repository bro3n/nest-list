import { beforeEach, describe, expect, it, vi } from "vitest";
import type { H3Event } from "h3";
import { createFakeDb } from "../helpers/fakeDb";
import { hmac, randomToken } from "../../server/utils/crypto";
import {
  createSession,
  destroySession,
  getSessionUser,
  requireUser,
} from "../../server/utils/session";

const SECRET = "session-test-secret";
const event = {} as H3Event;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-29T12:00:00Z"));
  vi.stubGlobal("sessionSecret", () => SECRET);
  vi.stubGlobal("hmac", hmac);
  vi.stubGlobal("randomToken", randomToken);
  vi.stubGlobal("createError", (err: { statusCode: number; statusMessage: string }) => {
    return Object.assign(new Error(err.statusMessage), err);
  });
});

describe("createSession", () => {
  it("stores hashed token in D1 and sets an HttpOnly cookie", async () => {
    const db = createFakeDb();
    const setCookie = vi.fn();
    vi.stubGlobal("useDb", () => db);
    vi.stubGlobal("getHeader", () => "Vitest/1.0");
    vi.stubGlobal("setCookie", setCookie);

    await createSession(event, "user-1");

    expect(setCookie).toHaveBeenCalledTimes(1);
    const [, name, rawToken, opts] = setCookie.mock.calls[0]!;
    expect(name).toBe("nest_session");
    expect(opts).toMatchObject({
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24 * 90,
    });

    const args = db.queries[0]!.args;
    expect(args[1]).toBe("user-1");
    expect(args[2]).toBe(await hmac(rawToken, SECRET));
    expect(args[2]).not.toBe(rawToken);
    expect(args[5]).toBe("Vitest/1.0");
  });
});

describe("getSessionUser", () => {
  it("returns null without querying DB when cookie is absent", async () => {
    const db = createFakeDb();
    vi.stubGlobal("useDb", () => db);
    vi.stubGlobal("getCookie", () => undefined);

    expect(await getSessionUser(event)).toBeNull();
    expect(db.queries).toHaveLength(0);
  });

  it("deletes expired session and returns null", async () => {
    const db = createFakeDb({
      first: () => ({ id: "u1", email: "a@b.com", expiresAt: Date.now() - 1000 }),
    });
    vi.stubGlobal("useDb", () => db);
    vi.stubGlobal("getCookie", () => "tok-123");

    expect(await getSessionUser(event)).toBeNull();
    expect(db.queries[1]?.sql).toContain("DELETE FROM sessions");
    expect(db.queries[1]?.args).toEqual([await hmac("tok-123", SECRET)]);
  });

  it("returns user when session is valid", async () => {
    const db = createFakeDb({
      first: () => ({ id: "u1", email: "a@b.com", expiresAt: Date.now() + 60_000 }),
    });
    vi.stubGlobal("useDb", () => db);
    vi.stubGlobal("getCookie", () => "tok-123");

    expect(await getSessionUser(event)).toEqual({ id: "u1", email: "a@b.com" });
  });
});

describe("requireUser", () => {
  it("throws 401 when unauthenticated", async () => {
    vi.stubGlobal("useDb", () => createFakeDb());
    vi.stubGlobal("getCookie", () => undefined);

    await expect(requireUser(event)).rejects.toMatchObject({
      statusCode: 401,
      statusMessage: "unauthenticated",
    });
  });
});

describe("destroySession", () => {
  it("deletes session row and clears cookie when token is present", async () => {
    const db = createFakeDb();
    const deleteCookie = vi.fn();
    vi.stubGlobal("useDb", () => db);
    vi.stubGlobal("getCookie", () => "tok-abc");
    vi.stubGlobal("deleteCookie", deleteCookie);

    await destroySession(event);

    expect(db.queries[0]?.sql).toContain("DELETE FROM sessions");
    expect(db.queries[0]?.args).toEqual([await hmac("tok-abc", SECRET)]);
    expect(deleteCookie).toHaveBeenCalledWith(event, "nest_session", { path: "/" });
  });

  it("only clears cookie when no token is present", async () => {
    const db = createFakeDb();
    const deleteCookie = vi.fn();
    vi.stubGlobal("useDb", () => db);
    vi.stubGlobal("getCookie", () => undefined);
    vi.stubGlobal("deleteCookie", deleteCookie);

    await destroySession(event);

    expect(db.queries).toHaveLength(0);
    expect(deleteCookie).toHaveBeenCalledWith(event, "nest_session", { path: "/" });
  });
});
