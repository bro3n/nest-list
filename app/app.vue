<script setup lang="ts">
const appConfig = useAppConfig();
const { locale, locales, setLocale } = useI18n();

const flagMap: Record<string, string> = { fr: "🇫🇷", en: "🇬🇧", es: "🇪🇸", zh: "🇨🇳" };

const localeOptions = computed(() =>
  locales.value.map((l) => {
    const code = typeof l === "string" ? l : l.code;
    const name = typeof l === "string" ? l : l.name || l.code;
    return { label: `${flagMap[code]} ${name}`, value: code };
  }),
);
const currentLocaleOption = computed(() =>
  localeOptions.value.find((opt) => opt.value === locale.value),
);
const updateLocale = (option: { value: string }) => {
  setLocale(option.value as typeof locale.value);
};

const year = new Date().getFullYear();

const colorMode = useColorMode();
const isDark = computed(() => colorMode.value === "dark");
const toggleDark = () => {
  colorMode.preference = colorMode.value === "dark" ? "light" : "dark";
};

const route = useRoute();
const router = useRouter();
const isPublicPage = computed(() => route.path.startsWith("/p/"));
const { isAuthenticated, authError, checking, fetchMe, logout } = useAuth();
const lists = useLists();
const colors = useTagColors();
const invitations = useInvitations();
const { count: invitationCount } = invitations;
const retrying = ref(false);
const showConnectionError = computed(
  () => authError.value || (isAuthenticated.value && lists.loadError.value && !lists.loaded.value),
);
const showInitialLoading = computed(
  () => isAuthenticated.value && !lists.loaded.value && !lists.loadError.value,
);
const retryConnection = async () => {
  retrying.value = true;
  try {
    if (authError.value) {
      await fetchMe(0);
    } else if (isAuthenticated.value && lists.loadError.value) {
      await Promise.all([lists.load(0), colors.load(), invitations.load()]);
    }
  } finally {
    retrying.value = false;
  }
};
const onLogout = async () => {
  await logout();
  await router.push("/auth");
};

useHead({
  title: appConfig.title,
});
</script>

<template>
  <UApp :tooltip="{ delayDuration: 200 }">
    <div
      class="flex min-h-dvh flex-col bg-slate-200 text-slate-900 dark:bg-slate-950 dark:text-white"
    >
      <header class="border-b border-slate-400 dark:border-slate-800">
        <div class="mx-auto flex w-full max-w-5xl items-center justify-between gap-4 px-4 py-3">
          <NuxtLink to="/" :aria-label="$t('nav.title')" class="shrink-0">
            <AppLogo :tile="false" />
          </NuxtLink>

          <nav class="hidden items-center gap-3 sm:flex">
            <UButton
              v-if="isAuthenticated"
              to="/lists/new"
              icon="i-heroicons-plus"
              size="sm"
              :label="$t('lists.add')"
            />

            <UButton
              v-if="!isAuthenticated && isPublicPage"
              to="/auth"
              icon="i-heroicons-arrow-right-end-on-rectangle"
              size="sm"
              :label="$t('auth.verify')"
            />

            <USelectMenu
              :model-value="currentLocaleOption"
              :items="localeOptions"
              :search-input="false"
              class="w-40"
              @update:model-value="updateLocale"
            />

            <UTooltip v-if="isAuthenticated" :text="$t('nav.archives')">
              <UButton
                to="/archives"
                icon="i-heroicons-archive-box"
                color="neutral"
                variant="ghost"
                :aria-label="$t('nav.archives')"
              />
            </UTooltip>

            <UChip
              v-if="isAuthenticated"
              :text="invitationCount"
              :show="invitationCount > 0"
              color="error"
              inset
              :ui="{
                base: 'pointer-events-none h-4 min-w-4 px-1 text-[10px] leading-none font-bold ring-2 ring-slate-200 dark:ring-slate-950',
              }"
            >
              <UTooltip :text="$t('invitations.heading')">
                <UButton
                  to="/invitations"
                  icon="i-heroicons-inbox"
                  color="neutral"
                  variant="ghost"
                  :aria-label="$t('invitations.heading')"
                />
              </UTooltip>
            </UChip>

            <UTooltip :text="isDark ? $t('common.lightMode') : $t('common.darkMode')">
              <UButton
                :icon="isDark ? 'i-heroicons-sun' : 'i-heroicons-moon'"
                color="neutral"
                variant="ghost"
                :aria-label="isDark ? $t('common.lightMode') : $t('common.darkMode')"
                @click="toggleDark"
              />
            </UTooltip>

            <UTooltip v-if="isAuthenticated" :text="$t('account.heading')">
              <UButton
                to="/account"
                icon="i-heroicons-user-circle"
                color="neutral"
                variant="ghost"
                :aria-label="$t('account.heading')"
              />
            </UTooltip>

            <UTooltip v-if="isAuthenticated" :text="$t('auth.logout')">
              <UButton
                icon="i-heroicons-arrow-right-on-rectangle"
                color="neutral"
                variant="ghost"
                :aria-label="$t('auth.logout')"
                @click="onLogout"
              />
            </UTooltip>
          </nav>

          <MobileMenu
            :locale-options="localeOptions"
            :current-locale-option="currentLocaleOption"
            :is-dark="isDark"
            :is-authenticated="isAuthenticated"
            :show-login="!isAuthenticated && isPublicPage"
            class="sm:hidden"
            @update-locale="updateLocale"
            @toggle-dark="toggleDark"
            @logout="onLogout"
          />
        </div>
      </header>

      <main class="mx-auto flex w-full max-w-5xl flex-1 flex-col px-4">
        <div
          v-if="showConnectionError"
          class="flex flex-1 flex-col items-center justify-center gap-4 py-12 text-center"
        >
          <UIcon name="i-heroicons-signal-slash" class="size-10 text-amber-500" />
          <p class="max-w-sm text-sm text-slate-600 dark:text-slate-300">
            {{ $t("sync.connectionError") }}
          </p>
          <UButton
            icon="i-heroicons-arrow-path"
            :loading="retrying || checking"
            :label="$t('sync.retry')"
            @click="retryConnection"
          />
        </div>
        <div
          v-else-if="showInitialLoading"
          class="flex flex-1 items-center justify-center gap-2 py-12 text-sm text-slate-500 dark:text-slate-400"
        >
          <UIcon name="i-heroicons-arrow-path" class="size-5 animate-spin" />
          <span>{{ $t("sync.loading") }}</span>
        </div>
        <NuxtPage v-else />
      </main>

      <footer class="mt-auto border-t border-slate-400 dark:border-slate-800">
        <div
          class="mx-auto w-full max-w-5xl px-4 py-2.5 text-center text-xs text-slate-500 select-none sm:py-4 sm:text-sm"
        >
          {{ $t("footer.copyright", { year }) }}
        </div>
      </footer>

      <PwaUpdateBanner />
    </div>
  </UApp>
</template>
