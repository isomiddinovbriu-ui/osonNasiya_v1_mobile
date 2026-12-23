import { apiRequest } from "./api";
import type { ProductDetails } from "./productDetails";

export type ProductStatisticsFilters = {
  period: "today" | "date" | "range";
  date: string;
  from: string;
  to: string;
  categoryId: string;
  productId: string;
  page: number;
};

export type ProductStatistics = {
  products: ProductDetails[];
  meta: { total: number; todayTotal: number; page: number; limit: number; date: string | null; from: string | null; to: string | null };
};

export function productStatisticsPath(filters: ProductStatisticsFilters) {
  const query = new URLSearchParams({ page: String(filters.page), limit: "20" });
  if (filters.period === "date") query.set("date", filters.date);
  if (filters.period === "range") {
    query.set("from", filters.from);
    query.set("to", filters.to);
  }
  if (filters.categoryId) query.set("categoryId", filters.categoryId);
  if (filters.productId) query.set("productId", filters.productId);
  return `/products/my-statistics?${query}`;
}

export function getProductStatistics(token: string, filters: ProductStatisticsFilters) {
  return apiRequest<ProductStatistics>(productStatisticsPath(filters), {
    headers: { Authorization: `Bearer ${token}` },
  });
}
