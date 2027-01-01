<script setup lang="ts">
const { sortedLists, allTags, toggleFeatured } = useLists();

const activeTag = ref<string | null>(null);

watch(allTags, (tags) => {
  if (activeTag.value && !tags.includes(activeTag.value)) activeTag.value = null;
});

const toggleFilter = (tag: string) => {
  activeTag.value = activeTag.value === tag ? null : tag;
};

const visibleLists = computed(() =>
  activeTag.value
    ? sortedLists.value.filter((list) => list.tags?.includes(activeTag.value as string))
    : sortedLists.value,
);
</script>

<template>
  <div class="w-full py-8">
    <div class="mb-4 flex items-center justify-between gap-2">
      <div v-if="allTags.length" class="flex flex-wrap items-center gap-2">
        <button
          type="button"
          class="rounded-full px-3 py-1 text-sm font-medium transition"
          :class="
            activeTag === null
              ? 'bg-slate-800 text-white dark:bg-white dark:text-slate-900'
              : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
          "
          @click="activeTag = null"
        >
          {{ $t("lists.allTags") }}
        </button>
        <TagChip
          v-for="tag in allTags"
          :key="tag"
          :tag="tag"
          clickable
          :active="activeTag === tag"
          @click="toggleFilter(tag)"
        />
      </div>
      <UButton
        to="/archives"
        icon="i-heroicons-archive-box"
        color="neutral"
        variant="ghost"
        class="ms-auto shrink-0"
        :aria-label="$t('nav.archives')"
      >
        <span class="hidden sm:inline">{{ $t("nav.archives") }}</span>
      </UButton>
    </div>

    <p v-if="!sortedLists.length" class="text-slate-500 dark:text-slate-400">
      {{ $t("lists.empty") }}
    </p>
    <p v-else-if="!visibleLists.length" class="text-slate-500 dark:text-slate-400">
      {{ $t("lists.noneForTag") }}
    </p>

    <ul v-else class="flex flex-col gap-2">
      <li
        v-for="list in visibleLists"
        :key="list.id"
        class="flex items-center gap-1 rounded-lg border border-slate-400 bg-white pr-3 transition hover:border-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-slate-700"
      >
        <UButton
          :icon="list.featured ? 'i-heroicons-star-solid' : 'i-heroicons-star'"
          :color="list.featured ? 'warning' : 'neutral'"
          variant="ghost"
          :aria-label="list.featured ? $t('list.unpin') : $t('list.pin')"
          @click="toggleFeatured(list.id)"
        />
        <NuxtLink
          :to="`/lists/${list.id}`"
          class="flex flex-1 items-center justify-between py-3 pr-1"
        >
          <span class="flex flex-wrap items-center gap-2">
            <span class="font-medium">{{ list.title || $t("list.untitled") }}</span>
            <UIcon
              v-if="list.shared"
              name="i-heroicons-user-group"
              class="text-slate-400"
              :title="
                list.role === 'owner'
                  ? $t('share.sharedWithOthers')
                  : $t('share.sharedBy', { email: list.ownerEmail })
              "
            />
            <UIcon
              v-if="list.isPublic"
              name="i-heroicons-globe-alt"
              class="text-slate-400"
              :title="$t('share.publicIndicator')"
            />
            <TagChip v-for="tag in list.tags" :key="tag" :tag="tag" />
          </span>
          <UIcon name="i-heroicons-chevron-right" class="text-slate-400" />
        </NuxtLink>
      </li>
    </ul>

    <NuxtLink
      to="/lists/new"
      class="mt-2 flex items-center justify-center gap-2 rounded-lg border border-dashed border-slate-400 px-3 py-3 text-sm font-medium text-slate-600 transition hover:border-slate-500 hover:bg-white/60 hover:text-slate-900 sm:hidden dark:border-slate-700 dark:text-slate-400 dark:hover:border-slate-500 dark:hover:bg-slate-900/60 dark:hover:text-white"
    >
      <UIcon name="i-heroicons-plus" class="size-5" />
      <span>{{ $t("lists.newPlaceholder") }}</span>
    </NuxtLink>
  </div>
</template>
