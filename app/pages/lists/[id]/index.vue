<script setup lang="ts">
import type Sortable from "sortablejs";
import { getHttpStatus } from "~/composables/useAuth";
import type { ChecklistItem, NestList } from "~/composables/useLists";

const route = useRoute();
const router = useRouter();
const { t, locale } = useI18n();
const {
  lists,
  sortedLists,
  getList,
  titleExists,
  createList,
  updateList,
  moveItems,
  setTags,
  archiveList,
  restoreList,
  dismissList,
  removeList,
  allTags,
  hasPendingWrite,
  applyRemote,
  syncFailing,
} = useLists();
const { record: recordDeleted } = useDeletedItems();
const { user } = useAuth();
const { leave } = useSharing();

const routeId = route.params.id as string;
const isNew = routeId === "new";
const initial = isNew ? undefined : getList(routeId);

// null while the list is only a draft (new page, no valid title yet).
const listId = ref<string | null>(isNew ? null : initial ? routeId : null);
// A non-"new" route pointing at an unknown id.
const missing = !isNew && !initial;

// Block creating beyond the per-user cap (the server enforces it too). Every "+"
// entry point lands here, so one guard covers them all.
const toast = useToast();
const overListLimit = isNew && lists.value.filter((l) => l.role === "owner").length >= 200;
onMounted(() => {
  if (!overListLimit) return;
  toast.add({
    title: t("lists.limitReached"),
    color: "warning",
    icon: "i-heroicons-exclamation-triangle",
  });
  router.replace("/");
});

// My role and archive state drive what the UI allows. A draft is always "owner".
// An archived list is read-only for everyone; the owner can still move items out.
const list = computed(() => (listId.value ? getList(listId.value) : undefined));
const isArchived = computed(() => !!list.value?.archived);
const myRole = computed(() => {
  if (isNew || listId.value === null) return "owner";
  return list.value?.role;
});
const isOwner = computed(() => myRole.value === "owner");
const canEdit = computed(
  () => !isArchived.value && (myRole.value === "owner" || myRole.value === "editor"),
);
const canMove = computed(() => canEdit.value || (isArchived.value && isOwner.value));
const canOpenOptions = computed(() => canEdit.value || (isArchived.value && isOwner.value));

// Realtime sync (polling). `editingField` and pending writes gate the merge so a
// remote update never clobbers what the local user is typing.
const editingField = ref<string | null>(null);
const applyingRemote = ref(false);

// Sync is paused when offline or while writes are failing/retrying.
const online = useState<boolean>("net:online", () => true);
const syncPaused = computed(() => !online.value || syncFailing.value);

const title = ref(initial?.title ?? "");
const items = ref<ChecklistItem[]>((initial?.items ?? []).map((item) => ({ ...item })));
const tags = ref<string[]>([...(initial?.tags ?? [])]);

// The last row is always the "add" line (kept empty); every earlier row is a
// real item, which must have content.
const lastIndex = computed(() => items.value.length - 1);
const realItems = () => items.value.filter((item) => item.text.trim());

// The trailing empty "add" row exists only when the user can edit. For a viewer
// there is no add row, so every row is a real item (and keeps its checkbox).
const isAddRow = (index: number) => canEdit.value && index === lastIndex.value;

// Keep exactly one empty row at the end: typing in it turns it into a real item
// and a fresh empty row is appended, so there is no explicit "add" button.
const ensureTrailingEmpty = () => {
  const last = items.value[items.value.length - 1];
  if (!last || last.text !== "") {
    items.value.push({ id: crypto.randomUUID(), text: "", checked: false });
  }
};
if (canEdit.value) ensureTrailingEmpty();

watch(canEdit, (editable) => {
  applyingRemote.value = true;
  if (editable) {
    ensureTrailingEmpty();
  } else {
    dragMode.value = false;
    items.value = realItems();
  }
  nextTick(() => {
    applyingRemote.value = false;
  });
});

// Enter commits the current item (when it has text) and jumps to the next row,
// creating a fresh empty one if needed — so on mobile you can add items rapidly:
// type, Enter, type, Enter. Without this the trailing row's key reads "Go" / does
// nothing. IME composition (e.g. Chinese) is left to confirm on its own.
const onItemEnter = (index: number, event: KeyboardEvent) => {
  if (event.isComposing) return;
  event.preventDefault();
  if (!canEdit.value) return;
  const item = items.value[index];
  if (!item || !item.text.trim()) return;
  ensureTrailingEmpty();
  const nextInput = () =>
    listEl.value
      ?.querySelectorAll<HTMLElement>(".drag-item, .drag-empty")
      ?.[index + 1]?.querySelector<HTMLInputElement>("input");
  // Focus synchronously when the next row already exists (typing appended it), so
  // the mobile keyboard stays open; otherwise fall back after the DOM updates.
  const next = nextInput();
  if (next) next.focus();
  else nextTick(() => nextInput()?.focus());
};

const removeItem = (itemId: string) => {
  const item = items.value.find((i) => i.id === itemId);
  if (item && listId.value) recordDeleted([item], listId.value, title.value.trim());
  items.value = items.value.filter((i) => i.id !== itemId);
};
const hasChecked = computed(() => items.value.some((item) => item.text.trim() && item.checked));
const clearChecked = () => {
  const removed = items.value.filter((item) => item.text.trim() && item.checked);
  if (listId.value) recordDeleted(removed, listId.value, title.value.trim());
  items.value = items.value.filter((item) => !(item.text.trim() && item.checked));
};
const allChecked = computed(() => {
  const real = realItems();
  return real.length > 0 && real.every((item) => item.checked);
});
const checkAll = () => {
  items.value.forEach((item) => {
    if (item.text.trim()) item.checked = true;
  });
};

// Drag-and-drop reordering (touch + mouse) via SortableJS.
// Off by default: rows show checkboxes; toggling on shows move-selection
// checkboxes on the left (replacing remove) and drag handles on the right.
const dragMode = ref(false);
const toggleDragMode = () => {
  dragMode.value = !dragMode.value;
};
const selectedIds = ref<string[]>([]);
const showMoveModal = ref(false);
const closeMoveModal = () => {
  showMoveModal.value = false;
};
const moveSearch = ref("");
const moving = ref(false);

const toggleSelected = (itemId: string) => {
  if (selectedIds.value.includes(itemId)) {
    selectedIds.value = selectedIds.value.filter((id) => id !== itemId);
  } else {
    selectedIds.value = [...selectedIds.value, itemId];
  }
};

const allMoveTargets = computed(() =>
  sortedLists.value.filter(
    (l) => l.id !== listId.value && (l.role === "owner" || l.role === "editor"),
  ),
);
const moveTargets = computed(() => {
  const q = moveSearch.value.trim().toLowerCase();
  if (!q) return allMoveTargets.value;
  return allMoveTargets.value.filter((l) => l.title.toLowerCase().includes(q));
});

const openMoveModal = () => {
  if (!selectedIds.value.length || !allMoveTargets.value.length) return;
  moveSearch.value = "";
  showMoveModal.value = true;
};

const onMoveTo = async (target: NestList) => {
  if (!listId.value || !selectedIds.value.length || moving.value) return;
  moving.value = true;
  try {
    const res = await moveItems(listId.value, target.id, selectedIds.value);
    const movedSet = new Set(res.movedIds);
    applyingRemote.value = true;
    items.value = items.value.filter((it) => !movedSet.has(it.id));
    if (canEdit.value) ensureTrailingEmpty();
    else if (!items.value.length) dragMode.value = false;
    selectedIds.value = [];
    showMoveModal.value = false;
    nextTick(() => {
      applyingRemote.value = false;
    });
    if (res.movedCount > 0) {
      toast.add({
        title: t("list.movedTo", { count: res.movedCount, title: target.title }, res.movedCount),
        color: "success",
        icon: "i-heroicons-check-circle",
      });
    }
  } catch (e) {
    const key = (e as { data?: { statusMessage?: string } })?.data?.statusMessage ?? "";
    toast.add({
      title: key === "too_many_items" ? t("list.moveTargetFull") : t("list.moveError"),
      color: key === "too_many_items" ? "warning" : "error",
      icon: "i-heroicons-exclamation-triangle",
    });
  } finally {
    moving.value = false;
  }
};

const listEl = ref<HTMLElement | null>(null);
let sortable: Sortable | null = null;

// Rebuild the items order from the DOM after a drag, keeping the empty row last.
const applyDragOrder = () => {
  if (!listEl.value) return;
  const ids = Array.from(listEl.value.querySelectorAll<HTMLElement>(".drag-item")).map(
    (el) => el.dataset.id,
  );
  const byId = new Map(items.value.map((item) => [item.id, item]));
  const reordered = ids
    .map((id) => byId.get(id as string))
    .filter((item): item is ChecklistItem => Boolean(item));
  const trailing = items.value.filter((item) => !item.text.trim());
  items.value = [...reordered, ...trailing];
};

// SortableJS is loaded on demand (only when reordering) so it stays out of the
// list page's initial bundle.
const createSortable = async () => {
  if (!canEdit.value || sortable || !listEl.value) return;
  const SortableLib = (await import("sortablejs")).default;
  // The user may have left drag mode (or the view) during the await.
  if (!canEdit.value || !dragMode.value || sortable || !listEl.value) return;
  sortable = SortableLib.create(listEl.value, {
    handle: ".drag-handle",
    draggable: ".drag-item",
    animation: 150,
    // Never let a row cross the trailing empty row.
    onMove: (event) => !event.related?.classList.contains("drag-empty"),
    onEnd: applyDragOrder,
  });
};
const destroySortable = () => {
  sortable?.destroy();
  sortable = null;
};

// Attach SortableJS only in drag mode: while typing (checkbox mode) it would
// fight Vue's DOM patching and steal focus / close the mobile keyboard.
watch(dragMode, (enabled) => {
  if (enabled) {
    if (canEdit.value) nextTick(createSortable);
  } else {
    destroySortable();
    selectedIds.value = [];
  }
});
onBeforeUnmount(destroySortable);

// "Required" is only shown once the field has been touched, so a brand-new
// list doesn't greet the user with an error. A duplicate is flagged live.
const titleTouched = ref(false);
const displayedTitleError = computed(() => {
  const clean = title.value.trim();
  if (!clean) return titleTouched.value ? t("list.titleRequired") : "";
  if (titleExists(clean, listId.value ?? undefined)) return t("list.titleDuplicate");
  return "";
});

// Suggestions: every existing tag, plus the ones already on this list.
const tagItems = computed(() => [...new Set([...allTags.value, ...tags.value])]);

// Force the typed query to lowercase and space-free so neither can be entered
// at all (and so autocomplete matches the normalized existing tags).
const tagSearch = ref("");
watch(tagSearch, (value) => {
  const cleaned = value.toLowerCase().replace(/\s+/g, "");
  if (cleaned !== value) tagSearch.value = cleaned;
});

const onCreateTag = (raw: string) => {
  const normalized = raw.trim().toLowerCase().replace(/\s+/g, "").slice(0, 20);
  if (normalized && tags.value.length < 10 && !tags.value.includes(normalized)) {
    tags.value = [...tags.value, normalized];
  }
  tagSearch.value = "";
};

// Committed when the user leaves the title field (blur or Enter), so a draft
// is created — and the URL switched — only once, not on every keystroke.
// A draft with an empty or duplicate title is never persisted.
const commitTitle = () => {
  if (!canEdit.value) return;
  titleTouched.value = true;
  const clean = title.value.trim();
  if (!clean || titleExists(clean, listId.value ?? undefined)) return;
  if (listId.value === null) {
    const created = createList(clean);
    if (!created) return;
    listId.value = created.id;
    if (realItems().length) updateList(created.id, { items: realItems() });
    if (tags.value.length) tags.value = setTags(created.id, tags.value);
    // Update the address bar silently: a router navigation here would steal
    // focus from the field the user just tabbed into.
    if (import.meta.client) window.history.replaceState(history.state, "", `/lists/${created.id}`);
  } else if (clean !== list.value?.title) {
    updateList(listId.value, { title: clean });
  }
};

watch(
  items,
  () => {
    if (applyingRemote.value || !canEdit.value) return;
    ensureTrailingEmpty();
    if (listId.value === null) return;
    updateList(listId.value, { items: realItems() });
  },
  { deep: true },
);

// Tags are classification, persisted separately so they don't bump updatedAt.
watch(
  tags,
  () => {
    if (applyingRemote.value || !canEdit.value || listId.value === null) return;
    const normalized = setTags(listId.value, tags.value);
    if (normalized.join("\n") !== tags.value.join("\n")) tags.value = normalized;
  },
  { deep: true },
);

interface RemoteList {
  id: string;
  title: string;
  items: ChecklistItem[];
  tags: string[];
  updatedAt: string;
  revision: number;
  archived?: boolean;
  archivedAt?: string | null;
}

// Adaptive cadence: normally every 2s, tightened to 1s for a short window after a
// change from another member — so concurrent editors converge quickly.
const IDLE_MS = 2000;
const ACTIVE_MS = 1000;
const ACTIVE_WINDOW_MS = 8000;
let lastRemoteChangeAt = 0;

// Known revision lives in the store: advanced by our own writes (flush) and by
// merges, so a diff detected here always means a change from someone else.
const knownRev = () => (listId.value ? (getList(listId.value)?.revision ?? 0) : 0);

// Pull a fresh server snapshot into the local editable state (watchers suppressed).
const mergeRemote = (data: RemoteList) => {
  applyingRemote.value = true;
  title.value = data.title;
  items.value = data.items.map((it) => ({ ...it }));
  if (canEdit.value) ensureTrailingEmpty();
  if (selectedIds.value.length) {
    const valid = new Set(data.items.map((it) => it.id));
    selectedIds.value = selectedIds.value.filter((id) => valid.has(id));
  }
  tags.value = [...data.tags];
  applyRemote(data.id, {
    title: data.title,
    items: data.items,
    tags: data.tags,
    updatedAt: data.updatedAt,
    revision: data.revision,
    archived: data.archived,
    archivedAt: data.archivedAt,
  });
  lastRemoteChangeAt = Date.now();
  nextTick(() => {
    applyingRemote.value = false;
  });
};

// Skip while the user is mid-edit, has an unsent change, or the tab is hidden.
const syncBlocked = () =>
  !listId.value ||
  editingField.value !== null ||
  hasPendingWrite(listId.value) ||
  (typeof document !== "undefined" && document.hidden);

const poll = async () => {
  if (syncBlocked()) return;
  const id = listId.value as string;
  try {
    const data = await $fetch<RemoteList | { unchanged: true; revision: number }>(
      `/api/lists/${id}`,
      { query: { rev: knownRev() } },
    );
    if ("unchanged" in data) return;
    if (syncBlocked() || data.id !== listId.value) return; // re-check after the await
    mergeRemote(data);
  } catch (e) {
    // Non-owner lost access (e.g. owner archived or unshared the list): leave immediately.
    if (!leaving.value && !isOwner.value && getHttpStatus(e) === 404) {
      dismissList(id);
      router.push("/");
    }
  }
};

let pollTimer: ReturnType<typeof setTimeout> | null = null;
const scheduleNext = () => {
  const fast = Date.now() - lastRemoteChangeAt < ACTIVE_WINDOW_MS;
  pollTimer = setTimeout(runPoll, fast ? ACTIVE_MS : IDLE_MS);
};
const runPoll = async () => {
  await poll();
  scheduleNext();
};
onMounted(scheduleNext);
onBeforeUnmount(() => {
  if (pollTimer) clearTimeout(pollTimer);
});

const onTitleBlur = () => {
  editingField.value = null;
  commitTitle();
};

const formatDate = (iso: string) =>
  new Intl.DateTimeFormat(locale.value, { dateStyle: "medium", timeStyle: "short" }).format(
    new Date(iso),
  );

const showDeleteConfirm = ref(false);
const closeDeleteConfirm = () => {
  showDeleteConfirm.value = false;
};
const showShare = ref(false);
const openShare = () => {
  showShare.value = true;
};
const showLeaveConfirm = ref(false);
const openLeaveConfirm = () => {
  showLeaveConfirm.value = true;
};
const closeLeaveConfirm = () => {
  showLeaveConfirm.value = false;
};

// Title + tags live in a modal to keep the items front and center. A brand-new
// list opens it straight away so it gets named first. Edits apply live (optimistic),
// so the footer just closes — committing any pending title on the way out.
const showEdit = ref(isNew && !overListLimit);
// The modal doubles as "add a list" (create) and "edit details". The mode is
// captured when it opens so labels/dates don't flip mid-click while a new list
// is being created (which would shift the layout and steal the button click).
const editMode = ref(false);
const openEdit = () => {
  if (!canOpenOptions.value) return;
  editMode.value = listId.value !== null;
  showEdit.value = true;
};
const closeEdit = () => {
  commitTitle();
  // Creating with an invalid title: keep the modal open so the error shows.
  if (!editMode.value && listId.value === null) return;
  showEdit.value = false;
};

// Dismissing the create modal (X / backdrop) without naming the list must not
// strand the user on an untitled draft — go back instead of creating nothing.
watch(showEdit, (isOpen) => {
  if (!isOpen && isNew && listId.value === null) {
    if (import.meta.client && window.history.length > 1) router.back();
    else router.push("/");
  }
});

// Archive / delete / restore actions (owner only).
const onArchive = () => {
  showEdit.value = false;
  if (listId.value) archiveList(listId.value);
  router.push("/");
};

const onRestore = () => {
  showEdit.value = false;
  if (!listId.value) return;
  restoreList(listId.value);
  toast.add({
    title: t("list.restoredToast"),
    color: "success",
    icon: "i-heroicons-check-circle",
  });
};

const onEditDelete = () => {
  showEdit.value = false;
  showDeleteConfirm.value = true;
};

const onDelete = () => {
  if (listId.value) removeList(listId.value);
  router.push("/archives");
};

const leaving = ref(false);
const onLeave = async () => {
  if (!listId.value || !user.value || leaving.value) return;
  leaving.value = true;
  if (pollTimer) {
    clearTimeout(pollTimer);
    pollTimer = null;
  }
  try {
    await leave(listId.value, user.value.id);
    showLeaveConfirm.value = false;
    router.push("/");
  } catch (e) {
    console.error("[share] leave failed", e);
    toast.add({
      title: t("share.errorGeneric"),
      color: "error",
      icon: "i-heroicons-exclamation-triangle",
    });
    scheduleNext();
  } finally {
    leaving.value = false;
  }
};
</script>

<template>
  <div class="w-full py-8">
    <div v-if="!missing" class="mb-4 flex flex-col gap-2">
      <h1
        class="text-center text-xl font-bold wrap-break-word sm:text-2xl"
        :class="{ 'text-slate-400 dark:text-slate-500': !title.trim() }"
      >
        {{ title.trim() || $t("list.untitled") }}
      </h1>
      <div v-if="tags.length" class="flex flex-wrap justify-center gap-2">
        <TagChip v-for="tag in tags" :key="tag" :tag="tag" />
      </div>
    </div>

    <div class="mb-6 flex items-center justify-between gap-4">
      <UButton
        :to="isArchived ? '/archives' : '/'"
        icon="i-heroicons-arrow-left"
        color="neutral"
        variant="ghost"
        :aria-label="$t('list.back')"
      >
        <span class="hidden sm:inline">{{ $t("list.back") }}</span>
      </UButton>
      <div class="flex items-center gap-2 sm:gap-3">
        <UButton
          v-if="listId && isOwner && isArchived"
          icon="i-heroicons-arrow-uturn-left"
          color="neutral"
          variant="ghost"
          :aria-label="$t('list.restore')"
          @click="onRestore"
        >
          <span class="hidden sm:inline">{{ $t("list.restore") }}</span>
        </UButton>
        <UButton
          v-if="canOpenOptions"
          icon="i-heroicons-pencil-square"
          color="neutral"
          variant="ghost"
          :aria-label="$t('list.editDetails')"
          @click="openEdit"
        >
          <span class="hidden sm:inline">{{ $t("list.edit") }}</span>
        </UButton>
        <UButton
          v-if="listId && canEdit"
          :to="`/lists/${listId}/trash`"
          icon="i-heroicons-trash"
          color="neutral"
          variant="ghost"
          :aria-label="$t('nav.trash')"
        >
          <span class="hidden sm:inline">{{ $t("nav.trash") }}</span>
        </UButton>
        <UButton
          v-if="listId && isOwner && !isArchived"
          icon="i-heroicons-share"
          color="neutral"
          variant="ghost"
          :aria-label="$t('share.title')"
          @click="openShare"
        >
          <span class="hidden sm:inline">{{ $t("share.title") }}</span>
        </UButton>
        <UButton
          v-if="listId && myRole && !isOwner"
          icon="i-heroicons-arrow-left-on-rectangle"
          color="neutral"
          variant="ghost"
          :aria-label="$t('share.leave')"
          @click="openLeaveConfirm"
        >
          <span class="hidden sm:inline">{{ $t("share.leave") }}</span>
        </UButton>
      </div>
    </div>

    <p v-if="missing" class="text-slate-500 dark:text-slate-400">
      {{ $t("list.notFound") }}
    </p>

    <div v-else class="flex flex-col gap-4">
      <p
        v-if="syncPaused"
        class="flex items-center gap-2 rounded-md bg-amber-100 px-3 py-2 text-sm text-amber-800 dark:bg-amber-950/50 dark:text-amber-300"
      >
        <UIcon name="i-heroicons-cloud" class="size-4 shrink-0" />
        {{ $t("sync.paused") }}
      </p>

      <p v-if="list && !isOwner" class="text-sm text-slate-500 dark:text-slate-400">
        {{ $t("share.sharedBy", { email: list.ownerEmail }) }} · {{ $t(`share.role.${myRole}`) }}
      </p>

      <UFormField>
        <div ref="listEl" class="flex flex-col gap-2">
          <div
            v-for="(item, index) in items"
            :key="item.id"
            :data-id="item.id"
            class="flex items-center gap-2"
            :class="isAddRow(index) ? 'drag-empty' : 'drag-item'"
          >
            <UButton
              v-if="canEdit && !isAddRow(index) && !dragMode"
              icon="i-heroicons-x-mark"
              color="neutral"
              variant="ghost"
              class="item-remove"
              :aria-label="$t('list.removeItem')"
              @click="removeItem(item.id)"
            />
            <UCheckbox
              v-else-if="canMove && !isAddRow(index) && dragMode"
              :model-value="selectedIds.includes(item.id)"
              size="lg"
              class="shrink-0 px-1"
              :aria-label="$t('list.selectToMove')"
              @update:model-value="toggleSelected(item.id)"
            />
            <UInput
              v-model="item.text"
              :placeholder="isAddRow(index) ? $t('list.itemPlaceholder') : $t('list.itemRequired')"
              :readonly="!canEdit"
              :color="!isAddRow(index) && !item.text.trim() ? 'error' : undefined"
              :highlight="!isAddRow(index) && !item.text.trim()"
              class="item-field flex-1"
              :maxlength="100"
              enterkeyhint="next"
              :ui="{
                base: [
                  item.checked ? 'line-through text-slate-400 dark:text-slate-500' : '',
                  isAddRow(index)
                    ? 'border border-dashed border-slate-400 bg-transparent ring-0 focus-visible:border-solid focus-visible:border-primary focus-visible:ring-0 dark:border-slate-700'
                    : '',
                ],
              }"
              @focus="editingField = item.id"
              @blur="editingField = null"
              @keydown.enter="onItemEnter(index, $event)"
            />
            <span
              v-if="canEdit && dragMode && !isAddRow(index)"
              class="drag-handle flex cursor-grab touch-none text-slate-400 active:cursor-grabbing"
              :aria-label="$t('list.reorder')"
            >
              <UIcon name="i-heroicons-bars-2" class="size-5" />
            </span>
            <UCheckbox
              v-show="!isAddRow(index) && !dragMode"
              v-model="item.checked"
              :disabled="!canEdit"
              size="xl"
            />
          </div>
        </div>

        <div v-if="canEdit || (canMove && items.length)" class="mt-3 flex flex-wrap gap-2">
          <UButton
            v-if="canEdit && !dragMode"
            icon="i-heroicons-check-circle"
            color="info"
            variant="soft"
            :disabled="allChecked"
            :label="$t('list.checkAll')"
            @click="checkAll"
          />
          <UButton
            v-if="canEdit && !dragMode"
            icon="i-heroicons-trash"
            color="warning"
            variant="soft"
            :disabled="!hasChecked"
            :label="$t('list.clearChecked')"
            @click="clearChecked"
          />
          <UButton
            v-if="dragMode"
            icon="i-heroicons-arrow-right-circle"
            color="primary"
            variant="soft"
            :disabled="!selectedIds.length || !allMoveTargets.length"
            :label="$t('list.move')"
            :aria-label="
              selectedIds.length
                ? $t('list.moveSelected', { count: selectedIds.length })
                : $t('list.move')
            "
            @click="openMoveModal"
          >
            <template v-if="selectedIds.length > 0" #trailing>
              <span
                class="bg-primary text-inverted inline-flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[11px] leading-none font-bold tabular-nums"
              >
                {{ selectedIds.length }}
              </span>
            </template>
          </UButton>
          <UButton
            v-if="canEdit"
            :icon="dragMode ? 'i-heroicons-check' : 'i-heroicons-arrows-up-down'"
            color="neutral"
            :variant="dragMode ? 'solid' : 'soft'"
            :class="dragMode ? 'ms-auto' : ''"
            :label="dragMode ? $t('common.done') : $t('list.reorderMode')"
            @click="toggleDragMode"
          />
          <UButton
            v-else
            :icon="dragMode ? 'i-heroicons-check' : 'i-heroicons-arrow-right-circle'"
            color="neutral"
            :variant="dragMode ? 'solid' : 'soft'"
            :class="dragMode ? 'ms-auto' : ''"
            :disabled="!dragMode && !allMoveTargets.length"
            :label="dragMode ? $t('common.done') : $t('list.move')"
            @click="toggleDragMode"
          />
        </div>
      </UFormField>
    </div>

    <UModal v-model:open="showDeleteConfirm" :title="$t('list.deleteConfirmTitle')">
      <template #body>
        <p class="text-sm text-slate-600 dark:text-slate-300">
          {{ $t("list.deleteConfirmMessage") }}
        </p>
      </template>
      <template #footer>
        <div class="flex w-full justify-end gap-2">
          <UButton
            color="neutral"
            variant="ghost"
            :label="$t('common.cancel')"
            @click="closeDeleteConfirm"
          />
          <UButton color="error" :label="$t('list.delete')" @click="onDelete" />
        </div>
      </template>
    </UModal>

    <UModal v-model:open="showLeaveConfirm" :title="$t('share.leaveConfirmTitle')">
      <template #body>
        <p class="text-sm text-slate-600 dark:text-slate-300">
          {{ $t("share.leaveConfirmMessage") }}
        </p>
      </template>
      <template #footer>
        <div class="flex w-full justify-end gap-2">
          <UButton
            color="neutral"
            variant="ghost"
            :disabled="leaving"
            :label="$t('common.cancel')"
            @click="closeLeaveConfirm"
          />
          <UButton color="error" :loading="leaving" :label="$t('share.leave')" @click="onLeave" />
        </div>
      </template>
    </UModal>

    <UModal
      v-model:open="showEdit"
      :title="editMode ? $t('list.editDetails') : $t('list.addTitle')"
    >
      <template #body>
        <div class="flex flex-col gap-4">
          <UFormField :label="$t('list.titleLabel')" :error="displayedTitleError || undefined">
            <UInput
              v-model="title"
              :placeholder="$t('list.untitled')"
              :disabled="isArchived"
              autofocus
              class="w-full"
              :maxlength="50"
              @focus="editingField = 'title'"
              @blur="onTitleBlur"
              @keyup.enter="commitTitle"
            />
          </UFormField>

          <UFormField :label="$t('list.tagsLabel')">
            <UInputMenu
              v-model="tags"
              v-model:search-term="tagSearch"
              :items="tagItems"
              :disabled="isArchived"
              multiple
              create-item
              :placeholder="$t('list.tagsPlaceholder')"
              class="w-full"
              @create="onCreateTag"
            />
          </UFormField>

          <dl
            v-if="list && editMode"
            class="flex flex-col gap-1 text-sm text-slate-500 dark:text-slate-400"
          >
            <div class="flex gap-2">
              <dt>{{ $t("list.createdAt") }}</dt>
              <dd>{{ formatDate(list.createdAt) }}</dd>
            </div>
            <div class="flex gap-2">
              <dt>{{ $t("list.updatedAt") }}</dt>
              <dd>{{ formatDate(list.updatedAt) }}</dd>
            </div>
            <div v-if="isArchived && list.archivedAt" class="flex gap-2">
              <dt>{{ $t("list.archivedAt") }}</dt>
              <dd>{{ formatDate(list.archivedAt) }}</dd>
            </div>
          </dl>
        </div>
      </template>
      <template #footer>
        <div class="flex w-full items-center justify-between gap-2">
          <UButton
            v-if="listId && isOwner && editMode && !isArchived"
            icon="i-heroicons-archive-box-arrow-down"
            color="warning"
            variant="ghost"
            :label="$t('list.archive')"
            @click="onArchive"
          />
          <UButton
            v-else-if="listId && isOwner && editMode && isArchived"
            icon="i-heroicons-archive-box-x-mark"
            color="error"
            variant="ghost"
            :label="$t('list.delete')"
            @click="onEditDelete"
          />
          <UButton
            class="ms-auto"
            :label="editMode ? $t('common.done') : $t('lists.add')"
            @click="closeEdit"
          />
        </div>
      </template>
    </UModal>

    <UModal v-model:open="showMoveModal" :title="$t('list.moveTitle')">
      <template #body>
        <div class="flex flex-col gap-3">
          <UInput
            v-if="allMoveTargets.length > 5"
            v-model="moveSearch"
            icon="i-heroicons-magnifying-glass"
            :placeholder="$t('list.moveSearchPlaceholder')"
            class="w-full"
          />
          <p v-if="!moveTargets.length" class="text-sm text-slate-500 dark:text-slate-400">
            {{ $t("list.moveNoTarget") }}
          </p>
          <div v-else class="flex max-h-72 flex-col gap-1.5 overflow-y-auto">
            <UButton
              v-for="target in moveTargets"
              :key="target.id"
              color="neutral"
              variant="soft"
              block
              class="justify-between"
              :disabled="moving"
              @click="onMoveTo(target)"
            >
              <span class="min-w-0 truncate">{{ target.title }}</span>
              <span class="flex shrink-0 items-center gap-1.5 text-slate-400">
                <UIcon v-if="target.shared" name="i-heroicons-users" class="size-4" />
                <UIcon
                  v-if="target.featured"
                  name="i-heroicons-star-solid"
                  class="size-4 text-amber-400"
                />
              </span>
            </UButton>
          </div>
        </div>
      </template>
      <template #footer>
        <div class="flex w-full justify-end">
          <UButton
            color="neutral"
            variant="ghost"
            :disabled="moving"
            :label="$t('common.cancel')"
            @click="closeMoveModal"
          />
        </div>
      </template>
    </UModal>

    <ShareDialog
      v-if="listId"
      v-model:open="showShare"
      :list-id="listId"
      :list-title="title.trim() || undefined"
    />
  </div>
</template>
