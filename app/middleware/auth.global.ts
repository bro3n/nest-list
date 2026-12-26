export default defineNuxtRouteMiddleware((to) => {
  const { isAuthenticated, authError } = useAuth();
  const isAuthPage = to.path === "/auth";
  const isPublicPage = to.path.startsWith("/p/");

  // On transient network/server errors (authError), stay on the current route
  // so app.vue shows a retry screen instead of forcing a login.
  if (!isAuthenticated.value && !authError.value && !isAuthPage && !isPublicPage) {
    return navigateTo({ path: "/auth", query: { redirect: to.fullPath } });
  }
  if (isAuthenticated.value && isAuthPage) {
    return navigateTo("/");
  }
});
