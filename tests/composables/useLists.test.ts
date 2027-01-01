import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ref } from "vue";
import { setupNuxtMocks } from "../helpers/nuxtMocks";

describe("useLists", () => {
  let ctx: ReturnType<typeof setupNuxtMocks>;
  let ensureColor: ReturnType<typeof vi.fn>;
  let useLists: typeof import("~/composables/useLists").useLists;

  beforeEach(async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-29T12:00:00Z"));
    vi.resetModules();
    ctx = setupNuxtMocks();
    ensureColor = vi.fn();
    vi.stubGlobal("useTagColors", () => ({ ensureColor }));
    vi.stubGlobal("useAuth", () => ({ user: ref({ id: "u1", email: "a@b.com" }) }));
    ({ useLists } = await import("~/composables/useLists"));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("creates unique trimmed lists and rejects empty or duplicate titles", () => {
    ctx.fetchMock.mockResolvedValue({ ok: true });
    const { createList, titleExists, lists } = useLists();

    expect(createList("   ")).toBeNull();

    const first = createList("  Courses  ");
    expect(first).not.toBeNull();
    expect(first?.title).toBe("Courses");
    expect(titleExists("courses")).toBe(true);
    expect(titleExists("courses", first!.id)).toBe(false);
    expect(createList("COURSES")).toBeNull();
    expect(lists.value).toHaveLength(1);
  });

  it("sorts featured lists first, then by updatedAt descending", () => {
    const { lists, sortedLists } = useLists();
    lists.value = [
      {
        id: "1",
        title: "Old featured",
        items: [],
        featured: true,
        tags: [],
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
      },
      {
        id: "2",
        title: "New normal",
        items: [],
        featured: false,
        tags: [],
        createdAt: "2026-03-01T00:00:00.000Z",
        updatedAt: "2026-03-01T00:00:00.000Z",
      },
      {
        id: "3",
        title: "New featured",
        items: [],
        featured: true,
        tags: [],
        createdAt: "2026-02-01T00:00:00.000Z",
        updatedAt: "2026-02-01T00:00:00.000Z",
      },
    ];

    expect(sortedLists.value.map((l) => l.id)).toEqual(["3", "1", "2"]);
  });

  it("normalizes, deduplicates tags, assigns colors, and does not bump updatedAt", () => {
    ctx.fetchMock.mockResolvedValue({ revision: 2 });
    const { createList, setTags, allTags } = useLists();
    const list = createList("Week")!;
    const originalUpdatedAt = list.updatedAt;

    vi.setSystemTime(new Date("2026-12-29T13:00:00Z"));
    const result = setTags(list.id, ["  My Tag ", "mytag", "", "Home"]);

    expect(result).toEqual(["mytag", "home"]);
    expect(list.tags).toEqual(["mytag", "home"]);
    expect(list.updatedAt).toBe(originalUpdatedAt);
    expect(allTags.value).toEqual(["home", "mytag"]);
    expect(ensureColor.mock.calls.map((call) => call[0])).toEqual(["mytag", "home"]);
  });

  it("debounces updateList patches and advances revision on success", async () => {
    ctx.fetchMock.mockImplementation(async (_url: string, opts?: { method?: string }) => {
      if (opts?.method === "PATCH") return { revision: 5 };
      return { ok: true };
    });

    const { createList, updateList, hasPendingWrite } = useLists();
    const list = createList("Todo")!;

    updateList(list.id, { title: "Todo 1" });
    updateList(list.id, { title: "Todo 2" });
    expect(hasPendingWrite(list.id)).toBe(true);

    await vi.advanceTimersByTimeAsync(400);

    const patchCalls = ctx.fetchMock.mock.calls.filter(
      (call) => (call[1] as { method?: string } | undefined)?.method === "PATCH",
    );
    expect(patchCalls).toHaveLength(1);
    expect(patchCalls[0]?.[1]).toMatchObject({
      method: "PATCH",
      body: { title: "Todo 2" },
    });
    expect(hasPendingWrite(list.id)).toBe(false);
    expect(list.revision).toBe(5);
  });

  it("retries transient PATCH failures and drops permanent 4xx failures", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    let patchAttempts = 0;
    ctx.fetchMock.mockImplementation(async (_url: string, opts?: { method?: string }) => {
      if (opts?.method === "PATCH") {
        patchAttempts++;
        if (patchAttempts === 1) throw { statusCode: 503 };
        return { revision: 3 };
      }
      return { ok: true };
    });

    const { createList, updateList, hasPendingWrite, syncFailing } = useLists();
    const list = createList("Retry")!;
    updateList(list.id, { title: "Retry me" });

    await vi.advanceTimersByTimeAsync(400);
    expect(patchAttempts).toBe(1);
    expect(hasPendingWrite(list.id)).toBe(true);
    expect(syncFailing.value).toBe(true);

    await vi.advanceTimersByTimeAsync(1000);
    expect(patchAttempts).toBe(2);
    expect(hasPendingWrite(list.id)).toBe(false);
    expect(syncFailing.value).toBe(false);

    // Now simulate permanent 403 rejection.
    ctx.fetchMock.mockImplementation(async (_url: string, opts?: { method?: string }) => {
      if (opts?.method === "PATCH") throw { statusCode: 403 };
      return { ok: true };
    });
    updateList(list.id, { title: "Forbidden" });
    await vi.advanceTimersByTimeAsync(400);
    expect(hasPendingWrite(list.id)).toBe(false);
    expect(syncFailing.value).toBe(false);
  });

  it("appends items and applies remote snapshots without queueing writes", async () => {
    ctx.fetchMock.mockResolvedValue({ ok: true });
    const { createList, appendItem, applyRemote, hasPendingWrite } = useLists();
    const list = createList("Shared")!;

    applyRemote(list.id, {
      title: "Shared Updated",
      items: [{ id: "r1", text: "Remote item", checked: true }],
      tags: ["family"],
      updatedAt: "2026-12-29T15:00:00.000Z",
      revision: 9,
    });
    expect(list.title).toBe("Shared Updated");
    expect(list.revision).toBe(9);
    expect(hasPendingWrite(list.id)).toBe(false);

    appendItem(list.id, "Restored item");
    expect(list.items).toHaveLength(2);
    expect(list.items[1]).toMatchObject({ text: "Restored item", checked: false });
    expect(hasPendingWrite(list.id)).toBe(true);
  });

  it("dismissList removes a list locally without calling DELETE and cancels pending writes", async () => {
    ctx.fetchMock.mockResolvedValue({ ok: true });
    const { createList, updateList, dismissList, sortedLists, hasPendingWrite } = useLists();

    const list = createList("Shared with me")!;
    list.role = "editor";
    updateList(list.id, { title: "Edited before leaving" });
    expect(hasPendingWrite(list.id)).toBe(true);

    ctx.fetchMock.mockClear();
    dismissList(list.id);

    expect(sortedLists.value).toEqual([]);
    expect(hasPendingWrite(list.id)).toBe(false);

    await vi.runAllTimersAsync();
    expect(ctx.fetchMock).not.toHaveBeenCalled();
  });
});
