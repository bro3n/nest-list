<script setup lang="ts">
const { archivedLists } = useLists();
</script>

<template>
  <div class="w-full py-8">
    <div class="mb-4 flex flex-col gap-2">
      <h1 class="text-center text-xl font-bold wrap-break-word sm:text-2xl">
        {{ $t("lists.archivedHeading") }}
      </h1>
    </div>

    <div class="mb-6 flex items-center justify-between gap-4">
      <UButton
        to="/"
        icon="i-heroicons-arrow-left"
        color="neutral"
        variant="ghost"
        :label="$t('list.back')"
      />
    </div>

    <p v-if="!archivedLists.length" class="text-slate-500 dark:text-slate-400">
      {{ $t("lists.archivedEmpty") }}
    </p>

    <ul v-else class="flex flex-col gap-2">
      <li
        v-for="list in archivedLists"
        :key="list.id"
        class="flex items-center gap-1 rounded-lg border border-slate-400 bg-white px-4 transition hover:border-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-slate-700"
      >
        <NuxtLink :to="`/lists/${list.id}`" class="flex flex-1 items-center justify-between py-3">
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
  </div>
</template>
