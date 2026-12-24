import {
    ApiError,
    apiRequest,
    type AuthResult,
    type EmployeeMode,
} from "./api";
import { toSessionUser } from "./authMode";
import { getStoredToken, setStoredAccessToken } from "./session";

export async function selectEmployeeMode(activeMode: EmployeeMode) {
  const token = await getStoredToken();
  if (!token) throw new ApiError("Sessiya tugadi. Qayta kiring.", 401);
  const result = await apiRequest<AuthResult>("/auth/mode", {
    method: "PATCH",
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify({ activeMode }),
  });
  const user = toSessionUser(result);
  if (user.activeMode !== activeMode)
    throw new Error("Tanlangan rol tasdiqlanmadi. Qayta urinib ko'ring.");
  await setStoredAccessToken(result.accessToken);
  return user;
}
