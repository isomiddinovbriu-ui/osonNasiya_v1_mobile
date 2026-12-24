const labels: Record<string, string> = {
  org_admin: "Boshliq",
  super_admin: "Super admin",
  employee: "Xodim",
  product_creator: "Mahsulot yaratuvchi",
  sotuvchi: "Sotuvchi",
  yiguvchi: "Yig'uvchi",
  system: "Tizim",
};
export function roleLabel(role: string | null | undefined) {
  return role ? (labels[role] ?? "Rol aniqlanmagan") : "Rol saqlanmagan";
}
