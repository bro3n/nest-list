import { getHttpStatus } from "~/composables/useAuth";
import type { ListRole } from "~/composables/useLists";

export interface ShareMember {
  userId: string;
  email: string;
  role: Exclude<ListRole, "owner">;
}
export interface ShareInvitation {
  id: string;
  email: string;
  role: Exclude<ListRole, "owner">;
}

// Thin wrappers over the sharing endpoints (no shared reactive state — the share
// dialog owns its local copy).
export const useSharing = () => {
  const getShares = (listId: string) =>
    $fetch<{
      members: ShareMember[];
      invitations: ShareInvitation[];
      publicToken: string | null;
    }>(`/api/lists/${listId}/shares`);

  // `locale` is passed so the invitation email is sent in the inviter's app language.
  const invite = (
    listId: string,
    email: string,
    role: Exclude<ListRole, "owner">,
    locale: string,
  ) => $fetch(`/api/lists/${listId}/shares`, { method: "POST", body: { email, role, locale } });

  const setRole = (listId: string, userId: string, role: Exclude<ListRole, "owner">) =>
    $fetch(`/api/lists/${listId}/shares/${userId}`, { method: "PATCH", body: { role } });

  const removeMember = (listId: string, userId: string) =>
    $fetch(`/api/lists/${listId}/shares/${userId}`, { method: "DELETE" });

  const revokeInvite = (listId: string, invitationId: string) =>
    $fetch(`/api/lists/${listId}/invitations/${invitationId}`, { method: "DELETE" });

  const leave = async (listId: string, myUserId: string) => {
    try {
      await removeMember(listId, myUserId);
    } catch (e) {
      // Already removed by owner or list deleted — access is gone either way.
      if (getHttpStatus(e) !== 404) throw e;
    }
    useLists().dismissList(listId);
  };

  const transfer = (listId: string, userId: string) =>
    $fetch(`/api/lists/${listId}/transfer`, { method: "POST", body: { userId } });

  const enablePublic = (listId: string) =>
    $fetch<{ publicToken: string }>(`/api/lists/${listId}/public`, { method: "PUT" });

  const disablePublic = (listId: string) =>
    $fetch<{ publicToken: null }>(`/api/lists/${listId}/public`, { method: "DELETE" });

  return {
    getShares,
    invite,
    setRole,
    removeMember,
    revokeInvite,
    leave,
    transfer,
    enablePublic,
    disablePublic,
  };
};
