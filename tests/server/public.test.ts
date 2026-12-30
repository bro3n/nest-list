import { beforeEach, describe, expect, it, vi } from "vitest";
import type { H3Event } from "h3";
import { createFakeDb } from "../helpers/fakeDb";

vi.stubGlobal("defineEventHandler", <T>(fn: T) => fn);

const { default: publicListHandler } = await import("../../server/api/public/[token].get");

const VALID_TOKEN = "AbCdEfGhIjKlMnOpQrSt1234";
const event = {} as H3Event;

let tokenParam = VALID_TOKEN;
let queryParams: Record<string, unknown> = {};

beforeEach(() => {
  tokenParam = VALID_TOKEN;
  queryParams = {};
  vi.stubGlobal("getRouterParam", () => tokenParam);
  vi.stubGlobal("getQuery", () => queryParams);
  vi.stubGlobal("createError", (err: { statusCode: number; statusMessage: string }) => {
    return Object.assign(new Error(err.statusMessage), err);
  });
});

describe("GET /api/public/[token]", () => {
  it("returns the list snapshot with revision when no rev query is passed", async () => {
    const db = createFakeDb({
      first: () => ({
        id: "list-1",
        title: "Courses",
        tags: '["famille"]',
        updated_at: "2026-12-30T10:00:00.000Z",
        revision: 7,
      }),
      all: () => ({
        results: [
          { id: "i1", text: "Pain", checked: 0 },
          { id: "i2", text: "Lait", checked: 1 },
        ],
      }),
    });
    vi.stubGlobal("useDb", () => db);

    const res = await publicListHandler(event);

    expect(res).toEqual({
      title: "Courses",
      tags: ["famille"],
      items: [
        { id: "i1", text: "Pain", checked: false },
        { id: "i2", text: "Lait", checked: true },
      ],
      updatedAt: "2026-12-30T10:00:00.000Z",
      revision: 7,
    });
    expect(db.queries).toHaveLength(2);
  });

  it("returns { unchanged: true, revision } without reading list_items when rev matches", async () => {
    queryParams = { rev: "7" };
    const db = createFakeDb({
      first: () => ({
        id: "list-1",
        title: "Courses",
        tags: "[]",
        updated_at: "2026-12-30T10:00:00.000Z",
        revision: 7,
      }),
    });
    vi.stubGlobal("useDb", () => db);

    const res = await publicListHandler(event);

    expect(res).toEqual({ revision: 7, unchanged: true });
    expect(db.queries).toHaveLength(1);
  });

  it("returns the full snapshot when rev is stale or empty", async () => {
    queryParams = { rev: "" };
    const db = createFakeDb({
      first: () => ({
        id: "list-1",
        title: "Courses",
        tags: "[]",
        updated_at: "2026-12-30T10:00:00.000Z",
        revision: 0,
      }),
      all: () => ({ results: [{ id: "i1", text: "Oeufs", checked: 0 }] }),
    });
    vi.stubGlobal("useDb", () => db);

    const emptyRevRes = await publicListHandler(event);
    expect(emptyRevRes).toMatchObject({
      title: "Courses",
      items: [{ id: "i1", text: "Oeufs", checked: false }],
      revision: 0,
    });

    queryParams = { rev: "0" };
    const dbBumped = createFakeDb({
      first: () => ({
        id: "list-1",
        title: "Courses",
        tags: "[]",
        updated_at: "2026-12-30T10:05:00.000Z",
        revision: 1,
      }),
      all: () => ({ results: [{ id: "i1", text: "Oeufs", checked: 1 }] }),
    });
    vi.stubGlobal("useDb", () => dbBumped);

    const staleRevRes = await publicListHandler(event);
    expect(staleRevRes).toMatchObject({
      items: [{ id: "i1", text: "Oeufs", checked: true }],
      revision: 1,
    });
  });

  it("throws 404 for malformed or unknown tokens", async () => {
    const db = createFakeDb({ first: () => null });
    vi.stubGlobal("useDb", () => db);

    tokenParam = "too-short";
    await expect(publicListHandler(event)).rejects.toMatchObject({
      statusCode: 404,
      statusMessage: "not_found",
    });
    expect(db.queries).toHaveLength(0);

    tokenParam = VALID_TOKEN;
    await expect(publicListHandler(event)).rejects.toMatchObject({
      statusCode: 404,
      statusMessage: "not_found",
    });
    expect(db.queries).toHaveLength(1);
  });
});
