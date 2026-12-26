<script setup lang="ts">
interface PublicList {
  title: string;
  tags: string[];
  items: { id: string; text: string; checked: boolean }[];
  updatedAt: string;
}

const route = useRoute();
const token = computed(() => route.params.token as string);

const data = ref<PublicList | null>(null);
const loading = ref(true);
const notFound = ref(false);
const loadError = ref(false);

const load = async () => {
  loading.value = true;
  notFound.value = false;
  loadError.value = false;
  try {
    data.value = await $fetch<PublicList>(`/api/public/${encodeURIComponent(token.value)}`);
  } catch (e) {
    const status =
      (e as { response?: { status?: number }; statusCode?: number })?.response?.status ??
      (e as { statusCode?: number })?.statusCode;
    if (status === 404) {
      notFound.value = true;
    } else {
      loadError.value = true;
      console.error("[public-list] load failed", e);
    }
  } finally {
    loading.value = false;
  }
};

watch(token, load, { immediate: true });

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
