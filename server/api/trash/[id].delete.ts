// Removes one trash entry (used on restore or dismiss). Allowed for owners and
// editors of the list so shared trash stays in sync across members.
export default defineEventHandler(async (event) => {
  const user = await requireUser(event);
  const db = useDb(event);
  const id = getRouterParam(event, "id") as string;

  const row = await db
    .prepare("SELECT list_id FROM deleted_items WHERE id = ?")
    .bind(id)
    .first<{ list_id: string }>();
  if (!row) return { ok: true };

  await requireListRole(event, row.list_id, user.id, ["owner", "editor"]);

  await db
    .prepare("DELETE FROM deleted_items WHERE id = ? AND list_id = ?")
    .bind(id, row.list_id)
    .run();

  return { ok: true };
});
