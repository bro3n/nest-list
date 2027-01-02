<script setup lang="ts">
interface LocaleOption {
  label: string;
  value: string;
}

defineProps<{
  localeOptions: LocaleOption[];
  currentLocaleOption?: LocaleOption;
  isDark: boolean;
  isAuthenticated: boolean;
  showLogin?: boolean;
}>();

const emit = defineEmits<{
  updateLocale: [option: LocaleOption];
  toggleDark: [];
  logout: [];
}>();

const open = ref(false);
const openMenu = () => {
  open.value = true;
};
const closeMenu = () => {
  open.value = false;
};

const { count: invitationCount } = useInvitations();

const onUpdateLocale = (option: LocaleOption) => {
  emit("updateLocale", option);
  open.value = false;
};

const onLogout = () => {
  emit("logout");
  open.value = false;
};
</script>

<template>
  <div>
    <UChip
      :text="invitationCount"
      :show="isAuthenticated && invitationCount > 0"
      color="error"
      inset
      :ui="{
        base: 'pointer-events-none h-4 min-w-4 px-1 text-[10px] leading-none font-bold ring-2 ring-slate-200 dark:ring-slate-950',
      }"
    >
      <UButton
        icon="i-heroicons-bars-3"
        color="neutral"
        variant="ghost"
        :aria-label="$t('nav.title')"
        @click="openMenu"
      />
    </UChip>

    <USlideover v-model:open="open" :title="$t('nav.title')">
      <template #body>
        <div class="flex flex-col gap-4">
          <UButton
            v-if="isAuthenticated"
            to="/lists/new"
            icon="i-heroicons-plus"
            block
            :label="$t('lists.add')"
            @click="closeMenu"
          />

          <UButton
            v-if="!isAuthenticated && showLogin"
            to="/auth"
            icon="i-heroicons-arrow-right-end-on-rectangle"
            block
            :label="$t('auth.verify')"
            @click="closeMenu"
          />

          <USelectMenu
            :model-value="currentLocaleOption"
            :items="localeOptions"
            :search-input="false"
            class="w-full"
            @update:model-value="onUpdateLocale"
          />

          <UButton
            v-if="isAuthenticated"
            to="/archives"
            icon="i-heroicons-archive-box"
            color="neutral"
            variant="soft"
            block
            :label="$t('nav.archives')"
            @click="closeMenu"
          />

          <UButton
            v-if="isAuthenticated"
            to="/invitations"
            icon="i-heroicons-inbox"
            color="neutral"
            variant="soft"
            block
            :label="$t('invitations.heading')"
            @click="closeMenu"
          >
            <template v-if="invitationCount > 0" #trailing>
              <span
                class="bg-error text-inverted inline-flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[11px] leading-none font-bold tabular-nums"
              >
                {{ invitationCount }}
              </span>
            </template>
          </UButton>

          <UButton
            :icon="isDark ? 'i-heroicons-sun' : 'i-heroicons-moon'"
            color="neutral"
            variant="soft"
            block
            :label="isDark ? $t('common.lightMode') : $t('common.darkMode')"
            @click="emit('toggleDark')"
          />

          <UButton
            v-if="isAuthenticated"
            to="/account"
            icon="i-heroicons-user-circle"
            color="neutral"
            variant="soft"
            block
            :label="$t('account.heading')"
            @click="closeMenu"
          />

          <UButton
            v-if="isAuthenticated"
            icon="i-heroicons-arrow-right-on-rectangle"
            color="neutral"
            variant="soft"
            block
            :label="$t('auth.logout')"
            @click="onLogout"
          />
        </div>
      </template>
    </USlideover>
  </div>
</template>
