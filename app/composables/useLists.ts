import { REQUEST_TIMEOUT_MS, getHttpStatus, isTimeoutError } from "~/composables/useAuth";

export interface ChecklistItem {
  id: string;
  text: string;
  checked: boolean;
}

export type ListRole = "owner" | "editor" | "viewer";

export interface NestList {
  id: string;
  title: string;
  items: ChecklistItem[];
  featured: boolean;
  tags: string[];
  createdAt: string;
  updatedAt: string;
  // Present on lists loaded from the server: my role, the owner's email, the
  // change counter used to detect other members' edits while polling, and whether
  // the list is shared (has another member or a pending invitation).
  role?: ListRole;
  ownerEmail?: string;
  revision?: number;
  shared?: boolean;
  isPublic?: boolean;
  archived?: boolean;
  archivedAt?: string | null;
}

type ListPatch = Partial<Pick<NestList, "title" | "items" | "tags">> & {
  updatedAt?: string;
};

// Persistence is optimistic: mutations update the reactive state immediately,
// then sync to D1 in the background. Ids are generated client-side so creates
// return synchronously and callers (and the URL) can use the id at once.
// Hot-path edits (title/items) are debounced per list; a create's POST is
// awaited before any later PATCH for the same list so they can't race.
const creating = new Map<string, Promise<unknown>>();
const archiving = new Map<string, Promise<unknown>>();
const pendingBody = new Map<string, ListPatch>();
const pendingTimer = new Map<string, ReturnType<typeof setTimeout>>();
const retryCount = new Map<string, number>();
const inFlight = new Set<string>();

// Module-level handle to the shared list state, so the debounced flush (which
// runs outside a Nuxt context) can advance a list's known revision after a write.
let listsState: { value: NestList[] } | null = null;

// Reactive: true while one or more writes are failing and being retried.
const syncFailing = ref(false);

// Statuses that mean the write will never succeed — drop it instead of retrying.
const PERMANENT = new Set([400, 401, 403, 404, 409, 422]);

let onlineHooked = false;
const hookOnline = () => {
  if (onlineHooked || typeof window === "undefined") return;
  onlineHooked = true;
  window.addEventListener("online", () => {
    for (const id of [...pendingBody.keys()]) {
      retryCount.delete(id);
      clearTimeout(pendingTimer.get(id));
      pendingTimer.delete(id);
      flushPatch(id);
    }
  });
};

// A queued change stays in `pendingBody` until it is actually accepted by the
// server, so a failed write is retried (never silently lost) and the realtime
// poll stays blocked on that list until it lands (never clobbering it).
const hasPendingWrite = (id: string) => pendingBody.has(id);

const flushPatch = async (id: string) => {
  if (inFlight.has(id)) {
    // A flush is already running; try again shortly with whatever is queued then.
    clearTimeout(pendingTimer.get(id));
    pendingTimer.set(
      id,
      setTimeout(() => flushPatch(id), 400),
    );
    return;
  }
  pendingTimer.delete(id);
  const body = pendingBody.get(id);
  if (!body) return;
  inFlight.add(id);
  try {
    const create = creating.get(id);
    if (create) await create;
    const res = await $fetch<{ revision?: number }>(`/api/lists/${id}`, { method: "PATCH", body });
    if (pendingBody.get(id) === body) pendingBody.delete(id); // nothing newer queued
    retryCount.delete(id);
    // Advance the known revision so the poll doesn't treat our own write as remote.
    if (res?.revision != null && listsState) {
      const l = listsState.value.find((x) => x.id === id);
      if (l) l.revision = res.revision;
    }
  } catch (e) {
    const status =
      (e as { statusCode?: number; response?: { status?: number } }).statusCode ??
      (e as { response?: { status?: number } }).response?.status;
    if (status && PERMANENT.has(status)) {
      // Rejected for good — drop it and let the next poll reconcile local state.
      if (pendingBody.get(id) === body) pendingBody.delete(id);
      retryCount.delete(id);
      console.error("[lists] patch rejected", status);
    } else {
      // Transient (offline / 5xx / timeout) — keep it and retry with backoff.
      const n = (retryCount.get(id) ?? 0) + 1;
      retryCount.set(id, n);
      clearTimeout(pendingTimer.get(id));
      pendingTimer.set(
        id,
        setTimeout(() => flushPatch(id), Math.min(1000 * 2 ** (n - 1), 30000)),
      );
      console.error("[lists] patch failed, will retry", e);
    }
  } finally {
    inFlight.delete(id);
    syncFailing.value = retryCount.size > 0;
  }
};

const queuePatch = (id: string, patch: ListPatch) => {
  pendingBody.set(id, { ...pendingBody.get(id), ...patch });
  retryCount.delete(id); // a fresh user edit resets the backoff
  syncFailing.value = retryCount.size > 0;
  clearTimeout(pendingTimer.get(id));
  pendingTimer.set(
    id,
    setTimeout(() => flushPatch(id), 400),
  );
  hookOnline();
};

// Ensures any pending create or debounced patch for `id` has landed on the
// server before running a server-side atomic operation (e.g. moving items).
const flushNow = async (id: string) => {
  while (inFlight.has(id)) {
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  const create = creating.get(id);
  if (create) await create;
  if (!pendingBody.has(id)) return;
  clearTimeout(pendingTimer.get(id));
  pendingTimer.delete(id);
  await flushPatch(id);
  if (pendingBody.has(id)) {
    throw new Error("pending_write_failed");
  }
};

export const useLists = () => {
  const { ensureColor } = useTagColors();

  const lists = useState<NestList[]>("lists", () => []);
  const loaded = useState<boolean>("lists:loaded", () => false);
  const loadError = useState<boolean>("lists:error", () => false);
  listsState = lists;

  const load = async (retries = 1, { background = false } = {}) => {
    if (loaded.value && !background) return;
    if (!background) loadError.value = false;
    for (let attempt = 0; ; attempt++) {
      try {
        lists.value = await $fetch<NestList[]>("/api/lists", { timeout: REQUEST_TIMEOUT_MS });
        loaded.value = true;
        loadError.value = false;
        for (const tag of new Set(lists.value.flatMap((list) => list.tags ?? []))) ensureColor(tag);
        return;
      } catch (e) {
        const status = getHttpStatus(e);
        if (status === 401) {
          if (!background) loadError.value = false;
          useAuth().user.value = null;
          if (import.meta.client) {
            const current = useRouter().currentRoute.value;
            if (current.path !== "/auth") {
              await navigateTo({ path: "/auth", query: { redirect: current.fullPath } });
            }
          }
          return;
        }
        // Retry only quick failures (micro-drops / 5xx), not full timeouts.
        if (!isTimeoutError(e) && attempt < retries) {
          await new Promise((resolve) => setTimeout(resolve, 800 * 2 ** attempt));
          continue;
        }
        if (!background) loadError.value = true;
        console.error("[lists] load failed", e);
        return;
      }
    }
  };

  const refresh = async () => {
    await load(0, { background: true });
  };

  const reset = () => {
    lists.value = [];
    loaded.value = false;
    loadError.value = false;
  };

  // Active lists only: featured first, then most recently updated on top within each group.
  const sortedLists = computed(() =>
    lists.value
      .filter((list) => !list.archived)
      .sort((a, b) => {
        if (!!a.featured !== !!b.featured) return a.featured ? -1 : 1;
        return b.updatedAt.localeCompare(a.updatedAt);
      }),
  );

  // Archived lists (owned only — non-owners never see archived lists), sorted by archivedAt/updatedAt desc.
  const archivedLists = computed(() =>
    lists.value
      .filter((list) => !!list.archived && list.role !== "editor" && list.role !== "viewer")
      .sort((a, b) => (b.archivedAt ?? b.updatedAt).localeCompare(a.archivedAt ?? a.updatedAt)),
  );

  const allTags = computed(() =>
    [
      ...new Set(lists.value.filter((list) => !list.archived).flatMap((list) => list.tags ?? [])),
    ].sort((a, b) => a.localeCompare(b)),
  );

  const getList = (id: string) => lists.value.find((list) => list.id === id);

  // Titles must be unique (case-insensitive, trimmed).
  const titleExists = (title: string, exceptId?: string) => {
    const normalized = title.trim().toLowerCase();
    return lists.value.some(
      (list) => list.id !== exceptId && list.title.trim().toLowerCase() === normalized,
    );
  };

  // Returns null when the title is empty or already taken: an untitled or
  // duplicate list is never persisted.
  const createList = (title: string): NestList | null => {
    const clean = title.trim();
    if (!clean || titleExists(clean)) return null;
    const now = new Date().toISOString();
    const list: NestList = {
      id: crypto.randomUUID(),
      title: clean,
      items: [],
      featured: false,
      tags: [],
      createdAt: now,
      updatedAt: now,
      role: "owner",
      revision: 0,
      archived: false,
      archivedAt: null,
    };
    lists.value = [list, ...lists.value];
    creating.set(
      list.id,
      $fetch("/api/lists", { method: "POST", body: list }).catch((e) =>
        console.error("[lists] create failed", e),
      ),
    );
    return lists.value[0]!;
  };

  const itemsEqual = (a: ChecklistItem[], b: ChecklistItem[]) =>
    a.length === b.length &&
    a.every(
      (it, i) => it.id === b[i]?.id && it.text === b[i]?.text && it.checked === b[i]?.checked,
    );

  const updateList = (id: string, patch: Partial<Pick<NestList, "title" | "items">>) => {
    const list = getList(id);
    if (!list) return;
    const titleChanged = patch.title !== undefined && patch.title !== list.title;
    const itemsChanged = patch.items !== undefined && !itemsEqual(patch.items, list.items);
    if (!titleChanged && !itemsChanged) return;
    const updatedAt = new Date().toISOString();
    Object.assign(list, patch, { updatedAt });
    queuePatch(id, { ...patch, updatedAt });
  };

  // Append a checklist item at the end of a list (used to restore deleted items).
  const appendItem = (id: string, text: string) => {
    const list = getList(id);
    if (!list) return;
    list.items.push({ id: crypto.randomUUID(), text, checked: false });
    list.updatedAt = new Date().toISOString();
    queuePatch(id, { items: list.items, updatedAt: list.updatedAt });
  };

  // Pinning is per-user (list_pins) and not a content edit: it never bumps
  // updatedAt and goes through its own endpoint rather than a list PATCH.
  const toggleFeatured = async (id: string) => {
    const list = getList(id);
    if (!list) return;
    list.featured = !list.featured;
    const method = list.featured ? "PUT" : "DELETE";
    try {
      const create = creating.get(id);
      if (create) await create;
      await $fetch(`/api/lists/${id}/pin`, { method });
    } catch (e) {
      console.error("[lists] pin failed", e);
    }
  };

  const normalizeTag = (tag: string) => tag.trim().toLowerCase().replace(/\s+/g, "");

  // Tagging is classification, not a content edit: it must not bump updatedAt.
  const setTags = (id: string, tags: string[]): string[] => {
    const list = getList(id);
    if (!list) return [];
    const normalized = [...new Set(tags.map(normalizeTag).filter(Boolean))];
    list.tags = normalized;
    normalized.forEach(ensureColor);
    queuePatch(id, { tags: normalized });
    return normalized;
  };

  const setArchived = (id: string, archived: boolean) => {
    const list = getList(id);
    if (!list) return;
    const archivedAt = archived ? new Date().toISOString() : null;
    list.archived = archived;
    list.archivedAt = archivedAt;
    if (archived) list.isPublic = false;
    const prev = archiving.get(id);
    const op: Promise<void> = (async () => {
      try {
        const create = creating.get(id);
        if (create) await create;
        if (archived && pendingBody.has(id)) {
          await flushNow(id).catch(() => {});
        }
        if (prev) await prev;
        const res = await $fetch<{ revision?: number; archivedAt?: string }>(
          `/api/lists/${id}/archive`,
          archived ? { method: "PUT", body: { archivedAt } } : { method: "DELETE" },
        );
        if (listsState) {
          const l = listsState.value.find((x) => x.id === id);
          if (l) {
            if (res?.revision != null) l.revision = res.revision;
            if (archived && res?.archivedAt) l.archivedAt = res.archivedAt;
          }
        }
      } catch (e) {
        console.error("[lists] archive failed", e);
      }
    })().finally(() => {
      if (archiving.get(id) === op) archiving.delete(id);
    });
    archiving.set(id, op);
  };

  const archiveList = (id: string) => setArchived(id, true);
  const restoreList = (id: string) => setArchived(id, false);

  // Drops a list locally without issuing a server DELETE (e.g. when a non-owner
  // leaves a shared list or loses access to it).
  const dismissList = (id: string) => {
    lists.value = lists.value.filter((list) => list.id !== id);
    clearTimeout(pendingTimer.get(id));
    pendingTimer.delete(id);
    pendingBody.delete(id);
    retryCount.delete(id);
    syncFailing.value = retryCount.size > 0;
  };

  const removeList = (id: string) => {
    dismissList(id);
    const del = async () => {
      try {
        const create = creating.get(id);
        if (create) await create;
        const archive = archiving.get(id);
        if (archive) await archive;
        await $fetch(`/api/lists/${id}`, { method: "DELETE" });
      } catch (e) {
        console.error("[lists] delete failed", e);
      }
    };
    del();
  };

  // Applies a fresh server snapshot to the stored list (realtime poll) without
  // triggering any write-back.
  const applyRemote = (
    id: string,
    snap: {
      title: string;
      items: ChecklistItem[];
      tags: string[];
      updatedAt: string;
      revision: number;
      archived?: boolean;
      archivedAt?: string | null;
    },
  ) => {
    const list = getList(id);
    if (!list) return;
    list.title = snap.title;
    list.items = snap.items;
    list.tags = snap.tags;
    list.updatedAt = snap.updatedAt;
    list.revision = snap.revision;
    if (snap.archived !== undefined) list.archived = snap.archived;
    if (snap.archivedAt !== undefined) list.archivedAt = snap.archivedAt;
  };

  // Moves items atomically from `sourceId` to the end of `targetListId`,
  // preserving text and checked state (no trash entry). Flushes pending edits
  // first so the server moves the latest state.
  const moveItems = async (sourceId: string, targetListId: string, itemIds: string[]) => {
    await flushNow(sourceId);
    await flushNow(targetListId);
    const res = await $fetch<{
      ok: boolean;
      updatedAt?: string;
      movedSourceIds?: string[];
      movedItems: ChecklistItem[];
      sourceRevision?: number;
      targetRevision?: number;
    }>(`/api/lists/${sourceId}/move-items`, {
      method: "POST",
      body: { targetListId, itemIds },
    });

    const movedSet = new Set(res.movedSourceIds ?? []);
    const source = getList(sourceId);
    if (source && movedSet.size) {
      source.items = source.items.filter((it) => !movedSet.has(it.id));
      if (res.updatedAt) source.updatedAt = res.updatedAt;
      if (res.sourceRevision != null) source.revision = res.sourceRevision;
    }
    const target = getList(targetListId);
    if (target && res.movedItems.length) {
      const existing = new Set(target.items.map((it) => it.id));
      target.items = [...target.items, ...res.movedItems.filter((it) => !existing.has(it.id))];
      if (res.updatedAt) target.updatedAt = res.updatedAt;
      if (res.targetRevision != null) target.revision = res.targetRevision;
    }
    return {
      movedIds: res.movedSourceIds ?? [],
      movedCount: res.movedItems.length,
    };
  };

  return {
    lists,
    loaded,
    loadError,
    sortedLists,
    archivedLists,
    allTags,
    getList,
    titleExists,
    createList,
    updateList,
    appendItem,
    moveItems,
    toggleFeatured,
    setTags,
    archiveList,
    restoreList,
    dismissList,
    removeList,
    load,
    refresh,
    reset,
    hasPendingWrite,
    applyRemote,
    syncFailing,
  };
};
