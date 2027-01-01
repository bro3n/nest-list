// Returns trashed items for lists the authenticated user can access, newest first.
// With `?listId=`, returns only that list's shared trash (after checking access).
export default defineEventHandler(async (event) => {
  const user = await requireUser(event);
  const db = useDb(event);
  const { listId } = getQuery(event);

  type Row = {
    id: string;
    list_id: string;
    list_title: string;
    text: string;
    checked: number;
    deleted_at: string;
    deleted_by_email: string;
  };

  let results: Row[];
  if (typeof listId === "string" && listId) {
    await requireListRole(event, listId, user.id, ["owner", "editor", "viewer"]);
    ({ results } = await db
      .prepare(
        "SELECT d.id, d.list_id, d.list_title, d.text, d.checked, d.deleted_at, " +
          "u.email AS deleted_by_email " +
          "FROM deleted_items d " +
          "JOIN users u ON u.id = d.user_id " +
          "WHERE d.list_id = ? ORDER BY d.deleted_at DESC",
      )
      .bind(listId)
      .all<Row>());
  } else {
    ({ results } = await db
      .prepare(
        "SELECT d.id, d.list_id, d.list_title, d.text, d.checked, d.deleted_at, " +
          "u.email AS deleted_by_email " +
          "FROM deleted_items d " +
          "JOIN users u ON u.id = d.user_id " +
          "WHERE d.list_id IN (" +
          "SELECT id FROM lists WHERE owner_id = ? " +
          "UNION SELECT m.list_id FROM list_members m JOIN lists l ON l.id = m.list_id " +
          "WHERE m.user_id = ? AND l.archived = 0" +
          ") ORDER BY d.deleted_at DESC",
      )
      .bind(user.id, user.id)
      .all<Row>());
  }

  return results.map((r) => ({
    id: r.id,
    listId: r.list_id,
    listTitle: r.list_title,
    text: r.text,
    checked: !!r.checked,
    deletedAt: r.deleted_at,
    deletedByEmail: r.deleted_by_email,
  }));
});
