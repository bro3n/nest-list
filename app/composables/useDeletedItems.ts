import type { ChecklistItem } from "~/composables/useLists";

export interface DeletedItem {
  id: string;
  text: string;
  checked: boolean;
  listId: string;
  listTitle: string;
  deletedAt: string;
  deletedByEmail?: string;
}

// Kept per list, most recent first (also enforced server-side).
const MAX_PER_LIST = 100;

// Incremented on every local mutation or reset so an in-flight fetch never
// overwrites newer optimistic state (or repopulates after logout).
let mutationSeq = 0;

// Trash persisted in D1 (via /api/trash), shared per list and optimistic like useLists.
export const useDeletedItems = () => {
  const deleted = useState<DeletedItem[]>("deletedItems", () => []);
  const loaded = useState<boolean>("deletedItems:loaded", () => false);
  const { user } = useAuth();

  const load = async () => {
    if (loaded.value) return;
    const seq = mutationSeq;
    try {
      const items = await $fetch<DeletedItem[]>("/api/trash");
      if (seq !== mutationSeq) return;
      deleted.value = items;
      loaded.value = true;
    } catch (e) {
      console.error("[trash] load failed", e);
    }
  };

  // Always fetches fresh trash entries for one list (used when opening or polling
  // the trash page so changes from other members appear promptly).
  const loadList = async (listId: string) => {
    const seq = mutationSeq;
    try {
      const items = await $fetch<DeletedItem[]>("/api/trash", { query: { listId } });
      if (seq !== mutationSeq) return;
      deleted.value = [...items, ...deleted.value.filter((entry) => entry.listId !== listId)];
    } catch (e) {
      console.error("[trash] load list failed", e);
    }
  };

  const reset = () => {
    mutationSeq++;
    deleted.value = [];
    loaded.value = false;
  };

  // Most recently deleted first.
  const sorted = computed(() =>
    [...deleted.value].sort((a, b) => b.deletedAt.localeCompare(a.deletedAt)),
  );

  const record = (items: ChecklistItem[], listId: string, listTitle: string) => {
    const now = new Date().toISOString();
    const deletedByEmail = user.value?.email;
    const entries: DeletedItem[] = items
      .filter((item) => item.text.trim())
      .map((item) => ({
        id: crypto.randomUUID(),
        text: item.text,
        checked: item.checked,
        listId,
        listTitle,
        deletedAt: now,
        deletedByEmail,
      }));
    if (!entries.length) return;
    mutationSeq++;
    // Prepend the new entries (newest first), then cap each list to its limit.
    const counts: Record<string, number> = {};
    deleted.value = [...entries, ...deleted.value].filter((entry) => {
      const next = (counts[entry.listId] ?? 0) + 1;
      counts[entry.listId] = next;
      return next <= MAX_PER_LIST;
    });
    $fetch("/api/trash", { method: "POST", body: { entries } }).catch((e) =>
      console.error("[trash] record failed", e),
    );
  };

  const remove = (id: string) => {
    mutationSeq++;
    deleted.value = deleted.value.filter((entry) => entry.id !== id);
    $fetch(`/api/trash/${id}`, { method: "DELETE" }).catch((e) =>
      console.error("[trash] remove failed", e),
    );
  };

  const clear = (listId: string) => {
    mutationSeq++;
    deleted.value = deleted.value.filter((entry) => entry.listId !== listId);
    $fetch("/api/trash", { method: "DELETE", query: { listId } }).catch((e) =>
      console.error("[trash] clear failed", e),
    );
  };

  return { deleted, sorted, record, remove, clear, load, loadList, reset };
};
