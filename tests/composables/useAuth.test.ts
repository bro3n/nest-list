import { beforeEach, describe, expect, it, vi } from "vitest";
import { setupNuxtMocks } from "../helpers/nuxtMocks";
import { getHttpStatus, isTimeoutError, useAuth } from "~/composables/useAuth";

describe("getHttpStatus", () => {
  it("reads statusCode or nested response.status", () => {
    expect(getHttpStatus({ statusCode: 401 })).toBe(401);
    expect(getHttpStatus({ response: { status: 503 } })).toBe(503);
    expect(getHttpStatus({ statusCode: 403, response: { status: 500 } })).toBe(403);
    expect(getHttpStatus(new Error("boom"))).toBeUndefined();
    expect(getHttpStatus(null)).toBeUndefined();
  });
});

describe("isTimeoutError", () => {
  it("detects TimeoutError and AbortError on the error or its cause", () => {
    expect(isTimeoutError({ name: "TimeoutError" })).toBe(true);
    expect(isTimeoutError({ name: "AbortError" })).toBe(true);
    expect(isTimeoutError({ cause: { name: "TimeoutError" } })).toBe(true);
    expect(isTimeoutError({ cause: { name: "AbortError" } })).toBe(true);
    expect(isTimeoutError({ name: "TypeError" })).toBe(false);
    expect(isTimeoutError(undefined)).toBe(false);
  });
});

describe("useAuth", () => {
  let ctx: ReturnType<typeof setupNuxtMocks>;

  beforeEach(() => {
    ctx = setupNuxtMocks();
  });

  it("sets user and ready on successful fetchMe", async () => {
    ctx.fetchMock.mockResolvedValue({ user: { id: "u1", email: "alice@example.com" } });
    const auth = useAuth();

    await auth.fetchMe(0);

    expect(auth.user.value).toEqual({ id: "u1", email: "alice@example.com" });
    expect(auth.isAuthenticated.value).toBe(true);
    expect(auth.authError.value).toBe(false);
    expect(auth.ready.value).toBe(true);
  });

  it("clears user without setting authError on 401", async () => {
    ctx.fetchMock.mockRejectedValue({ statusCode: 401 });
    const auth = useAuth();

    await auth.fetchMe(1);

    expect(auth.user.value).toBeNull();
    expect(auth.isAuthenticated.value).toBe(false);
    expect(auth.authError.value).toBe(false);
    expect(auth.ready.value).toBe(true);
    expect(ctx.fetchMock).toHaveBeenCalledTimes(1);
  });

  it("sets authError on transient failure (e.g. timeout)", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    ctx.fetchMock.mockRejectedValue({ name: "TimeoutError" });
    const auth = useAuth();

    await auth.fetchMe(1);

    expect(auth.user.value).toBeNull();
    expect(auth.authError.value).toBe(true);
    expect(auth.ready.value).toBe(true);
    // Timeout errors are not retried.
    expect(ctx.fetchMock).toHaveBeenCalledTimes(1);
  });

  it("updates user on verify and clears it on logout", async () => {
    ctx.fetchMock.mockResolvedValueOnce({ user: { id: "u1", email: "a@b.com" } });
    const auth = useAuth();

    await auth.verify("a@b.com", "123456");
    expect(auth.user.value).toEqual({ id: "u1", email: "a@b.com" });

    ctx.fetchMock.mockResolvedValueOnce({ ok: true });
    await auth.logout();
    expect(auth.user.value).toBeNull();
    expect(auth.authError.value).toBe(false);
  });
});
