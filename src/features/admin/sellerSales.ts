import { apiRequest } from "./api";
import { tashkentToday } from "./dailyPlans";

export type SellerSalesFilters = {
  period: "today" | "date" | "range";
  date: string;
  from: string;
  to: string;
  groupId: string;
  productId: string;
  page: number;
};

export type SellerSale = {
  customerId: string;
  mijoz_id: number;
  customerName: string;
  productName: string | null;
  productUniversalId: string | null;
  totalPrice: number;
  downPayment: number;
  createdAt: string;
};

export type SellerSalesReport = {
  sales: SellerSale[];
  meta: { total: number; soldAmount: number; downPaymentAmount: number; todayTotal: number; todaySoldAmount: number; todayDownPaymentAmount: number; page: number; limit: number };
};

export function sellerSalesPath(filters: SellerSalesFilters) {
  const query = new URLSearchParams({ page: String(filters.page), limit: "20" });
  if (filters.period !== "range") query.set("date", filters.period === "today" ? tashkentToday() : filters.date);
  else {
    query.set("from", filters.from);
    query.set("to", filters.to);
  }
  if (filters.groupId) query.set("groupId", filters.groupId);
  if (filters.productId) query.set("productId", filters.productId);
  return `/reports/my-sales?${query}`;
}

export function getSellerSales(token: string, filters: SellerSalesFilters) {
  return apiRequest<SellerSalesReport>(sellerSalesPath(filters), { headers: { Authorization: `Bearer ${token}` } });
}
