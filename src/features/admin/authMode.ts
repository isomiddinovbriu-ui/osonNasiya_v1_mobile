import type { AuthSession, EmployeeMode, User, UserRole } from "./api";

export type SessionUser = User & {
  accountRole: UserRole;
  activeMode: EmployeeMode | null;
  availableModes: EmployeeMode[];
};

export function toSessionUser(session: AuthSession): SessionUser {
  const { user } = session;
  const availableModes = user.role === "employee"
    ? [...new Set(session.availableModes ?? user.roles ?? [])].filter(
        (mode) => mode === "product_creator" || mode === "sotuvchi" || mode === "yiguvchi",
      )
    : [];
  const activeMode = user.role === "employee" && session.activeMode && availableModes.includes(session.activeMode)
    ? session.activeMode
    : null;
  // Existing screens check role for access; keep the account identity separately.
  return { ...user, accountRole: user.role, role: activeMode ?? user.role, activeMode, availableModes };
}
