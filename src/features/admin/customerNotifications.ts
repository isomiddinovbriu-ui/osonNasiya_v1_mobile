import { apiRequest, type EmployeeMode, type UserRole } from "./api";

export type CustomerNotification = {
  id: string;
  type: "customer.created" | "customer.updated" | "customer.terms_updated";
  customerId: string;
  mijoz_id: number;
  customerName: string | null;
  phoneNumber: string | null;
  productName: string | null;
  regionId: string | null;
  totalPrice: number | null;
  termMonths: number | null;
  changedFields: string[];
  auditId: string;
  actorId: string;
  actorName: string | null;
  actorRole: UserRole;
  recipientRole: EmployeeMode | "org_admin";
  createdAt: string;
  is_read: boolean;
  readAt: string | null;
};
export type CustomerNotificationsResponse = {
  notifications: CustomerNotification[];
  total: number;
  unreadCount: number;
  page: number;
  limit: number;
};

export function getCustomerNotifications(
  token: string,
  filters: { page?: number; limit?: number; is_read?: boolean } = {},
) {
  const params = new URLSearchParams({
    page: String(filters.page ?? 1),
    limit: String(filters.limit ?? 20),
  });
  if (filters.is_read !== undefined)
    params.set("is_read", String(filters.is_read));
  return apiRequest<CustomerNotificationsResponse>(
    `/notifications/customers?${params}`,
    { headers: { Authorization: `Bearer ${token}` } },
  );
}

export function markCustomerNotificationRead(
  token: string,
  notificationId: string,
) {
  return apiRequest<{ notification: CustomerNotification }>(
    `/notifications/customers/${encodeURIComponent(notificationId)}/read`,
    {
      method: "PATCH",
      headers: { Authorization: `Bearer ${token}` },
    },
  );
}

export function markAllCustomerNotificationsRead(token: string) {
  return apiRequest<{ markedCount: number }>(
    "/notifications/customers/read-all",
    {
      method: "PATCH",
      headers: { Authorization: `Bearer ${token}` },
    },
  );
}

export function canOpenCustomerNotification(role: UserRole) {
  return role === "org_admin" || role === "sotuvchi" || role === "yiguvchi";
}

export async function openCustomerNotification(
  token: string,
  item: CustomerNotification,
) {
  if (!Number.isSafeInteger(item.mijoz_id) || item.mijoz_id < 1)
    throw new Error("Mijoz raqami noto'g'ri.");
  if (!item.is_read) await markCustomerNotificationRead(token, item.id);
  return item.mijoz_id;
}

export function customerNotificationMessage(item: CustomerNotification) {
  const actor = item.actorName?.trim() || "Foydalanuvchi";
  const customer = item.customerName?.trim() || `Mijoz #${item.mijoz_id}`;
  if (item.type === "customer.created")
    return `${actor} ${customer} mijozini yaratdi.`;
  if (item.type === "customer.terms_updated")
    return `${actor} ${customer} mijozining narxi yoki muddatini o'zgartirdi.`;
  return `${actor} ${customer} mijozining ma'lumotlarini o'zgartirdi.`;
}

const fieldNames: Record<string, string> = {
  name: "Mijoz ismi",
  phoneNumber: "Telefon",
  addPhoneNumber: "Qo'shimcha telefon",
  address: "Manzil",
  regionId: "Hudud",
  assignedTo: "Mas'ul xodim",
  productId: "Mahsulot",
  productName: "Mahsulot nomi",
  description: "Izoh",
  lat: "Kenglik",
  long: "Uzunlik",
  totalPrice: "Umumiy narx",
  termMonths: "Nasiya muddati",
  downPayment: "Boshlang'ich to'lov",
  totalPaid: "Jami to'langan",
  remainingBalance: "Qolgan qarz",
  monthlyPayment: "Oylik to'lov",
  monthlyAmount: "Oylik to'lov",
  paymentMethod: "To'lov usuli",
};
const technicalFields = new Set([
  "id",
  "_id",
  "createdAt",
  "createdBy",
  "updatedAt",
  "updatedBy",
]);
export function customerChangedFieldLabels(fields: string[]) {
  return [
    ...new Set(
      fields
        .filter((field) => !technicalFields.has(field))
        .map(
          (field) =>
            fieldNames[field] ||
            field.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/_/g, " "),
        ),
    ),
  ];
}
