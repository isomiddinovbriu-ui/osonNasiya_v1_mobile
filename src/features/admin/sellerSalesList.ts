import { apiRequest } from "./api";

export type SellerSalesListFilters = {
  period: "all" | "date" | "range";
  search: string;
  date: string;
  from: string;
  to: string;
  page: number;
};

export type SellerSalesList = {
  sales: {
    customerId: string;
    mijoz_id: number;
    customerName: string;
    productName: string | null;
    groupId: string | null;
    totalPrice: number;
    downPayment: number;
    saleDate: string;
  }[];
  meta: { total: number; page: number; limit: number };
};

export function sellerSalesListPath(filters: SellerSalesListFilters) {
  const query = new URLSearchParams({ page: String(filters.page), limit: "20" });
  if (filters.search.trim()) query.set("search", filters.search.trim());
  if (filters.period === "date") query.set("date", filters.date);
  if (filters.period === "range") {
    query.set("from", filters.from);
    query.set("to", filters.to);
  }
  return `/reports/my-sales/list?${query}`;
}

export function getSellerSalesList(token: string, filters: SellerSalesListFilters) {
  return apiRequest<SellerSalesList>(sellerSalesListPath(filters), { headers: { Authorization: `Bearer ${token}` } });
}
