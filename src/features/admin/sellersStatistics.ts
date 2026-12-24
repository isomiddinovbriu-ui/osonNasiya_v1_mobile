import { apiRequest } from "./api";

export type SellerPeriod = "selected" | "today" | "yesterday";
export type SellerMetric = "soldAmount" | "count" | "downPaymentAmount";
export type SellerTotals = { count: number; soldAmount: number; downPaymentAmount: number };
export type SellerStatisticsRow = {
  sellerId: string;
  sellerName: string | null;
  organizationId: string | null;
  organizationName?: string | null;
  mijoz_id?: number | null;
  customerId?: string | null;
  customerMijozId?: number | null;
  selected: SellerTotals;
  today: SellerTotals;
  yesterday: SellerTotals;
};
export type SellersStatistics = {
  timezone: string;
  date: string | null;
  from: string | null;
  to: string | null;
  sellerId: string | null;
  todayDate: string;
  yesterdayDate: string;
  sellers: SellerStatisticsRow[];
  meta: { sellerCount: number; selected: SellerTotals; today: SellerTotals; yesterday: SellerTotals };
};
export type SellersStatisticsFilters = {
  period: "today" | "date" | "range";
  date: string;
  from: string;
  to: string;
  sellerId: string;
};

export function sellersStatisticsPath(filters: SellersStatisticsFilters) {
  const query = new URLSearchParams();
  if (filters.period === "date") query.set("date", filters.date);
  if (filters.period === "range") {
    query.set("from", filters.from);
    query.set("to", filters.to);
  }
  if (filters.sellerId) query.set("sellerId", filters.sellerId);
  const search = query.toString();
  return `/reports/sellers/statistics${search ? `?${search}` : ""}`;
}

export function getSellersStatistics(token: string, filters: SellersStatisticsFilters) {
  return apiRequest<SellersStatistics>(sellersStatisticsPath(filters), { headers: { Authorization: `Bearer ${token}` } });
}

const colors = ["#817BC5", "#FFCB76", "#76B96A", "#D873A6", "#67B5D3", "#E58B68", "#A1ACBD"];
const sideColors = ["#625BA5", "#E8A12B", "#4C913F", "#B14C83", "#3B90B0", "#BE6441", "#7B889A"];

export function sellerPieSlices(sellers: SellerStatisticsRow[], period: SellerPeriod, metric: SellerMetric) {
  const rows = sellers.map(seller => ({ id: seller.sellerId, name: seller.sellerName || "Ismsiz sotuvchi", value: seller[period][metric] }))
    .filter(row => row.value > 0).sort((a, b) => b.value - a.value || a.id.localeCompare(b.id));
  const visible = rows.slice(0, 6);
  if (rows.length > 6) visible.push({ id: "others", name: "Boshqalar", value: rows.slice(6).reduce((sum, row) => sum + row.value, 0) });
  const total = visible.reduce((sum, row) => sum + row.value, 0);
  let angle = -Math.PI / 2;
  return visible.map((row, index) => {
    const share = row.value / total;
    const start = angle;
    angle += share * Math.PI * 2;
    return { ...row, share, start, end: angle, color: colors[index], sideColor: sideColors[index] };
  });
}

export function pieWedgePath(start: number, end: number) {
  const x = (angle: number) => 160 + 140 * Math.cos(angle);
  const y = (angle: number) => 108 + 88 * Math.sin(angle);
  if (end - start >= Math.PI * 2 - 1e-8) return "M 160 20 A 140 88 0 1 1 160 196 A 140 88 0 1 1 160 20 Z";
  return `M 160 108 L ${x(start)} ${y(start)} A 140 88 0 ${end - start > Math.PI ? 1 : 0} 1 ${x(end)} ${y(end)} Z`;
}
