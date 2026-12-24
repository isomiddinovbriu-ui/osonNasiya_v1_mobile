import { apiRequest } from "./api";
import { isObjectId, validPlanDate } from "./dailyPlans";
export type ReceivedPayment = {
  paymentId: string;
  mijoz_id: number;
  customerName: string;
  amount: number;
  method: string;
  type: "initial" | "installment";
  paidAt: string;
  receivedByName: string | null;
  receivedByRole: string | null;
  assignmentWarning?: string | null;
};
export type PaymentNotification = {
  id: string;
  paymentId: string;
  mijoz_id: number;
  customerName: string;
  regionId: string;
  regionName: string;
  date: string;
  amount: number;
  method: string;
  paymentType: "initial" | "installment";
  actorName: string | null;
  actorRole: string;
  createdAt: string;
  is_read: boolean;
  assignmentWarning?: string | null;
};
export function getPaymentNotifications(
  token: string,
  options: {
    page?: number;
    regionId?: string;
    date?: string;
    is_read?: boolean;
    limit?: number;
  } = {},
) {
  const query = new URLSearchParams({
    page: String(options.page ?? 1),
    limit: String(options.limit ?? 20),
  });
  if (options.regionId) query.set("regionId", options.regionId);
  if (options.date) query.set("date", options.date);
  if (options.is_read !== undefined)
    query.set("is_read", String(options.is_read));
  return apiRequest<{
    notifications: PaymentNotification[];
    total: number;
    unreadCount: number;
  }>(`/notifications/payments?${query}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
}
export function getRegionPayments(
  token: string,
  regionId: string,
  date: string,
  page = 1,
) {
  if (!isObjectId(regionId) || !validPlanDate(date))
    throw new Error("Hudud yoki sana noto'g'ri.");
  return apiRequest<{
    payments: ReceivedPayment[];
    total: number;
    totalAmount: number;
    regionName: string;
    date: string;
  }>(
    `/notifications/payments/${encodeURIComponent(regionId)}/payments?date=${encodeURIComponent(date)}&page=${page}&limit=20`,
    { headers: { Authorization: `Bearer ${token}` } },
  );
}
export function markPaymentNotificationRead(token: string, id?: string) {
  return apiRequest(
    `/notifications/payments/${id ? `${encodeURIComponent(id)}/read` : "read-all"}`,
    { method: "PATCH", headers: { Authorization: `Bearer ${token}` } },
  );
}
