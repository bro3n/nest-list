// Disables public read-only sharing for a list (owner only), immediately
// invalidating the public URL.
export default defineEventHandler(async (event) => {
  const user = await requireUser(event);
  const db = useDb(event);
  const listId = getRouterParam(event, "id") as string;
  await requireListRole(event, listId, user.id, ["owner"]);

  await db.prepare("UPDATE lists SET public_token = NULL WHERE id = ?").bind(listId).run();

  return { publicToken: null };
});
