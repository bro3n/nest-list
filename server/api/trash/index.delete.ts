// Clears all trash entries for one list. Allowed for owners and editors so
// shared trash stays in sync across members.
export default defineEventHandler(async (event) => {
  const user = await requireUser(event);
  const db = useDb(event);
  const { listId } = getQuery(event);
  if (typeof listId !== "string" || !listId) {
    throw createError({ statusCode: 400, statusMessage: "invalid_input" });
  }

  await requireListRole(event, listId, user.id, ["owner", "editor"]);
  const state = await db
    .prepare("SELECT archived FROM lists WHERE id = ?")
    .bind(listId)
    .first<{ archived: number }>();
  if (state?.archived) {
    throw createError({ statusCode: 409, statusMessage: "list_archived" });
  }

  await db.prepare("DELETE FROM deleted_items WHERE list_id = ?").bind(listId).run();

  return { ok: true };
});
