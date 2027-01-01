// Archives a list (owner only): moves it out of active lists, records archived_at,
// cuts any public share link, and bumps revision.
export default defineEventHandler(async (event) => {
  const user = await requireUser(event);
  const db = useDb(event);
  const id = getRouterParam(event, "id") as string;

  await requireListRole(event, id, user.id, ["owner"]);

  const body = await readBody<{ archivedAt?: unknown }>(event).catch(() => null);
  const archivedAt = isValidIsoDate(body?.archivedAt) ? body.archivedAt : new Date().toISOString();

  await db
    .prepare(
      "UPDATE lists SET archived = 1, archived_at = ?, public_token = NULL, revision = revision + 1 WHERE id = ?",
    )
    .bind(archivedAt, id)
    .run();

  const row = await db
    .prepare("SELECT revision FROM lists WHERE id = ?")
    .bind(id)
    .first<{ revision: number }>();
  return { ok: true, archivedAt, revision: row?.revision };
});
