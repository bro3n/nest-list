import { beforeEach, describe, expect, it, vi } from "vitest";
import { setupNuxtMocks } from "../helpers/nuxtMocks";
import { useSharing } from "~/composables/useSharing";

describe("useSharing.leave", () => {
  let ctx: ReturnType<typeof setupNuxtMocks>;
  let dismissList: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    ctx = setupNuxtMocks();
    dismissList = vi.fn();
    vi.stubGlobal("useLists", () => ({ dismissList }));
  });

  it("removes membership on the server and dismisses the list locally", async () => {
    ctx.fetchMock.mockResolvedValue({ ok: true });
    const { leave } = useSharing();

    await leave("list-42", "user-2");

    expect(ctx.fetchMock).toHaveBeenCalledWith("/api/lists/list-42/shares/user-2", {
      method: "DELETE",
    });
    expect(dismissList).toHaveBeenCalledWith("list-42");
  });

  it("still dismisses the list locally when the server returns 404 (access already lost)", async () => {
    ctx.fetchMock.mockRejectedValue({ statusCode: 404 });
    const { leave } = useSharing();

    await leave("list-42", "user-2");

    expect(dismissList).toHaveBeenCalledWith("list-42");
  });

  it("rethrows transient errors without dismissing the list", async () => {
    ctx.fetchMock.mockRejectedValue({ statusCode: 503 });
    const { leave } = useSharing();

    await expect(leave("list-42", "user-2")).rejects.toMatchObject({ statusCode: 503 });
    expect(dismissList).not.toHaveBeenCalled();
  });
});
