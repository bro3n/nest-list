// Prevent browsers and proxies from caching authenticated API responses.
export default defineEventHandler((event) => {
  if (getRequestURL(event).pathname.startsWith("/api/")) {
    setResponseHeader(event, "Cache-Control", "no-store");
  }
});
