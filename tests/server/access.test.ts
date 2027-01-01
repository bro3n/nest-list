import { beforeEach, describe, expect, it, vi } from "vitest";
import type { H3Event } from "h3";
import { createFakeDb } from "../helpers/fakeDb";
import { getListRole, requireListRole } from "../../server/utils/access";

const event = {} as H3Event;

beforeEach(() => {
  vi.stubGlobal("createError", (err: { statusCode: number; statusMessage: string }) => {
    return Object.assign(new Error(err.statusMessage), err);
  });
});

describe("getListRole", () => {
  it("returns owner when user owns the list without querying list_members", async () => {
    const db = createFakeDb({
      first: (sql) => (sql.includes("FROM lists") ? { 1: 1 } : null),
    });
    vi.stubGlobal("useDb", () => db);

    expect(await getListRole(event, "list-1", "user-1")).toBe("owner");
    expect(db.queries).toHaveLength(1);
  });

  it("returns membership role when user is not the owner on an active list", async () => {
    const db = createFakeDb({
      first: (sql) => (sql.includes("FROM list_members") ? { role: "editor" } : null),
    });
    vi.stubGlobal("useDb", () => db);

    expect(await getListRole(event, "list-1", "user-2")).toBe("editor");
    expect(db.queries[1]?.sql).toContain("l.archived = 0");
  });

  it("returns null when user has no access", async () => {
    const db = createFakeDb({ first: () => null });
    vi.stubGlobal("useDb", () => db);

    expect(await getListRole(event, "list-1", "stranger")).toBeNull();
  });
});

describe("requireListRole", () => {
  it("returns the role when allowed", async () => {
    const db = createFakeDb({
      first: (sql) => (sql.includes("FROM list_members") ? { role: "editor" } : null),
    });
    vi.stubGlobal("useDb", () => db);

    expect(await requireListRole(event, "list-1", "user-2", ["owner", "editor"])).toBe("editor");
  });

  it("throws 404 when user has no role", async () => {
    const db = createFakeDb({ first: () => null });
    vi.stubGlobal("useDb", () => db);

    await expect(requireListRole(event, "list-1", "stranger", ["viewer"])).rejects.toMatchObject({
      statusCode: 404,
      statusMessage: "not_found",
    });
  });

  it("throws 403 when user has insufficient role", async () => {
    const db = createFakeDb({
      first: (sql) => (sql.includes("FROM list_members") ? { role: "viewer" } : null),
    });
    vi.stubGlobal("useDb", () => db);

    await expect(
      requireListRole(event, "list-1", "viewer-1", ["owner", "editor"]),
    ).rejects.toMatchObject({
      statusCode: 403,
      statusMessage: "forbidden",
    });
  });
});
