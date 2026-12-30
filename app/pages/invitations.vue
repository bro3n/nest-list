<script setup lang="ts">
const { invitations, load, accept, decline } = useInvitations();
const busy = ref<{ id: string; action: "accept" | "decline" } | null>(null);

onMounted(() => load(true));

const run = async (id: string, action: "accept" | "decline", fn: (id: string) => Promise<void>) => {
  busy.value = { id, action };
  try {
    await fn(id);
  } finally {
    busy.value = null;
  }
};
</script>

<template>
  <div class="w-full py-8">
    <h1 class="mb-6 text-2xl font-bold">{{ $t("invitations.heading") }}</h1>

    <p v-if="!invitations.length" class="text-slate-500 dark:text-slate-400">
      {{ $t("invitations.empty") }}
    </p>

    <ul v-else class="flex flex-col gap-2">
      <li
        v-for="inv in invitations"
        :key="inv.id"
        class="flex items-center justify-between gap-3 rounded-lg border border-slate-400 bg-white px-4 py-3 dark:border-slate-800 dark:bg-slate-900"
      >
        <div class="min-w-0">
          <p class="font-medium wrap-break-word">{{ inv.listTitle }}</p>
          <p class="text-xs text-slate-500 dark:text-slate-400">
            <span class="wrap-anywhere sm:hidden">{{ inv.inviterEmail }}</span>
            <span class="hidden sm:inline">
              {{ $t("invitations.from", { email: inv.inviterEmail }) }} ·
            </span>
            <span class="block sm:inline">{{ $t(`share.role.${inv.role}`) }}</span>
          </p>
        </div>
        <div class="flex shrink-0 flex-col gap-1.5 sm:flex-row sm:gap-2">
          <UButton
            icon="i-heroicons-check"
            size="sm"
            :loading="busy?.id === inv.id && busy.action === 'accept'"
            :disabled="busy?.id === inv.id && busy.action !== 'accept'"
            :aria-label="$t('invitations.accept')"
            @click="run(inv.id, 'accept', accept)"
          >
            <span class="hidden sm:inline">{{ $t("invitations.accept") }}</span>
          </UButton>
          <UButton
            icon="i-heroicons-x-mark"
            size="sm"
            color="neutral"
            variant="soft"
            :loading="busy?.id === inv.id && busy.action === 'decline'"
            :disabled="busy?.id === inv.id && busy.action !== 'decline'"
            :aria-label="$t('invitations.decline')"
            @click="run(inv.id, 'decline', decline)"
          >
            <span class="hidden sm:inline">{{ $t("invitations.decline") }}</span>
          </UButton>
        </div>
      </li>
    </ul>
  </div>
</template>
