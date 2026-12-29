import { beforeEach, describe, expect, it, vi } from "vitest";
import { ref } from "vue";
import { setupNuxtMocks } from "../helpers/nuxtMocks";

describe("useDeletedItems", () => {
  let ctx: ReturnType<typeof setupNuxtMocks>;
  let useDeletedItems: typeof import("~/composables/useDeletedItems").useDeletedItems;

  beforeEach(async () => {
    vi.resetModules();
    ctx = setupNuxtMocks();
    vi.stubGlobal("useAuth", () => ({
      user: ref({ id: "u1", email: "alice@example.com" }),
    }));
    ({ useDeletedItems } = await import("~/composables/useDeletedItems"));
  });

  it("records non-blank items with author email, prepends newest, and caps at 100 per list", () => {
    ctx.fetchMock.mockResolvedValue({ ok: true });
    const trash = useDeletedItems();

    trash.record(
      [
        { id: "1", text: "Milk", checked: false },
        { id: "2", text: "   ", checked: true },
        { id: "3", text: "Eggs", checked: true },
      ],
      "list-1",
      "Groceries",
    );

    expect(trash.deleted.value).toHaveLength(2);
    expect(trash.deleted.value.map((e) => e.text)).toEqual(["Milk", "Eggs"]);
    expect(trash.deleted.value[0]?.deletedByEmail).toBe("alice@example.com");
    expect(ctx.fetchMock).toHaveBeenCalledWith(
      "/api/trash",
      expect.objectContaining({ method: "POST" }),
    );

    // Add 105 more items for the same list — list must be capped at 100.
    const batch = Array.from({ length: 105 }, (_, i) => ({
      id: `b-${i}`,
      text: `Item ${i}`,
      checked: false,
    }));
    trash.record(batch, "list-1", "Groceries");
    expect(trash.deleted.value.filter((e) => e.listId === "list-1")).toHaveLength(100);
  });

  it("sorts entries most recent first and supports remove/clear", () => {
    ctx.fetchMock.mockResolvedValue({ ok: true });
    const trash = useDeletedItems();
    trash.deleted.value = [
      {
        id: "a",
        text: "Old",
        checked: false,
        listId: "l1",
        listTitle: "L1",
        deletedAt: "2026-01-01T10:00:00.000Z",
      },
      {
        id: "b",
        text: "New",
        checked: false,
        listId: "l1",
        listTitle: "L1",
        deletedAt: "2026-02-01T10:00:00.000Z",
      },
      {
        id: "c",
        text: "Other list",
        checked: false,
        listId: "l2",
        listTitle: "L2",
        deletedAt: "2026-01-15T10:00:00.000Z",
      },
    ];

    expect(trash.sorted.value.map((e) => e.id)).toEqual(["b", "c", "a"]);

    trash.remove("b");
    expect(trash.deleted.value.map((e) => e.id)).toEqual(["a", "c"]);
    expect(ctx.fetchMock).toHaveBeenCalledWith("/api/trash/b", { method: "DELETE" });

    trash.clear("l1");
    expect(trash.deleted.value.map((e) => e.id)).toEqual(["c"]);
    expect(ctx.fetchMock).toHaveBeenCalledWith("/api/trash", {
      method: "DELETE",
      query: { listId: "l1" },
    });
  });

  it("ignores stale load response if reset happens while fetch is in flight", async () => {
    let resolveLoad!: (value: unknown) => void;
    ctx.fetchMock.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveLoad = resolve;
        }),
    );

    const trash = useDeletedItems();
    const loading = trash.load();
    trash.reset();
    resolveLoad([
      {
        id: "stale",
        text: "Should not reappear",
        checked: false,
        listId: "l1",
        listTitle: "L1",
        deletedAt: "2026-01-01T00:00:00.000Z",
      },
    ]);
    await loading;

    expect(trash.deleted.value).toEqual([]);
  });
});
