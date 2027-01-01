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
  const rawEntries = Array.isArray(body?.entries) ? body.entries : [];
  if (rawEntries.length > LIMITS.trashBatch) {
    throw createError({ statusCode: 400, statusMessage: "too_many_entries" });
  }
  const entries = rawEntries.filter(
    (e) =>
      isValidUuid(e?.id) &&
      isValidUuid(e?.listId) &&
      typeof e.text === "string" &&
      e.text.length <= LIMITS.itemText &&
      isValidIsoDate(e.deletedAt),
  );
  if (!entries.length) return { ok: true };

  const listIds = [...new Set(entries.map((e) => e.listId))];
  for (const listId of listIds) {
    await requireListRole(event, listId, user.id, ["owner", "editor"]);
    const state = await db
      .prepare("SELECT archived FROM lists WHERE id = ?")
      .bind(listId)
      .first<{ archived: number }>();
    if (state?.archived) {
      throw createError({ statusCode: 409, statusMessage: "list_archived" });
    }
  }

  await db.batch(
    entries.map((e) =>
      db
        .prepare(
          "INSERT OR IGNORE INTO deleted_items (id, user_id, list_id, list_title, text, checked, deleted_at) " +
            "VALUES (?, ?, ?, ?, ?, ?, ?)",
        )
        .bind(
          e.id,
          user.id,
          e.listId,
          typeof e.listTitle === "string" ? e.listTitle.slice(0, LIMITS.title) : "",
          e.text,
          e.checked ? 1 : 0,
          e.deletedAt,
        ),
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
