import type { LoginType } from "./rememberedLogin";

export function createLoginCredentials(type: LoginType, identifier: string, password: string) {
  const value = identifier.trim();
  if (!value || !password) {
    throw new Error(type === "phone" ? "Telefon raqami va parolni kiriting." : "Super admin logini va parolini kiriting.");
  }
  if (type === "super_admin") return { login: value, password };
  const digits = value.replace(/[\s()+-]/g, "");
  if (!/^(?:998)?\d{9}$/.test(digits)) {
    throw new Error("Telefonni 90 123 45 67 yoki +998 90 123 45 67 shaklida kiriting.");
  }
  return { phoneNumber: digits.length === 9 ? `+998${digits}` : `+${digits}`, password };
}
