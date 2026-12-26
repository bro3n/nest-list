// Unauthenticated read-only view of a list shared via an opaque public token.
// Exposes only list content (title, tags, items, updatedAt) — never owner or member data.
const TOKEN_RE = /^[A-Za-z0-9_-]{16,64}$/;

export default defineEventHandler(async (event) => {
  const token = getRouterParam(event, "token") ?? "";
  if (!TOKEN_RE.test(token)) {
    throw createError({ statusCode: 404, statusMessage: "not_found" });
  }

  const db = useDb(event);
  const meta = await db
    .prepare("SELECT id, title, tags, updated_at FROM lists WHERE public_token = ?")
    .bind(token)
    .first<{
      id: string;
      title: string;
      tags: string;
      updated_at: string;
    }>();

  if (!meta) {
    throw createError({ statusCode: 404, statusMessage: "not_found" });
  }

  const { results: items } = await db
    .prepare("SELECT id, text, checked FROM list_items WHERE list_id = ? ORDER BY position")
    .bind(meta.id)
    .all<{ id: string; text: string; checked: number }>();

  return {
    title: meta.title,
    tags: JSON.parse(meta.tags) as string[],
    items: items.map((i) => ({ id: i.id, text: i.text, checked: !!i.checked })),
    updatedAt: meta.updated_at,
  };
});
