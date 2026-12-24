import { apiRequest } from "./api";
import { tashkentToday } from "./dailyPlans";
import { parseMoney } from "./money";
export type ScheduleMonth = {
  month: string;
  dueDate: string;
  scheduledAmount: number;
  paidAmount: number;
  remainingAmount: number;
  status: "paid" | "partial" | "unpaid";
  isOverdue: boolean;
};
export type PaymentSchedule = {
  mijoz_id: number;
  timezone: string;
  asOfDate: string;
  excludedPaymentId: string | null;
  availableAmount: number;
  remainingBalance: number;
  months: ScheduleMonth[];
};
export type AllocationDirection = "forward" | "backward";
export type AllocationDraft = {
  mode: "manual" | "selected_month";
  month: string;
  direction: AllocationDirection | null;
  amounts: Record<string, string>;
};
export type MonthAllocation = { month: string; amount: number };
export type AllocationRequest =
  | {
      amount: number;
      forMonth: string;
      overflowDirection?: AllocationDirection;
    }
  | {
      amount: number;
      allocationMode: "manual";
      allocations: MonthAllocation[];
    };
export type PaymentPreview = {
  mijoz_id: number;
  paymentId: string | null;
  amount: number;
  allocationMode: "selected_month" | "manual";
  forMonth: string | null;
  overflowDirection: AllocationDirection | null;
  canSubmit: boolean;
  requiresDirection: boolean;
  allocations: MonthAllocation[];
  selectedMonthRemaining?: number;
  excessAmount?: number;
  availableDirections?: {
    direction: AllocationDirection;
    availableAmount: number;
    canAllocateWholePayment: boolean;
  }[];
};
export const emptyAllocation = (): AllocationDraft => ({
  mode: "selected_month",
  month: tashkentToday().slice(0, 7),
  direction: null,
  amounts: {},
});
export function getPaymentSchedule(
  token: string,
  id: number,
  paymentId?: string,
) {
  return apiRequest<PaymentSchedule>(
    `/customers/${id}/payment-schedule${paymentId ? `?paymentId=${encodeURIComponent(paymentId)}` : ""}`,
    { headers: { Authorization: `Bearer ${token}` } },
  );
}
export function buildAllocationRequest(
  draft: AllocationDraft,
  amount: number,
): AllocationRequest {
  if (!Number.isSafeInteger(amount) || amount <= 0)
    throw new Error("To'lov summasini kiriting.");
  const allocations: { month: string; amount: number }[] = [];
  if (draft.mode === "manual") {
    for (const [month, value] of Object.entries(draft.amounts)) {
      if (!value || value === "0") continue;
      const sum = parseMoney(value);
      if (sum === null || sum <= 0)
        throw new Error("Oylar uchun musbat butun summa kiriting.");
      allocations.push({ month, amount: sum });
    }
    if (
      !allocations.length ||
      allocations.length > 120 ||
      allocations.reduce((s, a) => s + a.amount, 0) !== amount
    )
      throw new Error(
        "Oylar bo'yicha summalar jami to'lov summasiga teng bo'lishi kerak.",
      );
    return { amount, allocationMode: "manual", allocations };
  }
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(draft.month))
    throw new Error("To'lov yoziladigan oyni tanlang.");
  return {
    amount,
    forMonth: draft.month,
    ...(draft.direction ? { overflowDirection: draft.direction } : {}),
  };
}

export function previewPayment(
  token: string,
  id: number,
  request: AllocationRequest,
  paymentId?: string,
) {
  return apiRequest<PaymentPreview>(`/customers/${id}/payments/preview`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify({ ...request, ...(paymentId ? { paymentId } : {}) }),
  });
}

export function requireApprovedAllocation(state: {
  preview: PaymentPreview | null;
  request: AllocationRequest | null;
  loading: boolean;
  error: string;
}): AllocationRequest {
  if (state.loading)
    throw new Error("To'lov taqsimoti tekshirilmoqda. Biroz kuting.");
  if (state.error) throw new Error(state.error);
  if (!state.preview || !state.request)
    throw new Error("To'lov taqsimotini qayta tekshiring.");
  if (state.preview.requiresDirection)
    throw new Error(
      "Ortiqcha pul uchun oldinga yoki orqaga yo'nalishni tanlang.",
    );
  if (!state.preview.canSubmit)
    throw new Error("Taqsimotni tekshiring yoki boshqa oy/yo'nalish tanlang.");
  return state.request;
}
