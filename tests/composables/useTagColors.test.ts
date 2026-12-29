import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setupNuxtMocks } from "../helpers/nuxtMocks";

describe("useTagColors", () => {
  let ctx: ReturnType<typeof setupNuxtMocks>;
  let useTagColors: typeof import("~/composables/useTagColors").useTagColors;

  beforeEach(async () => {
    vi.useFakeTimers();
    vi.resetModules();
    ctx = setupNuxtMocks();
    ({ useTagColors } = await import("~/composables/useTagColors"));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("assigns stable golden-angle hues, trims whitespace, and debounces saves", async () => {
    ctx.fetchMock.mockResolvedValue({ ok: true });
    const { ensureColor, hueForTag } = useTagColors();

    ensureColor("  courses  ");
    ensureColor("maison");
    ensureColor("courses"); // already assigned, must not overwrite
    ensureColor("   "); // empty, must be ignored

    expect(hueForTag("courses")).toBe(0);
    expect(hueForTag("maison")).toBe(Math.round(137.508));

    expect(ctx.fetchMock).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(400);

    expect(ctx.fetchMock).toHaveBeenCalledTimes(1);
    expect(ctx.fetchMock).toHaveBeenCalledWith("/api/settings/tag-colors", {
      method: "PUT",
      body: {
        seed: 0,
        colors: {
          courses: 0,
          maison: 138,
        },
      },
    });
  });

  it("returns a deterministic fallback hue in [0, 359] for unseen tags", () => {
    const { hueForTag } = useTagColors();
    const h1 = hueForTag("voyage");
    const h2 = hueForTag("voyage");
    expect(h1).toBe(h2);
    expect(h1).toBeGreaterThanOrEqual(0);
    expect(h1).toBeLessThan(360);
  });

  it("loads once until reset is called", async () => {
    ctx.fetchMock.mockResolvedValue({ seed: 40, colors: { home: 40 } });
    const { load, reset, hueForTag } = useTagColors();

    await load();
    await load();
    expect(ctx.fetchMock).toHaveBeenCalledTimes(1);
    expect(hueForTag("home")).toBe(40);

    reset();
    await load();
    expect(ctx.fetchMock).toHaveBeenCalledTimes(2);
  });
});
