interface MoveBody {
  targetListId?: unknown;
  itemIds?: unknown;
}

// Atomically moves selected items from one list to the end of another,
// preserving each item's text and checked state. Requires editor/owner access
// on both lists and bumps revision + updated_at on both so all members sync.
export default defineEventHandler(async (event) => {
  const user = await requireUser(event);
  const db = useDb(event);
  const sourceId = getRouterParam(event, "id") as string;
  const body = await readBody<MoveBody>(event);

  const targetListId = typeof body?.targetListId === "string" ? body.targetListId : "";
  const itemIds = [
    ...new Set(
      (Array.isArray(body?.itemIds) ? body.itemIds : []).filter(
        (id): id is string => typeof id === "string" && id.length > 0 && id.length <= LIMITS.itemId,
      ),
    ),
  ];

  if (!targetListId || targetListId === sourceId || !itemIds.length) {
    throw createError({ statusCode: 400, statusMessage: "invalid_input" });
  }

  await requireListRole(event, sourceId, user.id, ["owner", "editor"]);
  await requireListRole(event, targetListId, user.id, ["owner", "editor"]);

  const targetState = await db
    .prepare("SELECT archived FROM lists WHERE id = ?")
    .bind(targetListId)
    .first<{ archived: number }>();
  if (targetState?.archived) {
    throw createError({ statusCode: 409, statusMessage: "list_archived" });
  }

  const { results: sourceRows } = await db
    .prepare("SELECT id, text, checked FROM list_items WHERE list_id = ? ORDER BY position")
    .bind(sourceId)
    .all<{ id: string; text: string; checked: number }>();

  const idSet = new Set(itemIds);
  const moving = sourceRows.filter((row) => idSet.has(row.id));
  if (!moving.length) {
    return { ok: true, movedItems: [] as { id: string; text: string; checked: boolean }[] };
  }

  const targetMeta = await db
    .prepare(
      "SELECT COUNT(*) AS count, COALESCE(MAX(position), -1) AS max_pos " +
        "FROM list_items WHERE list_id = ?",
    )
    .bind(targetListId)
    .first<{ count: number; max_pos: number }>();
  const targetCount = targetMeta?.count ?? 0;
  const maxPos = targetMeta?.max_pos ?? -1;

  if (targetCount + moving.length > LIMITS.items) {
    throw createError({ statusCode: 400, statusMessage: "too_many_items" });
  }

  const movedItems = moving.map((row) => ({
    id: crypto.randomUUID(),
    text: row.text,
    checked: !!row.checked,
  }));
  const updatedAt = new Date().toISOString();

  await db.batch([
    ...moving.map((row) =>
      db.prepare("DELETE FROM list_items WHERE list_id = ? AND id = ?").bind(sourceId, row.id),
    ),
    ...movedItems.map((it, idx) =>
      db
        .prepare(
          "INSERT INTO list_items (id, list_id, text, checked, position) VALUES (?, ?, ?, ?, ?)",
        )
        .bind(it.id, targetListId, it.text, it.checked ? 1 : 0, maxPos + 1 + idx),
    ),
    db
      .prepare("UPDATE lists SET updated_at = ?, revision = revision + 1 WHERE id IN (?, ?)")
      .bind(updatedAt, sourceId, targetListId),
  ]);

  const { results: revs } = await db
    .prepare("SELECT id, revision FROM lists WHERE id IN (?, ?)")
    .bind(sourceId, targetListId)
    .all<{ id: string; revision: number }>();
  const revById = new Map(revs.map((r) => [r.id, r.revision]));

  return {
    ok: true,
    updatedAt,
    movedSourceIds: moving.map((row) => row.id),
    movedItems,
    sourceRevision: revById.get(sourceId),
    targetRevision: revById.get(targetListId),
  };
});
