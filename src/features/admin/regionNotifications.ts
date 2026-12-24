import { apiRequest, type EmployeeMode, type UserRole } from "./api";

export type RegionNotification = {
  id: string;
  type: "region.created" | "region.updated" | "region.deleted";
  regionId: string;
  regionName: string;
  previousRegionName: string | null;
  auditId: string;
  actorId: string;
  actorName: string | null;
  actorRole: UserRole;
  recipientRole: EmployeeMode | "org_admin";
  createdAt: string;
  is_read: boolean;
  readAt: string | null;
};
export type RegionNotificationsResponse = {
  notifications: RegionNotification[];
  total: number;
  unreadCount: number;
  page: number;
  limit: number;
};

export function getRegionNotifications(
  token: string,
  filters: { page?: number; limit?: number; is_read?: boolean } = {},
) {
  const params = new URLSearchParams({
    page: String(filters.page ?? 1),
    limit: String(filters.limit ?? 20),
  });
  if (filters.is_read !== undefined)
    params.set("is_read", String(filters.is_read));
  return apiRequest<RegionNotificationsResponse>(
    `/notifications/regions?${params}`,
    { headers: { Authorization: `Bearer ${token}` } },
  );
}

export function markRegionNotificationRead(
  token: string,
  notificationId: string,
) {
  return apiRequest<{ notification: RegionNotification }>(
    `/notifications/regions/${encodeURIComponent(notificationId)}/read`,
    {
      method: "PATCH",
      headers: { Authorization: `Bearer ${token}` },
    },
  );
}

export function markAllRegionNotificationsRead(token: string) {
  return apiRequest<{ markedCount: number }>(
    "/notifications/regions/read-all",
    {
      method: "PATCH",
      headers: { Authorization: `Bearer ${token}` },
    },
  );
}

export function regionNotificationMessage(item: RegionNotification) {
  const actor = item.actorName?.trim() || "Foydalanuvchi";
  const verb =
    item.type === "region.created"
      ? "yaratdi"
      : item.type === "region.deleted"
        ? "o'chirdi"
        : "tahrirladi";
  return `${actor} ${item.regionName} hududini ${verb}.`;
}
