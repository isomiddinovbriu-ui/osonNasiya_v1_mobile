import { ApiError } from "./api";
export type AssignmentChoice = {
  id: string;
  title: string;
  date: string;
  regionId: string;
};
export type Assignment = AssignmentChoice & {
  note: string;
  revision: number;
  createdAt: string;
  closedAt: string | null;
  status: "scheduled" | "closed_by_admin" | "closed_by_day_end";
  totalAmount: number;
  paymentCount: number;
  participants: {
    employeeId: string;
    status: string;
    assignedAt: string;
    startedAt: string | null;
    finishedAt: string | null;
    amount: number;
    paymentCount: number;
  }[];
};
export const assignmentLabels: Record<string, string> = {
  scheduled: "Belgilangan",
  closed_by_admin: "Boshliq yopgan",
  closed_by_day_end: "Kun tugagan",
  assigned: "Biriktirilgan",
  started: "Boshlagan",
  finished: "Yakunlagan",
  not_started: "Boshlamagan",
  started_not_finished: "Yakunlamagan",
  "assignment.assigned": "Reja biriktirildi",
  "assignment.updated": "Reja o'zgartirildi",
  "assignment.started": "Ish boshlandi",
  "assignment.finished": "Ish yakunlandi",
  "assignment.closed_by_admin": "Boshliq rejani yopdi",
  "assignment.day_ended": "Kun tugadi",
  "assignment.closed_payment_received": "Yopilgan rejadan to'lov olindi",
};
export function assignmentChoices(error: unknown): AssignmentChoice[] | null {
  if (
    !(error instanceof ApiError) ||
    error.data?.code !== "ASSIGNMENT_SELECTION_REQUIRED" ||
    !Array.isArray(error.data.assignments)
  )
    return null;
  return error.data.assignments.filter(
    (item): item is AssignmentChoice =>
      !!item &&
      typeof item.id === "string" &&
      typeof item.title === "string" &&
      typeof item.date === "string",
  );
}
