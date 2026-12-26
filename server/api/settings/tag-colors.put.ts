// Upserts the user's tag-color store {seed, colors}.
export default defineEventHandler(async (event) => {
  const user = await requireUser(event);
  const db = useDb(event);
  const body = await readBody<{ seed?: unknown; colors?: unknown }>(event);

  const seed = typeof body?.seed === "number" && Number.isFinite(body.seed) ? body.seed : 0;
  const colors: Record<string, number> = {};
  if (body?.colors && typeof body.colors === "object" && !Array.isArray(body.colors)) {
    const entries = Object.entries(body.colors as Record<string, unknown>);
    if (entries.length > LIMITS.tagColors) {
      throw createError({ statusCode: 400, statusMessage: "too_many_tag_colors" });
    }
    for (const [tag, hue] of entries) {
      if (
        tag.length > 0 &&
        tag.length <= LIMITS.tagLen &&
        typeof hue === "number" &&
        Number.isFinite(hue) &&
        hue >= 0 &&
        hue <= 360
      ) {
        colors[tag] = hue;
      }
    }
  }

  const json = JSON.stringify({ seed, colors });

  await db
    .prepare(
      "INSERT INTO user_settings (user_id, tag_colors) VALUES (?, ?) " +
        "ON CONFLICT(user_id) DO UPDATE SET tag_colors = excluded.tag_colors",
    )
    .bind(user.id, json)
    .run();

  return { ok: true };
});
