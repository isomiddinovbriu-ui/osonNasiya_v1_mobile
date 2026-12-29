export type CustomerPayment = {
  id: string;
  paymentId: string;
  dailyPlanId?: string | null;
  assignmentId?: string | null;
  assignmentContextId?: string | null;
  assignmentWarning?: "closed_by_admin" | "closed_by_day_end" | null;
  assignmentClosure?: { closedAt: string | null; closedBy: string | null } | null;
  allocations?: { month: string; amount: number }[];
  allocationMode?: "manual" | "selected_month" | "legacy" | null;
  overflowDirection?: "forward" | "backward" | null;
  type: "initial" | "installment";
  amount: number;
  remainingBalanceAfter: number | null;
  method: PaymentMethod;
  receivedBy: string;
  receivedByName?: string | null;
  receivedByRole?: string | null;
  updatedBy?: string | null;
  updatedByRole?: string | null;
  updatedAt?: string | null;
  isLate?: boolean;
  daysLate?: number;
  paidAfterContractEnd?: boolean;
  contractEndDate?: string | null;
  timingAtReceipt?: { isLate: boolean; daysLate: number; paidAfterContractEnd: boolean; contractEndDate: string | null } | null;
  paidAt: string;
  forMonth: string | null;
  cardLast4: string | null;
  provider: string | null;
  providerName: string | null;
  status: "active" | "voided";
  voidedAt: string | null;
  voidedBy: string | null;
  voidedByName?: string | null;
  voidReason: string | null;
};

export type PaymentMethod = "cash" | "transfer" | "card" | "payment_app";

export type Customer = {
  mijoz_id: number;
  name: string;
  phoneNumber: string;
  addPhoneNumber: string | null;
  address: string | null;
  assignedTo: string | null;
  productName: string;
  groupId: string | null;
  productId: string | null;
  regionId: string;
  lat: number | null;
  long: number | null;
  totalPrice: number;
  downPayment: number;
  termMonths: number;
  paymentDay?: number;
  firstPaymentDate?: string | null;
  contractEndDate?: string | null;
  dueAmount?: number;
  isOverdue?: boolean;
  daysOverdue?: number;
  isContractOverdue?: boolean;
  totalPaid: number;
  remainingBalance: number;
  description?: string;
  payments: CustomerPayment[];
  createdBy: string;
  createdByName?: string | null;
  createdByRole: "super_admin" | "org_admin" | "employee" | "product_creator" | "sotuvchi" | "yiguvchi";
  createdAt: string;
};

export type CustomerListResponse = {
  customers: Customer[];
  total: number;
  page: number;
  limit: number;
};

export function formatMoney(value: number) {
  return `${String(value).replace(/\B(?=(\d{3})+(?!\d))/g, " ")} so'm`;
}

const monthNames = [
  "yanvar", "fevral", "mart", "aprel", "may", "iyun",
  "iyul", "avgust", "sentabr", "oktabr", "noyabr", "dekabr",
];

export function formatDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;

  // Use Uzbekistan's fixed UTC+5 time, regardless of the device time zone.
  const tashkent = new Date(date.getTime() + 5 * 60 * 60 * 1000);
  const time = `${String(tashkent.getUTCHours()).padStart(2, "0")}:${String(tashkent.getUTCMinutes()).padStart(2, "0")}`;
  return `${tashkent.getUTCDate()}-${monthNames[tashkent.getUTCMonth()]}, ${tashkent.getUTCFullYear()} yil, ${time}`;
}

export function validPaymentMonth(value: string) {
  return /^(?!0000)\d{4}-(?:0[1-9]|1[0-2])$/.test(value);
}

export function formatPaymentMonthLabel(value: string) {
  if (!validPaymentMonth(value)) return value;
  const month = monthNames[Number(value.slice(5, 7)) - 1];
  return `${month[0].toUpperCase()}${month.slice(1)} ${value.slice(0, 4)}`;
}

export function formatContractDate(value: string | null | undefined) {
  if (!value) return "—";
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  const month = match ? monthNames[Number(match[2]) - 1] : undefined;
  return match && month ? `${Number(match[3])} ${month} ${match[1]} yil` : value;
}
