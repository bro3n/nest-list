interface Entry {
  id: string;
  text: string;
  checked: boolean;
  listId: string;
  listTitle: string;
  deletedAt: string;
}

const MAX_PER_LIST = 100;

// Records deleted items (ids/timestamps provided by the client), then prunes
// each affected list back to its most-recent MAX_PER_LIST entries (shared across
// all members of the list).
export default defineEventHandler(async (event) => {
  const user = await requireUser(event);
  const db = useDb(event);
  const body = await readBody<{ entries?: Entry[] }>(event);
  const entries = (Array.isArray(body?.entries) ? body.entries : []).filter(
    (e) =>
      typeof e?.id === "string" &&
      e.id &&
      typeof e.listId === "string" &&
      e.listId &&
      typeof e.text === "string" &&
      typeof e.deletedAt === "string",
  );
  if (!entries.length) return { ok: true };

  const listIds = [...new Set(entries.map((e) => e.listId))];
  for (const listId of listIds) {
    await requireListRole(event, listId, user.id, ["owner", "editor"]);
  }

  await db.batch(
    entries.map((e) =>
      db
        .prepare(
          "INSERT INTO deleted_items (id, user_id, list_id, list_title, text, checked, deleted_at) " +
            "VALUES (?, ?, ?, ?, ?, ?, ?)",
        )
        .bind(e.id, user.id, e.listId, e.listTitle ?? "", e.text, e.checked ? 1 : 0, e.deletedAt),
    ),
  );

  for (const listId of listIds) {
    await db
      .prepare(
        "DELETE FROM deleted_items WHERE list_id = ? AND id NOT IN " +
          "(SELECT id FROM deleted_items WHERE list_id = ? " +
          "ORDER BY deleted_at DESC LIMIT ?)",
      )
      .bind(listId, listId, MAX_PER_LIST)
      .run();
  }

  return { ok: true };
});
