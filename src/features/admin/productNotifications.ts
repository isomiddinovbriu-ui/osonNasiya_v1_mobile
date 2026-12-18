import { apiRequest, type EmployeeMode } from "./api";

export type ProductNotification = {
  id: string;
  type: "product.created";
  productId: string;
  universalId: string;
  productName: string;
  productTitle: string;
  actorId: string;
  actorName: string | null;
  actorRole: "product_creator" | "org_admin";
  createdAt: string;
  is_read: boolean;
  readAt: string | null;
  recipientRole: EmployeeMode | "org_admin";
};

export type ProductNotificationsResponse = {
  notifications: ProductNotification[];
  total: number;
  unreadCount: number;
  page: number;
  limit: number;
};

export function getProductNotifications(token: string, filters: { page?: number; limit?: number; is_read?: boolean } = {}) {
  const params = new URLSearchParams({ page: String(filters.page ?? 1), limit: String(filters.limit ?? 20) });
  if (filters.is_read !== undefined) params.set("is_read", String(filters.is_read));
  return apiRequest<ProductNotificationsResponse>(`/notifications/products?${params}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
}

export function markProductNotificationRead(token: string, notificationId: string) {
  return apiRequest<{ notification: ProductNotification }>(`/notifications/products/${encodeURIComponent(notificationId)}/read`, {
    method: "PATCH",
    headers: { Authorization: `Bearer ${token}` },
  });
}

export function markAllProductNotificationsRead(token: string) {
  return apiRequest<{ markedCount: number }>("/notifications/products/read-all", {
    method: "PATCH",
    headers: { Authorization: `Bearer ${token}` },
  });
}

export async function openProductNotification(token: string, notification: ProductNotification) {
  if (!notification.is_read) await markProductNotificationRead(token, notification.id);
  return notification.productId;
}
