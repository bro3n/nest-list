export interface AuthUser {
  id: string;
  email: string;
}

export const REQUEST_TIMEOUT_MS = 15000;

export const getHttpStatus = (e: unknown): number | undefined =>
  (e as { statusCode?: number; response?: { status?: number } })?.statusCode ??
  (e as { response?: { status?: number } })?.response?.status;

export const isTimeoutError = (e: unknown): boolean => {
  const err = e as { name?: string; cause?: { name?: string } } | undefined;
  return (
    err?.name === "TimeoutError" ||
    err?.name === "AbortError" ||
    err?.cause?.name === "TimeoutError" ||
    err?.cause?.name === "AbortError"
  );
};

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// Auth state mirrors the server session cookie. `ready` flips to true once the
// initial /api/auth/me hydration has run (see plugins/auth.client.ts).
// `authError` is true when /api/auth/me failed for a transient reason (network,
// timeout, 5xx) rather than a 401/403, so the app never logs the user out on
// a flaky mobile connection.
export const useAuth = () => {
  const user = useState<AuthUser | null>("auth:user", () => null);
  const ready = useState<boolean>("auth:ready", () => false);
  const authError = useState<boolean>("auth:error", () => false);
  const checking = useState<boolean>("auth:checking", () => false);

  const fetchMe = async (retries = 1): Promise<void> => {
    if (checking.value) return;
    checking.value = true;
    try {
      for (let attempt = 0; ; attempt++) {
        try {
          const { user: me } = await $fetch<{ user: AuthUser }>("/api/auth/me", {
            timeout: REQUEST_TIMEOUT_MS,
          });
          user.value = me;
          authError.value = false;
          return;
        } catch (e) {
          const status = getHttpStatus(e);
          if (status === 401 || status === 403) {
            user.value = null;
            authError.value = false;
            return;
          }
          // Retry only quick failures (micro-drops / 5xx), not full timeouts.
          if (!isTimeoutError(e) && attempt < retries) {
            await sleep(800 * 2 ** attempt);
            continue;
          }
          // Transient error (offline, timeout, 5xx): don't pretend the user is logged out.
          user.value = null;
          authError.value = true;
          console.error("[auth] session check failed (transient)", e);
          return;
        }
      }
    } finally {
      checking.value = false;
      ready.value = true;
    }
  };

  // `locale` is passed so the sign-in email is sent in the user's app language.
  const requestCode = (email: string, locale: string) =>
    $fetch("/api/auth/request-code", { method: "POST", body: { email, locale } });

  const verify = async (email: string, code: string): Promise<void> => {
    const { user: me } = await $fetch<{ user: AuthUser }>("/api/auth/verify", {
      method: "POST",
      body: { email, code },
    });
    user.value = me;
    authError.value = false;
  };

  const logout = async (): Promise<void> => {
    await $fetch("/api/auth/logout", { method: "POST" });
    user.value = null;
    authError.value = false;
  };

  const deleteAccount = async (): Promise<void> => {
    await $fetch("/api/account", { method: "DELETE" });
    user.value = null;
    authError.value = false;
  };

  return {
    user,
    ready,
    authError,
    checking,
    isAuthenticated: computed(() => !!user.value),
    fetchMe,
    requestCode,
    verify,
    logout,
    deleteAccount,
  };
};
