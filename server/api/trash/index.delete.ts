// Clears all trash entries for one list, scoped to the authenticated user.
export default defineEventHandler(async (event) => {
  const user = await requireUser(event);
  const db = useDb(event);
  const { listId } = getQuery(event);
  if (typeof listId !== "string" || !listId) {
    throw createError({ statusCode: 400, statusMessage: "invalid_input" });
  }

  await db
    .prepare("DELETE FROM deleted_items WHERE user_id = ? AND list_id = ?")
    .bind(user.id, listId)
    .run();

  return { ok: true };
});
