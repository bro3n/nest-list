// Enables unauthenticated read-only sharing for a list (owner only).
// Idempotent: returns the existing token if public sharing is already enabled.
export default defineEventHandler(async (event) => {
  const user = await requireUser(event);
  const db = useDb(event);
  const listId = getRouterParam(event, "id") as string;
  await requireListRole(event, listId, user.id, ["owner"]);

  const existing = await db
    .prepare("SELECT public_token, archived FROM lists WHERE id = ?")
    .bind(listId)
    .first<{ public_token: string | null; archived: number }>();

  if (existing?.archived) {
    throw createError({ statusCode: 409, statusMessage: "list_archived" });
  }

  if (existing?.public_token) {
    return { publicToken: existing.public_token };
  }

  const token = randomToken(18);
  await db.prepare("UPDATE lists SET public_token = ? WHERE id = ?").bind(token, listId).run();

  return { publicToken: token };
});
