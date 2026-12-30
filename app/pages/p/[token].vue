<script setup lang="ts">
interface PublicList {
  title: string;
  tags: string[];
  items: { id: string; text: string; checked: boolean }[];
  updatedAt: string;
  revision: number;
}

const route = useRoute();
const token = computed(() => route.params.token as string);
const online = useState<boolean>("net:online", () => true);

const data = ref<PublicList | null>(null);
const loading = ref(true);
const notFound = ref(false);
const loadError = ref(false);

const getStatus = (e: unknown) =>
  (e as { response?: { status?: number }; statusCode?: number })?.response?.status ??
  (e as { statusCode?: number })?.statusCode;

const load = async () => {
  const currentToken = token.value;
  loading.value = true;
  notFound.value = false;
  loadError.value = false;
  try {
    const res = await $fetch<PublicList>(`/api/public/${encodeURIComponent(currentToken)}`);
    if (currentToken !== token.value) return;
    data.value = res;
  } catch (e) {
    if (currentToken !== token.value) return;
    if (getStatus(e) === 404) {
      data.value = null;
      notFound.value = true;
    } else {
      loadError.value = true;
      console.error("[public-list] load failed", e);
    }
  } finally {
    if (currentToken === token.value) loading.value = false;
  }
};

watch(token, load, { immediate: true });

// Lightweight polling (`?rev=N`) while the tab is visible and online.
// Adaptive cadence matches the authenticated list page: 2s idle, 1s right after a change.
const IDLE_MS = 2000;
const ACTIVE_MS = 1000;
const ACTIVE_WINDOW_MS = 8000;
let lastRemoteChangeAt = 0;
let pollTimer: ReturnType<typeof setTimeout> | null = null;
let polling = false;
let unmounted = false;

const pollBlocked = () =>
  unmounted ||
  loading.value ||
  notFound.value ||
  !data.value ||
  !online.value ||
  (typeof document !== "undefined" && document.hidden);

const poll = async () => {
  if (polling || pollBlocked()) return;
  const currentToken = token.value;
  const rev = data.value!.revision;
  polling = true;
  try {
    const res = await $fetch<PublicList | { unchanged: true; revision: number }>(
      `/api/public/${encodeURIComponent(currentToken)}`,
      { query: { rev } },
    );
    if (unmounted || currentToken !== token.value) return;
    if ("unchanged" in res) return;
    data.value = res;
    lastRemoteChangeAt = Date.now();
  } catch (e) {
    if (unmounted || currentToken !== token.value) return;
    // If the owner revoked the public link or deleted the list, reflect it immediately.
    if (getStatus(e) === 404) {
      data.value = null;
      notFound.value = true;
    }
    // Transient network / 5xx errors keep the current view and retry on the next tick.
  } finally {
    polling = false;
  }
};

const scheduleNext = () => {
  if (unmounted) return;
  if (pollTimer) clearTimeout(pollTimer);
  const fast = Date.now() - lastRemoteChangeAt < ACTIVE_WINDOW_MS;
  pollTimer = setTimeout(runPoll, fast ? ACTIVE_MS : IDLE_MS);
};
const runPoll = async () => {
  await poll();
  scheduleNext();
};

const onVisibilityChange = () => {
  if (!document.hidden) void poll();
};

watch(online, (isOnline) => {
  if (isOnline) void poll();
});

onMounted(() => {
  document.addEventListener("visibilitychange", onVisibilityChange);
  scheduleNext();
});
onBeforeUnmount(() => {
  unmounted = true;
  if (pollTimer) clearTimeout(pollTimer);
  document.removeEventListener("visibilitychange", onVisibilityChange);
});

useHead(() => ({
  title: data.value?.title ? `${data.value.title} — Nest List` : "Nest List",
  meta: [{ name: "robots", content: "noindex, nofollow" }],
}));
</script>

<template>
  <div class="mx-auto w-full max-w-2xl py-8">
    <div
      v-if="loading"
      class="flex items-center justify-center gap-2 py-12 text-sm text-slate-500 dark:text-slate-400"
    >
      <UIcon name="i-heroicons-arrow-path" class="size-5 animate-spin" />
      <span>{{ $t("sync.loading") }}</span>
    </div>

    <div
      v-else-if="notFound"
      class="flex flex-col items-center justify-center gap-3 py-12 text-center"
    >
      <UIcon name="i-heroicons-link-slash" class="size-10 text-slate-400 dark:text-slate-500" />
      <p class="max-w-sm text-sm text-slate-600 dark:text-slate-300">
        {{ $t("share.publicNotFound") }}
      </p>
    </div>

    <div
      v-else-if="loadError"
      class="flex flex-col items-center justify-center gap-4 py-12 text-center"
    >
      <UIcon name="i-heroicons-signal-slash" class="size-10 text-amber-500" />
      <p class="max-w-sm text-sm text-slate-600 dark:text-slate-300">
        {{ $t("sync.connectionError") }}
      </p>
      <UButton icon="i-heroicons-arrow-path" :label="$t('sync.retry')" @click="load" />
    </div>

    <div v-else-if="data" class="flex flex-col gap-5">
      <div class="flex flex-col items-center gap-2">
        <h1
          class="text-center text-xl font-bold wrap-break-word sm:text-2xl"
          :class="{ 'text-slate-400 dark:text-slate-500': !data.title.trim() }"
        >
          {{ data.title.trim() || $t("list.untitled") }}
        </h1>
        <div v-if="data.tags.length" class="flex flex-wrap justify-center gap-2">
          <TagChip v-for="tag in data.tags" :key="tag" :tag="tag" />
        </div>
        <span class="inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
          <UIcon name="i-heroicons-eye" class="size-4" />
          {{ $t("share.publicReadOnly") }}
        </span>
      </div>

      <p
        v-if="!data.items.length"
        class="py-8 text-center text-sm text-slate-500 dark:text-slate-400"
      >
        {{ $t("share.publicEmpty") }}
      </p>

      <ul v-else class="flex flex-col gap-2">
        <li
          v-for="item in data.items"
          :key="item.id"
          class="flex items-center justify-between gap-3 rounded-lg border border-slate-300 bg-white/70 px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-900/70"
        >
          <span
            class="min-w-0 flex-1 text-sm wrap-break-word sm:text-base"
            :class="item.checked ? 'text-slate-400 line-through dark:text-slate-500' : ''"
          >
            {{ item.text }}
          </span>
          <UIcon
            v-if="item.checked"
            name="i-heroicons-check-circle"
            class="size-5 shrink-0 text-emerald-500"
            aria-hidden="true"
          />
          <span
            v-else
            class="size-5 shrink-0 rounded-full border border-slate-300 dark:border-slate-700"
            aria-hidden="true"
          />
        </li>
      </ul>
    </div>
  </div>
</template>
