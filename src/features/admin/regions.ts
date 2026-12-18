import { apiRequest } from "./api";

export type ManagedRegion = {
  id: string;
  name: string;
  description?: string;
  createdBy: string;
  createdAt: string;
};

export function regionPayload(name: string, description: string) {
  const trimmedName = name.trim();
  if (!trimmedName || trimmedName.length > 100) throw new Error("Hudud nomini 1–100 belgi bilan kiriting.");
  if (description.length > 1000) throw new Error("Izoh 1000 belgidan oshmasin.");
  return { name: trimmedName, description: description.trim() };
}

export function getRegions(token: string, search = "") {
  const query = search.trim();
  return apiRequest<{ regions: ManagedRegion[] }>(query ? `/regions?search=${encodeURIComponent(query)}` : "/regions", {
    headers: { Authorization: `Bearer ${token}` },
  });
}

export function createRegion(token: string, name: string, description: string) {
  const payload = regionPayload(name, description);
  return apiRequest<{ region: ManagedRegion }>("/regions", {
    method: "POST", headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify(payload),
  });
}

export function updateRegion(token: string, id: string, name: string, description: string) {
  const payload = regionPayload(name, description);
  return apiRequest<{ region: ManagedRegion }>(`/regions/${encodeURIComponent(id)}`, {
    method: "PATCH", headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify(payload),
  });
}

export function deleteRegion(token: string, id: string) {
  return apiRequest<null>(`/regions/${encodeURIComponent(id)}`, {
    method: "DELETE", headers: { Authorization: `Bearer ${token}` },
  });
}
