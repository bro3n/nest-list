import { beforeEach, describe, expect, it, vi } from "vitest";
import type { H3Event } from "h3";
import { createFakeDb } from "../helpers/fakeDb";
import { LIMITS, isValidIsoDate, validateListInput } from "../../server/utils/validate";

vi.stubGlobal("defineEventHandler", <T>(fn: T) => fn);
vi.stubGlobal("LIMITS", LIMITS);
vi.stubGlobal("isValidIsoDate", isValidIsoDate);
vi.stubGlobal("validateListInput", validateListInput);

const { default: archiveHandler } = await import("../../server/api/lists/[id]/archive.put");
const { default: restoreHandler } = await import("../../server/api/lists/[id]/archive.delete");
const { default: patchHandler } = await import("../../server/api/lists/[id].patch");
const { default: moveItemsHandler } = await import("../../server/api/lists/[id]/move-items.post");
const { default: enablePublicHandler } = await import("../../server/api/lists/[id]/public.put");

const event = {} as H3Event;
let requireListRoleMock: ReturnType<typeof vi.fn>;
let bodyData: unknown = {};

beforeEach(() => {
  bodyData = {};
  vi.stubGlobal("requireUser", async () => ({ id: "user-1", email: "owner@example.com" }));
  vi.stubGlobal("getRouterParam", () => "list-1");
  vi.stubGlobal("readBody", async () => bodyData);
  vi.stubGlobal("createError", (err: { statusCode: number; statusMessage: string }) => {
    return Object.assign(new Error(err.statusMessage), err);
  });
  requireListRoleMock = vi.fn(async () => "owner");
  vi.stubGlobal("requireListRole", requireListRoleMock);
});

describe("archive behavior on lists", () => {
  it("archives an owned list, records archived_at, clears public_token, and bumps revision", async () => {
    bodyData = { archivedAt: "2027-01-01T18:00:00.000Z" };
    const db = createFakeDb({
      first: () => ({ revision: 3 }),
    });
    vi.stubGlobal("useDb", () => db);

    const res = await archiveHandler(event);

    expect(requireListRoleMock).toHaveBeenCalledWith(event, "list-1", "user-1", ["owner"]);
    expect(db.queries[0]).toEqual({
      sql: "UPDATE lists SET archived = 1, archived_at = ?, public_token = NULL, revision = revision + 1 WHERE id = ?",
      args: ["2027-01-01T18:00:00.000Z", "list-1"],
    });
    expect(res).toEqual({ ok: true, archivedAt: "2027-01-01T18:00:00.000Z", revision: 3 });
  });

  it("restores an archived owned list, clears archived_at, and bumps revision", async () => {
    const db = createFakeDb({
      first: () => ({ revision: 4 }),
    });
    vi.stubGlobal("useDb", () => db);

    const res = await restoreHandler(event);

    expect(requireListRoleMock).toHaveBeenCalledWith(event, "list-1", "user-1", ["owner"]);
    expect(db.queries[0]).toEqual({
      sql: "UPDATE lists SET archived = 0, archived_at = NULL, revision = revision + 1 WHERE id = ?",
      args: ["list-1"],
    });
    expect(res).toEqual({ ok: true, revision: 4 });
  });

  it("rejects PATCH edits and enabling public link on an archived list", async () => {
    const db = createFakeDb({
      first: () => ({ archived: 1, public_token: null }),
    });
    vi.stubGlobal("useDb", () => db);

    bodyData = { title: "Renamed" };
    await expect(patchHandler(event)).rejects.toMatchObject({
      statusCode: 409,
      statusMessage: "list_archived",
    });

    await expect(enablePublicHandler(event)).rejects.toMatchObject({
      statusCode: 409,
      statusMessage: "list_archived",
    });
  });

  it("allows moving items OUT of an archived list into an active list, but rejects moving INTO an archived list", async () => {
    bodyData = { targetListId: "list-2", itemIds: ["i1"] };

    // Target list is archived -> rejected with 409.
    const dbArchivedTarget = createFakeDb({
      first: (sql, args) => {
        if (sql.includes("SELECT archived") && args[0] === "list-2") return { archived: 1 };
        return null;
      },
    });
    vi.stubGlobal("useDb", () => dbArchivedTarget);

    await expect(moveItemsHandler(event)).rejects.toMatchObject({
      statusCode: 409,
      statusMessage: "list_archived",
    });

    // Source list-1 is archived, target list-2 is active -> succeeds!
    const dbActiveTarget = createFakeDb({
      first: (sql, args) => {
        if (sql.includes("SELECT archived") && args[0] === "list-2") return { archived: 0 };
        if (sql.includes("COUNT(*)")) return { count: 1, max_pos: 0 };
        return null;
      },
      all: (sql) => {
        if (sql.includes("FROM list_items")) {
          return { results: [{ id: "i1", text: "Pain", checked: 0 }] };
        }
        return {
          results: [
            { id: "list-1", revision: 5 },
            { id: "list-2", revision: 8 },
          ],
        };
      },
    });
    vi.stubGlobal("useDb", () => dbActiveTarget);

    const res = await moveItemsHandler(event);
    expect(res).toMatchObject({
      ok: true,
      movedSourceIds: ["i1"],
      sourceRevision: 5,
      targetRevision: 8,
    });
    expect(res.movedItems).toHaveLength(1);
    expect(res.movedItems[0]).toMatchObject({ text: "Pain", checked: false });
  });

  it("propagates role errors when caller is not the list owner", async () => {
    requireListRoleMock.mockRejectedValueOnce(
      Object.assign(new Error("forbidden"), { statusCode: 403, statusMessage: "forbidden" }),
    );
    const db = createFakeDb();
    vi.stubGlobal("useDb", () => db);

    await expect(archiveHandler(event)).rejects.toMatchObject({
      statusCode: 403,
      statusMessage: "forbidden",
    });
    expect(db.queries).toHaveLength(0);
  });
});
