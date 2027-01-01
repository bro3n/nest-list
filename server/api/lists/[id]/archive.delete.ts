// Restores an archived list back to active lists (owner only) and bumps revision.
export default defineEventHandler(async (event) => {
  const user = await requireUser(event);
  const db = useDb(event);
  const id = getRouterParam(event, "id") as string;

  await requireListRole(event, id, user.id, ["owner"]);

  await db
    .prepare(
      "UPDATE lists SET archived = 0, archived_at = NULL, revision = revision + 1 WHERE id = ?",
    )
    .bind(id)
    .run();

  const row = await db
    .prepare("SELECT revision FROM lists WHERE id = ?")
    .bind(id)
    .first<{ revision: number }>();
  return { ok: true, revision: row?.revision };
});
