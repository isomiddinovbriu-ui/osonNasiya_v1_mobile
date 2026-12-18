import { apiRequest, type UserRole } from "./api";

export type RegionAuditAction = "region.created" | "region.updated" | "region.deleted";
export type RegionSnapshot = {
  id: string;
  name: string;
  description: string;
  createdBy: string;
  createdAt: string;
  updatedBy: string | null;
  updatedAt: string | null;
};
export type RegionAuditEntry = {
  id: string;
  organizationId: string;
  entityType: "region";
  entityId: string;
  action: RegionAuditAction;
  actorId: string;
  actorName: string | null;
  actorRole: UserRole;
  createdAt: string;
  before: RegionSnapshot | null;
  after: RegionSnapshot | null;
};
export type RegionAuditResponse = { audits: RegionAuditEntry[]; total: number; page: number; limit: number };

export function canViewRegionHistory(role: UserRole) {
  return role === "org_admin" || role === "super_admin";
}

export function getRegionAudit(token: string, filters: { regionId?: string; action?: RegionAuditAction; actorId?: string; page?: number; limit?: number } = {}) {
  const params = new URLSearchParams({ page: String(filters.page ?? 1), limit: String(filters.limit ?? 20) });
  if (filters.action) params.set("action", filters.action);
  if (filters.actorId) params.set("actorId", filters.actorId);
  const endpoint = filters.regionId ? `/regions/${encodeURIComponent(filters.regionId)}/audit` : "/regions/audit";
  return apiRequest<RegionAuditResponse>(`${endpoint}?${params}`, { headers: { Authorization: `Bearer ${token}` } });
}

export function regionAuditChanges(entry: Pick<RegionAuditEntry, "before" | "after">) {
  return (["name", "description"] as const)
    .filter((key) => (entry.before?.[key] ?? null) !== (entry.after?.[key] ?? null))
    .map((key) => ({ key, label: key === "name" ? "Hudud nomi" : "Izoh", before: entry.before?.[key] ?? null, after: entry.after?.[key] ?? null }));
}
