import AsyncStorage from "@react-native-async-storage/async-storage";

const LAST_LOGIN_KEY = "osonnasiya_last_login";
const LOGIN_SWITCH_KEY = "osonnasiya_login_switch_available";
export type LoginType = "phone" | "super_admin";
export type RememberedAccount = { identifier: string; type: LoginType };

export async function getRememberedLogin(): Promise<RememberedAccount | null> {
  const stored = await AsyncStorage.getItem(LAST_LOGIN_KEY);
  if (!stored) return null;

  if (!stored.startsWith("{")) return { identifier: stored, type: /^(?:\+?998)?\d{9}$/.test(stored) ? "phone" : "super_admin" };

  try {
    const value: unknown = JSON.parse(stored);
    if (typeof value === "object" && value !== null && "identifier" in value && typeof value.identifier === "string" && value.identifier && "type" in value && (value.type === "phone" || value.type === "super_admin")) {
      return { identifier: value.identifier, type: value.type };
    }
    if (typeof value === "object" && value !== null && "login" in value && typeof value.login === "string" && value.login) {
      return { identifier: value.login, type: /^(?:\+?998)?\d{9}$/.test(value.login) ? "phone" : "super_admin" };
    }
  } catch {
    // Ignore invalid data and let the user enter the login again.
  }

  await AsyncStorage.removeItem(LAST_LOGIN_KEY);
  return null;
}

export async function rememberLogin(identifier: string, type: LoginType): Promise<void> {
  await AsyncStorage.setItem(LAST_LOGIN_KEY, JSON.stringify({ identifier, type }));
}

export async function canSwitchRememberedLogin(): Promise<boolean> {
  return (await AsyncStorage.getItem(LOGIN_SWITCH_KEY)) === "true";
}

export async function setCanSwitchRememberedLogin(available: boolean): Promise<void> {
  if (available) {
    await AsyncStorage.setItem(LOGIN_SWITCH_KEY, "true");
  } else {
    await AsyncStorage.removeItem(LOGIN_SWITCH_KEY);
  }
}
