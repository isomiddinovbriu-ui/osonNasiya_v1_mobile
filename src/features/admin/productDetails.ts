import { API_URL, apiRequest } from "./api";

export type ProductDetails = {
  id: string;
  universalId: string;
  categoryId: string;
  name: string;
  title: string;
  originalPrice: number | null;
  minSellingPrice: number | null;
  warrantyPeriod: string | null;
  createdAt: string | null;
  updatedAt: string | null;
  images: { id: string; url: string }[];
};

export function getProductDetails(token: string, productId: string) {
  return apiRequest<{ product: ProductDetails }>(`/products/${encodeURIComponent(productId)}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
}

export function productImageSource(url: string, token: string, version: string | null) {
  const uri = new URL(url, `${API_URL}/`);
  if (version) uri.searchParams.set("v", version);
  return {
    uri: uri.toString(),
    ...(API_URL && uri.origin === new URL(API_URL).origin ? { headers: { Authorization: `Bearer ${token}` } } : {}),
  };
}

export function formatProductWarranty(value: string | null) {
  if (!value) return "Kiritilmagan";
  const [years, months = 0] = value.split(".").map(Number);
  return [years ? `${years} yil` : "", months ? `${months} oy` : ""].filter(Boolean).join(" ") || "Kiritilmagan";
}
