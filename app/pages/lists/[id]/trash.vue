<script setup lang="ts">
import type { DeletedItem } from "~/composables/useDeletedItems";

const route = useRoute();
const router = useRouter();
const { locale } = useI18n();
const { sorted, remove, clear, load } = useDeletedItems();
const { getList, appendItem } = useLists();

// Trash is loaded lazily (lists are already loaded at boot).
onMounted(load);

const id = route.params.id as string;
const list = computed(() => getList(id));
const entries = computed(() => sorted.value.filter((entry) => entry.listId === id));
const showClearConfirm = ref(false);

const formatDate = (iso: string) =>
  new Intl.DateTimeFormat(locale.value, { dateStyle: "medium", timeStyle: "short" }).format(
    new Date(iso),
  );

const restore = (entry: DeletedItem) => {
  appendItem(id, entry.text);
  remove(entry.id);
};

const onClearAll = () => {
  clear(id);
  showClearConfirm.value = false;
};
</script>

<template>
  <div class="w-full py-8">
    <div v-if="list" class="mb-4 flex flex-col gap-2">
      <h1 class="text-center text-xl font-bold wrap-break-word sm:text-2xl">
        {{ $t("trash.heading") }}
      </h1>
    </div>

    <div class="mb-6 flex items-center justify-between gap-4">
      <UButton
        icon="i-heroicons-arrow-left"
        color="neutral"
        variant="ghost"
        :label="$t('list.back')"
        @click="router.push(`/lists/${id}`)"
      />
      <UButton
        v-if="list && entries.length"
        icon="i-heroicons-trash"
        color="error"
        variant="soft"
        :label="$t('trash.clearAll')"
        @click="showClearConfirm = true"
      />
    </div>

    <p v-if="!list" class="text-slate-500 dark:text-slate-400">
      {{ $t("list.notFound") }}
    </p>

    <template v-else>
      <p v-if="!entries.length" class="text-slate-500 dark:text-slate-400">
        {{ $t("trash.empty") }}
      </p>

      <ul v-else class="flex flex-col gap-2">
        <li
          v-for="entry in entries"
          :key="entry.id"
          class="flex items-center justify-between gap-3 rounded-lg border border-slate-400 bg-white px-4 py-3 dark:border-slate-800 dark:bg-slate-900"
        >
          <div class="min-w-0">
            <p class="truncate text-[0.8rem] font-medium sm:text-base">{{ entry.text }}</p>
            <p class="truncate text-xs text-slate-500 dark:text-slate-400">
              {{ formatDate(entry.deletedAt) }}
            </p>
          </div>

          <UButton
            icon="i-heroicons-arrow-uturn-left"
            size="sm"
            variant="soft"
            :label="$t('trash.restore')"
            @click="restore(entry)"
          />
        </li>
      </ul>

      <UModal v-model:open="showClearConfirm" :title="$t('trash.clearConfirmTitle')">
        <template #body>
          <p class="text-sm text-slate-600 dark:text-slate-300">
            {{ $t("trash.clearConfirmMessage") }}
          </p>
        </template>
        <template #footer>
          <div class="flex w-full justify-end gap-2">
            <UButton
              color="neutral"
              variant="ghost"
              :label="$t('common.cancel')"
              @click="showClearConfirm = false"
            />
            <UButton color="error" :label="$t('trash.clearAll')" @click="onClearAll" />
          </div>
        </template>
      </UModal>
    </template>
  </div>
</template>
