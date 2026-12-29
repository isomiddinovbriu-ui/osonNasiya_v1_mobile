import { BlurTargetView, BlurView } from "expo-blur";
import { Image } from "expo-image";
import { router, useFocusEffect, type Href } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { SymbolView } from "expo-symbols";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ComponentProps,
} from "react";
import {
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import AvatarImage from "./AvatarImage";
import CatalogMenu from "./CatalogMenu";
import CollectorOpenPlans from "./CollectorOpenPlans";
import DashboardStats from "./DashboardStats";
import EmployeeModePicker from "./EmployeeModePicker";
import FullScreenLoading from "./FullScreenLoading";
import LoadingMark from "./LoadingMark";
import NotificationMenu, {
  type NotificationCategory,
} from "./NotificationMenu";
import ProductCreatorStats from "./ProductCreatorStats";
import { PullRefreshControl } from "./PullRefresh";
import SellerSales from "./SellerSalesSection";
import {
  API_URL,
  ApiError,
  apiRequest,
  getAuthSession,
  type AuthResult,
  type EmployeeMode,
  type UserRole,
} from "./api";
import { createLoginCredentials } from "./authCredentials";
import { toSessionUser, type SessionUser } from "./authMode";
import { selectEmployeeMode } from "./authModeSession";
import { getCustomerNotifications } from "./customerNotifications";
import { getMonthlyPaymentNotifications } from "./monthlyPaymentNotifications";
import { formatPhoneInput, phoneInputDigits } from "./phoneInput";
import { getProductNotifications } from "./productNotifications";
import { getRegionNotifications } from "./regionNotifications";
import {
  getRememberedLogin,
  rememberLogin,
  type LoginType,
} from "./rememberedLogin";
import {
  deleteStoredToken,
  getStoredToken,
  logoutStoredSession,
  setStoredSession,
} from "./session";

type SymbolName = ComponentProps<typeof SymbolView>["name"];

const roleAppearance: Record<
  UserRole,
  { label: string; icon: SymbolName; color: string; background: string }
> = {
  super_admin: {
    label: "Super admin",
    icon: {
      ios: "person.crop.circle.badge.checkmark",
      android: "admin_panel_settings",
      web: "admin_panel_settings",
    },
    color: "#1769B6",
    background: "#E7F2FF",
  },
  org_admin: {
    label: "Tashkilot admini",
    icon: { ios: "building.2.fill", android: "business", web: "business" },
    color: "#1769B6",
    background: "#E7F2FF",
  },
  employee: {
    label: "Xodim",
    icon: { ios: "person.fill", android: "person", web: "person" },
    color: "#1769B6",
    background: "#E7F2FF",
  },
  product_creator: {
    label: "Mahsulot yaratuvchi",
    icon: {
      ios: "shippingbox.fill",
      android: "inventory_2",
      web: "inventory_2",
    },
    color: "#7654B5",
    background: "#F0EAFC",
  },
  sotuvchi: {
    label: "Sotuvchi",
    icon: { ios: "bag.fill", android: "storefront", web: "storefront" },
    color: "#BA6B1F",
    background: "#FFF0DE",
  },
  yiguvchi: {
    label: "Yig'uvchi",
    icon: { ios: "creditcard.fill", android: "payments", web: "payments" },
    color: "#188064",
    background: "#E3F5EE",
  },
};

type HomeAction = {
  title: string;
  shortTitle?: string;
  href: Href;
  icon: SymbolName;
};

function avatarUri(avatarUrl: string | null, updatedAt: string | null) {
  if (!avatarUrl) return null;
  const url = /^https?:\/\//i.test(avatarUrl)
    ? avatarUrl
    : API_URL
      ? `${API_URL}${avatarUrl.startsWith("/") ? "" : "/"}${avatarUrl}`
      : null;
  if (!url) return null;
  return updatedAt
    ? `${url}${url.includes("?") ? "&" : "?"}v=${encodeURIComponent(updatedAt)}`
    : url;
}

function VisibilityIcon({ visible }: { visible: boolean }) {
  return (
    <View style={styles.eyeIcon}>
      <View style={styles.eyeOutline}>
        <View style={styles.eyePupil} />
      </View>
      {!visible && <View style={styles.eyeSlash} />}
    </View>
  );
}

export default function App() {
  const insets = useSafeAreaInsets();
  const [login, setLogin] = useState("");
  const [loginType, setLoginType] = useState<LoginType>("phone");
  const [loginFocused, setLoginFocused] = useState(false);
  const [editingLogin, setEditingLogin] = useState(true);
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [useSystemKeyboard, setUseSystemKeyboard] = useState(false);
  const [loading, setLoading] = useState(false);
  const [checking, setChecking] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [dashboardRefreshKey, setDashboardRefreshKey] = useState(0);
  const [error, setError] = useState("");
  const [user, setUser] = useState<SessionUser | null>(null);
  const [modePickerOpen, setModePickerOpen] = useState(false);
  const [pendingMode, setPendingMode] = useState<EmployeeMode | null>(null);
  const modeChangeInFlight = useRef(false);
  const selectingMode =
    !!user &&
    user.accountRole === "employee" &&
    (!user.activeMode || modePickerOpen);
  const [organizationInfo, setOrganizationInfo] = useState<{
    id: string;
    name: string;
  } | null>(null);
  const [failedAvatar, setFailedAvatar] = useState<string | null>(null);
  const [dueCallCount, setDueCallCount] = useState<number | null>(null);
  const [monthlyNotificationCount, setMonthlyNotificationCount] = useState<
    number | null
  >(null);
  const [productUnreadCount, setProductUnreadCount] = useState<number | null>(
    null,
  );
  const [regionUnreadCount, setRegionUnreadCount] = useState<number | null>(
    null,
  );
  const [customerUnreadCount, setCustomerUnreadCount] = useState<number | null>(
    null,
  );
  const [assignmentUnreadCount, setAssignmentUnreadCount] = useState<
    number | null
  >(null);
  const [paymentUnreadCount, setPaymentUnreadCount] = useState<number | null>(
    null,
  );
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [inactiveActionNotice, setInactiveActionNotice] = useState<{
    kind: "plans" | "sales" | "sellerStats" | "worklist";
    openedAt: number;
  } | null>(null);
  useEffect(() => {
    if (!inactiveActionNotice) return;
    const timer = setTimeout(() => setInactiveActionNotice(null), 3500);
    return () => clearTimeout(timer);
  }, [inactiveActionNotice]);
  const closeNotifications = useCallback(() => setNotificationsOpen(false), []);
  const [confirmSignOut, setConfirmSignOut] = useState(false);
  const blurTargetRef = useRef<View | null>(null);
  const homeScrollRef = useRef<ScrollView | null>(null);
  const phoneDigits = loginType === "phone" ? phoneInputDigits(login) : "";
  const phoneComplete = loginType === "phone" && phoneDigits.length === 9;

  async function restoreRememberedLogin() {
    try {
      const savedLogin = await getRememberedLogin();
      setLogin(savedLogin?.identifier ?? "");
      setLoginType(savedLogin?.type ?? "phone");
      setUseSystemKeyboard(savedLogin?.type === "super_admin");
      setEditingLogin(!savedLogin);
    } catch {
      setLogin("");
      setEditingLogin(true);
    }
  }

  useEffect(() => {
    let active = true;
    async function restoreSession() {
      try {
        const savedLogin = await getRememberedLogin();
        if (active && savedLogin) {
          setLogin(savedLogin.identifier);
          setLoginType(savedLogin.type);
          setUseSystemKeyboard(savedLogin.type === "super_admin");
          setEditingLogin(false);
        }
      } catch {
        // A storage failure should still allow manual sign in.
      }
      try {
        const token = await getStoredToken();
        if (token) {
          const result = await getAuthSession({
            headers: { Authorization: `Bearer ${token}` },
          });
          if (active) {
            setUser(result.user);
            setLogin(
              result.user.role === "super_admin"
                ? result.user.login
                : (result.user.phoneNumber ?? ""),
            );
            setLoginType(
              result.user.role === "super_admin" ? "super_admin" : "phone",
            );
            setEditingLogin(false);
          }
          const identity =
            result.user.role === "super_admin"
              ? result.user.login
              : result.user.phoneNumber;
          if (identity)
            void rememberLogin(
              identity,
              result.user.role === "super_admin" ? "super_admin" : "phone",
            ).catch(() => {});
        }
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) {
          await deleteStoredToken();
          if (active) setError("Sessiya tugadi. Qayta kiring.");
        } else if (active) {
          setError(
            error instanceof Error
              ? error.message
              : "Sessiyani tekshirib bo'lmadi.",
          );
        }
      } finally {
        if (active) setChecking(false);
      }
    }
    restoreSession();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!user?.organizationId || selectingMode) return;
    let active = true;
    const organizationId = user.organizationId;
    async function loadOrganization() {
      try {
        const token = await getStoredToken();
        if (!token) return;
        const result = await apiRequest<{ organization: { name: string } }>(
          "/organizations/me",
          {
            headers: { Authorization: `Bearer ${token}` },
          },
        );
        if (active)
          setOrganizationInfo({
            id: organizationId,
            name: result.organization.name,
          });
      } catch {
        if (active) setOrganizationInfo(null);
      }
    }
    void loadOrganization();
    return () => {
      active = false;
    };
  }, [user?.organizationId, selectingMode]);

  useFocusEffect(
    useCallback(() => {
      if (
        !user ||
        selectingMode ||
        user.role === "product_creator" ||
        user.role === "super_admin"
      )
        return;
      let active = true;
      async function loadDueCalls() {
        try {
          const token = await getStoredToken();
          if (!token) return;
          const result = await apiRequest<{ total: number }>(
            "/contacts/call-list?status=due&page=1&limit=1",
            {
              headers: { Authorization: `Bearer ${token}` },
            },
          );
          if (active) setDueCallCount(result.total);
        } catch {
          if (active) setDueCallCount(null);
        }
      }
      void loadDueCalls();
      return () => {
        active = false;
      };
    }, [user, selectingMode]),
  );

  useFocusEffect(
    useCallback(() => {
      if (!user || selectingMode || user.role === "super_admin") return;
      let active = true;
      const canSeeMonthly = user.role !== "product_creator";
      async function loadNotifications() {
        try {
          const token = await getStoredToken();
          if (!token) return;
          const [products, monthly, regions, customers, assignments, payments] =
            await Promise.allSettled([
              getProductNotifications(token, { page: 1, limit: 1 }),
              canSeeMonthly
                ? getMonthlyPaymentNotifications(token, {
                    status: "all",
                    page: 1,
                    limit: 1,
                  })
                : Promise.resolve(null),
              canSeeMonthly
                ? getRegionNotifications(token, { page: 1, limit: 1 })
                : Promise.resolve(null),
              getCustomerNotifications(token, { page: 1, limit: 1 }),
              canSeeMonthly
                ? apiRequest<{ unreadCount: number }>(
                    "/notifications/assignments?limit=1",
                    { headers: { Authorization: `Bearer ${token}` } },
                  )
                : Promise.resolve(null),
              user?.role === "org_admin"
                ? apiRequest<{ unreadCount: number }>(
                    "/notifications/payments?limit=1",
                    { headers: { Authorization: `Bearer ${token}` } },
                  )
                : Promise.resolve(null),
            ]);
          if (!active) return;
          setProductUnreadCount(
            products.status === "fulfilled" ? products.value.unreadCount : null,
          );
          setRegionUnreadCount(
            regions.status === "fulfilled"
              ? (regions.value?.unreadCount ?? null)
              : null,
          );
          setCustomerUnreadCount(
            customers.status === "fulfilled"
              ? customers.value.unreadCount
              : null,
          );
          setAssignmentUnreadCount(
            assignments.status === "fulfilled"
              ? (assignments.value?.unreadCount ?? null)
              : null,
          );
          setPaymentUnreadCount(
            payments.status === "fulfilled"
              ? (payments.value?.unreadCount ?? null)
              : null,
          );
          setMonthlyNotificationCount(
            monthly.status === "fulfilled" && monthly.value
              ? monthly.value.counts.due + monthly.value.counts.partial
              : null,
          );
        } catch {
          if (active) {
            setMonthlyNotificationCount(null);
            setProductUnreadCount(null);
            setRegionUnreadCount(null);
            setCustomerUnreadCount(null);
            setAssignmentUnreadCount(null);
            setPaymentUnreadCount(null);
          }
        }
      }
      void loadNotifications();
      return () => {
        active = false;
      };
    }, [user, selectingMode]),
  );

  useFocusEffect(
    useCallback(() => {
      if (!user?.id || selectingMode) return;
      let active = true;
      async function refreshProfile() {
        try {
          const token = await getStoredToken();
          if (!token) return;
          const result = await getAuthSession({
            headers: { Authorization: `Bearer ${token}` },
          });
          if (active)
            setUser((current) =>
              current?.id === result.user.id &&
              (current.avatarUrl !== result.user.avatarUrl ||
                current.updatedAt !== result.user.updatedAt ||
                current.name !== result.user.name ||
                current.role !== result.user.role ||
                current.activeMode !== result.user.activeMode ||
                JSON.stringify(current.availableModes) !==
                  JSON.stringify(result.user.availableModes))
                ? result.user
                : current,
            );
        } catch (cause) {
          if (cause instanceof ApiError && cause.status === 401 && active) {
            await deleteStoredToken();
            setUser(null);
            setError("Sessiya tugadi. Qayta kiring.");
          }
        }
      }
      void refreshProfile();
      return () => {
        active = false;
      };
    }, [user?.id, selectingMode]),
  );

  async function signIn() {
    if (loading) return;
    setError("");
    Keyboard.dismiss();
    setLoading(true);
    try {
      const credentials = createLoginCredentials(loginType, login, password);
      const result = await apiRequest<AuthResult>("/auth/login", {
        method: "POST",
        credentials: Platform.OS === "web" ? "include" : "omit",
        body: JSON.stringify({
          ...credentials,
          clientType: Platform.OS === "web" ? "web" : "mobile",
        }),
      });
      await setStoredSession(result);
      const identity =
        (result.user.role === "super_admin"
          ? result.user.login
          : result.user.phoneNumber) ||
        credentials.phoneNumber ||
        credentials.login!;
      const accountType =
        result.user.role === "super_admin" ? "super_admin" : "phone";
      setLogin(identity);
      setLoginType(accountType);
      const saved = await rememberLogin(identity, accountType).then(
        () => true,
        () => false,
      );
      setEditingLogin(!saved);
      setPassword("");
      setUser(toSessionUser(result));
      setModePickerOpen(false);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Kirishda xatolik yuz berdi.",
      );
    } finally {
      setLoading(false);
    }
  }

  async function selectMode(activeMode: EmployeeMode) {
    if (modeChangeInFlight.current) return;
    modeChangeInFlight.current = true;
    setPendingMode(activeMode);
    setError("");
    try {
      const selectedUser = await selectEmployeeMode(activeMode);
      setUser(selectedUser);
      setDueCallCount(null);
      setMonthlyNotificationCount(null);
      setProductUnreadCount(null);
      setRegionUnreadCount(null);
      setCustomerUnreadCount(null);
      setAssignmentUnreadCount(null);
      setPaymentUnreadCount(null);
      setFailedAvatar(null);
      setDashboardRefreshKey((current) => current + 1);
      setModePickerOpen(false);
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 401) {
        await deleteStoredToken();
        setUser(null);
      }
      setError(
        cause instanceof Error
          ? cause.message
          : "Rolni tanlab bo'lmadi. Qayta urinib ko'ring.",
      );
    } finally {
      modeChangeInFlight.current = false;
      setPendingMode(null);
    }
  }

  function switchLoginType(type: LoginType) {
    if (loading || type === loginType) return;
    Keyboard.dismiss();
    setLoginType(type);
    setLogin("");
    setPassword("");
    setEditingLogin(true);
    setShowPassword(false);
    setUseSystemKeyboard(type === "super_admin");
    setError("");
  }

  function pressDigit(digit: string) {
    if (loading) return;
    Keyboard.dismiss();
    setPassword((current) => (current.length < 72 ? current + digit : current));
    setError("");
  }

  function deleteDigit() {
    if (loading) return;
    setPassword((current) => current.slice(0, -1));
    setError("");
  }

  const expireCreatorSession = useCallback(async () => {
    await deleteStoredToken();
    setUser(null);
    setError("Sessiya tugadi. Qayta kiring.");
  }, []);

  async function signOut() {
    try {
      await logoutStoredSession();
    } catch {
      setError("Serverdagi sessiyani yopib bo'lmadi.");
    } finally {
      setConfirmSignOut(false);
      setModePickerOpen(false);
      setUser(null);
      setDueCallCount(null);
      setMonthlyNotificationCount(null);
      setProductUnreadCount(null);
      setRegionUnreadCount(null);
      setCustomerUnreadCount(null);
      setAssignmentUnreadCount(null);
      setPaymentUnreadCount(null);
      setPassword("");
      setUseSystemKeyboard(user?.accountRole === "super_admin");
      setLogin(
        (user?.role === "super_admin" ? user.login : user?.phoneNumber) ||
          login,
      );
      setLoginType(user?.role === "super_admin" ? "super_admin" : "phone");
      setEditingLogin(false);
    }
  }

  async function refreshSession() {
    if (refreshing) return;
    setRefreshing(true);
    setDashboardRefreshKey((current) => current + 1);
    setError("");
    try {
      const token = await getStoredToken();
      if (!token) {
        setUser(null);
        await restoreRememberedLogin();
        return;
      }
      const result = await getAuthSession({
        headers: { Authorization: `Bearer ${token}` },
      });
      setUser(result.user);
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 401) {
        await deleteStoredToken();
        setUser(null);
        await restoreRememberedLogin();
        setError("Sessiya tugadi. Qayta kiring.");
      } else {
        setError(cause instanceof Error ? cause.message : "Yangilab bo'lmadi.");
      }
    } finally {
      setRefreshing(false);
    }
  }

  if (checking)
    return (
      <View style={styles.center}>
        <LoadingMark size={104} />
        <Text style={styles.loadingText}>Faollik tekshirilmoqda...</Text>
        <StatusBar style="dark" />
      </View>
    );

  if (user && selectingMode) {
    return (
      <View style={styles.root}>
        <StatusBar style="dark" />
        <EmployeeModePicker
          name={user.name || user.login}
          availableModes={user.availableModes}
          activeMode={user.activeMode}
          pendingMode={pendingMode}
          error={error}
          onSelect={(mode) => void selectMode(mode)}
          onCancel={
            user.activeMode
              ? () => {
                  setModePickerOpen(false);
                  setError("");
                }
              : undefined
          }
          onSignOut={() => void signOut()}
        />
      </View>
    );
  }

  if (user) {
    const profileImage = avatarUri(user.avatarUrl, user.updatedAt);
    const avatarKey = profileImage;
    const homeActions: HomeAction[] = [
      {
        title: "Sotuvchilar bo'yicha statistika",
        shortTitle: "Sotuvchilar statistikasi",
        href: "/sellers-statistics" as Href,
        icon: {
          ios: "chart.pie.fill",
          android: "pie_chart",
          web: "pie_chart",
        } as const,
      },
      ...(user.role === "org_admin"
        ? [
            {
              title: "Mahsulotlar",
              href: "/catalog/home" as Href,
              icon: {
                ios: "shippingbox",
                android: "inventory_2",
                web: "inventory_2",
              } as const,
            },
            {
              title: "Xodimlar",
              href: "/staff" as Href,
              icon: {
                ios: "person.2",
                android: "groups",
                web: "groups",
              } as const,
            },
            {
              title: "Hisobotlar",
              href: "/reports" as Href,
              icon: {
                ios: "chart.bar.fill",
                android: "bar_chart",
                web: "bar_chart",
              } as const,
            },
          ]
        : []),
      ...(user.role === "sotuvchi"
        ? [
            {
              title: "Barcha savdolar",
              href: "/seller-reports" as Href,
              icon: {
                ios: "chart.bar.fill",
                android: "bar_chart",
                web: "bar_chart",
              } as const,
            },
            {
              title: "Yangi mijoz",
              href: "/customers/new" as Href,
              icon: {
                ios: "person.badge.plus",
                android: "person_add",
                web: "person_add",
              } as const,
            },
            {
              title: "Qarzlarni undirish",
              href: "/sales" as Href,
              icon: {
                ios: "creditcard",
                android: "payments",
                web: "payments",
              } as const,
            },
          ]
        : []),
      ...(user.role === "org_admin" ||
      user.role === "yiguvchi" ||
      user.role === "super_admin"
        ? [
            {
              title: "Ish ro'yxati",
              href: "/collections" as Href,
              icon: {
                ios: "list.bullet.clipboard",
                android: "assignment",
                web: "assignment",
              } as const,
            },
          ]
        : []),
      ...(user.role === "yiguvchi"
        ? [
            {
              title: "Yig'ilgan pullar",
              href: "/collected-money" as Href,
              icon: {
                ios: "banknote",
                android: "account_balance_wallet",
                web: "account_balance_wallet",
              } as const,
            },
            {
              title: "Qarzlarni undirish",
              href: "/sales" as Href,
              icon: {
                ios: "creditcard",
                android: "payments",
                web: "payments",
              } as const,
            },
          ]
        : []),
      ...(user.role === "org_admin" || user.role === "yiguvchi"
        ? [
            {
              title: "Kunlik rejalar",
              shortTitle: "Shaxsiy rejalar",
              href: "/daily-plans" as Href,
              icon: {
                ios: "calendar",
                android: "event_note",
                web: "event_note",
              } as const,
            },
          ]
        : []),
      ...(user.role === "org_admin" || user.role === "super_admin"
        ? [
            {
              title: "Bekor qilish so'rovlari",
              shortTitle: "So'rovlar",
              href: "/payment-void-requests" as Href,
              icon: {
                ios: "checkmark.shield",
                android: "fact_check",
                web: "fact_check",
              } as const,
            },
          ]
        : []),
      ...(user.role === "org_admin"
        ? [
            {
              title: "To'lov tahrirlari",
              shortTitle: "Bildirishnomalar",
              href: "/payment-edit-notifications" as Href,
              icon: {
                ios: "bell",
                android: "notifications",
                web: "notifications",
              } as const,
            },
          ]
        : []),
      ...(user.role !== "product_creator" && user.role !== "super_admin"
        ? [
            {
              title: "Oylik to'lovlar",
              href: "/monthly-payments" as Href,
              icon: {
                ios: "calendar",
                android: "event_note",
                web: "event_note",
              } as const,
            },
          ]
        : []),
      ...(user.role !== "product_creator" && user.role !== "super_admin"
        ? [
            {
              title: "Mijozlar",
              href: "/customers" as Href,
              icon: {
                ios: "person.2",
                android: "group",
                web: "group",
              } as const,
            },
          ]
        : []),
      ...(user.role !== "product_creator" && user.role !== "super_admin"
        ? [
            {
              title: "Gaplashishlar",
              href: "/contacts" as Href,
              icon: {
                ios: "phone.arrow.up.right",
                android: "call",
                web: "call",
              } as const,
            },
          ]
        : []),
      {
        title: "Boshliq rejalari",
        shortTitle: user.role === "sotuvchi" ? "Rejalar" : "Boshliq rejalari",
        href: "/assignments" as Href,
        icon: {
          ios: "calendar",
          android: "event_note",
          web: "event_note",
        } as const,
      },
      ...(user.role === "org_admin" || user.role === "super_admin"
        ? [
            {
              title: "Hudud tushumlari",
              href: "/notifications/region-payments" as Href,
              icon: {
                ios: "banknote",
                android: "payments",
                web: "payments",
              } as const,
            },
          ]
        : []),
      {
        title: "Hududlar boshqaruvi",
        shortTitle: "Hududlar",
        href: "/regions" as Href,
        icon: { ios: "map", android: "map", web: "map" } as const,
      },
      ...(user.role === "super_admin"
        ? [
            {
              title: "Tashkilotlar",
              href: "/organizations" as Href,
              icon: {
                ios: "building.2",
                android: "business",
                web: "business",
              } as const,
            },
            {
              title: "Mijozlar",
              href: "/customers" as Href,
              icon: {
                ios: "person.2",
                android: "group",
                web: "group",
              } as const,
            },
            {
              title: "Katalog",
              href: "/catalog/overview" as Href,
              icon: {
                ios: "shippingbox",
                android: "inventory_2",
                web: "inventory_2",
              } as const,
            },
            {
              title: "Xodimlar",
              href: "/staff" as Href,
              icon: {
                ios: "person.2",
                android: "groups",
                web: "groups",
              } as const,
            },
            {
              title: "Hisobotlar",
              href: "/reports" as Href,
              icon: {
                ios: "chart.bar.fill",
                android: "bar_chart",
                web: "bar_chart",
              } as const,
            },
          ]
        : []),
    ];
    const notificationCategories: NotificationCategory[] = [
      ...(user.role !== "product_creator"
        ? [
            {
              title: "Oylik to'lovlar",
              hint: "Muddati kelgan to'lov eslatmalari",
              count: monthlyNotificationCount,
              href: "/monthly-payments",
              color: "#C45644",
              background: "#FFF0EC",
              icon: {
                ios: "calendar",
                android: "event",
                web: "event",
              } as const,
            },
          ]
        : []),
      ...(user.role === "org_admin"
        ? [
            {
              title: "Yangi to'lovlar",
              hint: "Qabul qilingan pullar",
              count: paymentUnreadCount,
              href: "/notifications/payments",
              color: "#188064",
              background: "#E3F5EE",
              icon: {
                ios: "banknote",
                android: "payments",
                web: "payments",
              } as const,
            },
          ]
        : []),
      ...(user.role !== "product_creator"
        ? [
            {
              title: "Reja yangiliklari",
              hint: "Biriktirilgan ishlar va natijalar",
              count: assignmentUnreadCount,
              href: "/notifications/assignments",
              color: "#2369B5",
              background: "#EAF4FF",
              icon: {
                ios: "calendar",
                android: "event_note",
                web: "event_note",
              } as const,
            },
          ]
        : []),
      {
        title: "Mijoz yangiliklari",
        hint: "Mijozlar haqidagi xabarlar",
        count: customerUnreadCount,
        href: "/notifications/customers",
        color: "#B9681B",
        background: "#FFF0DE",
        icon: { ios: "person.fill", android: "person", web: "person" } as const,
      },
      {
        title: "Mahsulot yangiliklari",
        hint: "Yangi mahsulotlar",
        count: productUnreadCount,
        href: "/notifications/products",
        color: "#7654B5",
        background: "#F0EAFC",
        icon: {
          ios: "shippingbox",
          android: "inventory_2",
          web: "inventory_2",
        } as const,
      },
      ...(user.role !== "product_creator"
        ? [
            {
              title: "Hudud yangiliklari",
              hint: "Hududlardagi o'zgarishlar",
              count: regionUnreadCount,
              href: "/notifications/regions",
              color: "#54806D",
              background: "#ECF5F0",
              icon: { ios: "map", android: "map", web: "map" } as const,
            },
          ]
        : []),
    ];
    const notificationTotal = notificationCategories.reduce(
      (sum, item) => sum + (item.count ?? 0),
      0,
    );
    const appearance = roleAppearance[user.role];
    return (
      <FullScreenLoading active={refreshing} message="Yangilanmoqda…">
        <View style={styles.root}>
          <StatusBar style="dark" />
          <BlurTargetView
            ref={blurTargetRef}
            style={styles.contentLayer}
            importantForAccessibility={
              notificationsOpen ? "no-hide-descendants" : "auto"
            }
          >
            <View
              style={[styles.stickyHomeHeader, { paddingTop: insets.top + 8 }]}
            >
              <View style={styles.homeHeader}>
                <View style={styles.brandRow}>
                  <Image
                    source={require("../../../assets/images/brand-mark.png")}
                    style={styles.brandLogo}
                    contentFit="contain"
                    accessibilityLabel="OsonNasiya logosi"
                  />
                  <Text style={styles.brand}>OsonNasiya</Text>
                </View>
                <View style={styles.headerActions}>
                  {user.role !== "super_admin" && (
                    <Pressable
                      style={styles.callIconButton}
                      onPress={() => setNotificationsOpen(true)}
                      accessibilityRole="button"
                      accessibilityLabel={`Bildirishnomalar, jami ${notificationTotal} ta`}
                      accessibilityState={{ expanded: notificationsOpen }}
                    >
                      <SymbolView
                        name={{
                          ios: "bell.fill",
                          android: "notifications",
                          web: "notifications",
                        }}
                        tintColor="#1677D2"
                        size={22}
                      />
                      {notificationTotal > 0 && (
                        <View style={styles.callBadge}>
                          <Text style={styles.callBadgeText}>
                            {notificationTotal > 99 ? "99+" : notificationTotal}
                          </Text>
                        </View>
                      )}
                    </Pressable>
                  )}
                  {user.role !== "product_creator" &&
                    user.role !== "super_admin" && (
                      <Pressable
                        style={styles.callIconButton}
                        onPress={() => router.push("/contacts")}
                        accessibilityRole="button"
                        accessibilityLabel={`Gaplashishlar${dueCallCount !== null ? `, bugun va kechikkan ${dueCallCount} ta` : ""}`}
                      >
                        <SymbolView
                          name={{
                            ios: "phone.fill",
                            android: "call",
                            web: "call",
                          }}
                          tintColor="#1677D2"
                          size={22}
                        />
                        {dueCallCount !== null && dueCallCount > 0 && (
                          <View style={styles.callBadge}>
                            <Text style={styles.callBadgeText}>
                              {dueCallCount > 99 ? "99+" : dueCallCount}
                            </Text>
                          </View>
                        )}
                      </Pressable>
                    )}
                  <Pressable
                    style={({ pressed }) => [
                      styles.signOutIconButton,
                      pressed && styles.signOutIconButtonPressed,
                    ]}
                    onPress={() => setConfirmSignOut(true)}
                    accessibilityRole="button"
                    accessibilityLabel="Akkauntdan chiqish"
                  >
                    <SymbolView
                      name={{
                        ios: "rectangle.portrait.and.arrow.right",
                        android: "logout",
                        web: "logout",
                      }}
                      tintColor="#C3333D"
                      size={23}
                    />
                  </Pressable>
                </View>
              </View>
            </View>
            <ScrollView
              ref={homeScrollRef}
              style={styles.home}
              contentContainerStyle={styles.homeContent}
              keyboardShouldPersistTaps="handled"
              refreshControl={
                <PullRefreshControl
                  refreshing={refreshing}
                  onRefresh={() => {
                    void refreshSession();
                  }}
                />
              }
            >
              {!!error && (
                <Text style={styles.error} accessibilityRole="alert">
                  {error}
                </Text>
              )}
              <View style={styles.homeIntro}>
                {profileImage && failedAvatar !== avatarKey ? (
                  <AvatarImage
                    uri={profileImage}
                    style={styles.avatarImage}
                    contentFit="cover"
                    onError={() => setFailedAvatar(avatarKey)}
                    accessibilityLabel={`${user.name || user.login} avatari`}
                  />
                ) : (
                  <View
                    style={[
                      styles.roleIcon,
                      { backgroundColor: appearance.background },
                    ]}
                  >
                    <SymbolView
                      name={appearance.icon}
                      tintColor={appearance.color}
                      size={27}
                    />
                  </View>
                )}
                <View style={styles.homeIntroText}>
                  <Text style={styles.homeGreeting}>
                    Salom, {user.name || user.login}
                  </Text>
                  {user.accountRole === "employee" ? (
                    <>
                      <View
                        style={[
                          styles.currentRoleBadge,
                          { backgroundColor: appearance.background },
                        ]}
                      >
                        <SymbolView
                          name={appearance.icon}
                          tintColor={appearance.color}
                          size={16}
                        />
                        <Text style={styles.currentRoleText}>
                          Joriy rol: {appearance.label}
                        </Text>
                      </View>
                      {organizationInfo &&
                        organizationInfo.id === user.organizationId && (
                          <Text style={styles.homeRole}>
                            {organizationInfo.name}
                          </Text>
                        )}
                    </>
                  ) : (
                    <Text style={styles.homeRole}>
                      {organizationInfo &&
                      organizationInfo.id === user.organizationId
                        ? `${appearance.label} · ${organizationInfo.name}`
                        : appearance.label}
                    </Text>
                  )}
                </View>
              </View>
              {user.role === "sotuvchi" && (
                <Pressable
                  onPress={() => router.push("/customers/new")}
                  style={({ pressed }) => [
                    styles.newCustomerShortcut,
                    pressed && styles.newCustomerShortcutPressed,
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel="Yangi mijoz qo'shish va nasiya savdosini yaratish"
                >
                  <View style={styles.newCustomerIcon}>
                    <SymbolView
                      name={{
                        ios: "person.badge.plus",
                        android: "person_add",
                        web: "person_add",
                      }}
                      tintColor="#FFFFFF"
                      size={29}
                    />
                  </View>
                  <View style={styles.newCustomerCopy}>
                    <Text style={styles.newCustomerTitle}>
                      Yangi mijozni qo'shish
                    </Text>
                    <Text style={styles.newCustomerHint}>
                      Mijoz va nasiya savdosini yaratish
                    </Text>
                  </View>
                  <View style={styles.newCustomerArrow}>
                    <SymbolView
                      name={{
                        ios: "arrow.right",
                        android: "arrow_forward",
                        web: "arrow_forward",
                      }}
                      tintColor="#1677D2"
                      size={20}
                    />
                  </View>
                </Pressable>
              )}
              {user.role === "yiguvchi" && (
                <Pressable
                  style={({ pressed }) => [
                    styles.collectorCustomersShortcut,
                    pressed && styles.collectorCustomersShortcutPressed,
                  ]}
                  onPress={() => router.push("/customers")}
                  accessibilityRole="button"
                  accessibilityLabel="Mijozlar ro'yxatini ochish"
                >
                  <View style={styles.staffShortcutIcon}>
                    <SymbolView
                      name={{
                        ios: "person.2.fill",
                        android: "groups",
                        web: "groups",
                      }}
                      tintColor="#FFFFFF"
                      size={26}
                    />
                  </View>
                  <View style={styles.staffShortcutText}>
                    <Text style={styles.staffShortcutTitle}>
                      Mijozlar ro'yxati
                    </Text>
                    <Text style={styles.staffShortcutDescription}>
                      Mijozlarni ko'rish va qidirish
                    </Text>
                  </View>
                  <SymbolView
                    name={{
                      ios: "chevron.right",
                      android: "chevron_right",
                      web: "chevron_right",
                    }}
                    tintColor="#FFFFFF"
                    size={21}
                  />
                </Pressable>
              )}
              {user.accountRole === "employee" && (
                <Pressable
                  style={styles.modeSwitch}
                  accessibilityRole="button"
                  accessibilityLabel={`Joriy rol: ${appearance.label}. Boshqa rolga o'tish`}
                  onPress={() => {
                    setError("");
                    setModePickerOpen(true);
                  }}
                >
                  <SymbolView
                    name={{
                      ios: "arrow.triangle.2.circlepath",
                      android: "swap_horiz",
                      web: "swap_horiz",
                    }}
                    tintColor="#1677D2"
                    size={20}
                  />
                  <Text style={styles.modeSwitchText}>Boshqa rolga o‘tish</Text>
                  <SymbolView
                    name={{
                      ios: "chevron.right",
                      android: "chevron_right",
                      web: "chevron_right",
                    }}
                    tintColor="#1677D2"
                    size={18}
                  />
                </Pressable>
              )}
              {user.role === "org_admin" && (
                <Pressable
                  style={({ pressed }) => [
                    styles.staffShortcut,
                    pressed && styles.staffShortcutPressed,
                  ]}
                  onPress={() => router.push("/staff")}
                  accessibilityRole="button"
                  accessibilityLabel="Xodimlar: xodim qo'shish va boshqarish"
                >
                  <View style={styles.staffShortcutIcon}>
                    <SymbolView
                      name={{
                        ios: "person.2.fill",
                        android: "groups",
                        web: "groups",
                      }}
                      tintColor="#FFFFFF"
                      size={26}
                    />
                  </View>
                  <View style={styles.staffShortcutText}>
                    <Text style={styles.staffShortcutTitle}>Xodimlar</Text>
                    <Text style={styles.staffShortcutDescription}>
                      Xodim qoʻshish va boshqarish
                    </Text>
                  </View>
                  <SymbolView
                    name={{
                      ios: "chevron.right",
                      android: "chevron_right",
                      web: "chevron_right",
                    }}
                    tintColor="#FFFFFF"
                    size={21}
                  />
                </Pressable>
              )}
              {user.role === "product_creator" && <CatalogMenu />}
              {user.role === "product_creator" && (
                <ProductCreatorStats
                  key={user.id}
                  refreshKey={dashboardRefreshKey}
                  onSessionExpired={expireCreatorSession}
                />
              )}
              {user.role === "yiguvchi" && (
                <CollectorOpenPlans
                  key={user.id}
                  userId={user.id}
                  refreshKey={dashboardRefreshKey}
                />
              )}
              {user.role === "sotuvchi" && (
                <SellerSales
                  key={user.id}
                  refreshKey={dashboardRefreshKey}
                  onSessionExpired={expireCreatorSession}
                />
              )}
              {user.role !== "product_creator" && user.role !== "sotuvchi" && (
                <DashboardStats
                  user={user}
                  refreshKey={dashboardRefreshKey}
                  collectionView={user.role === "yiguvchi" ? "today" : undefined}
                />
              )}
            </ScrollView>
            <View
              style={[
                styles.homeDock,
                { paddingBottom: Math.max(insets.bottom, 8) },
              ]}
            >
              <View style={styles.homeDockHeading}>
                <Text style={styles.homeDockTitle}>Bo‘limlar</Text>
                {homeActions.length > 4 && (
                  <Text style={styles.homeDockHint}>Yon tomonga suring →</Text>
                )}
              </View>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={[
                  styles.homeDockContent,
                  homeActions.length === 1 && styles.homeDockContentCentered,
                ]}
              >
                {user.role !== "product_creator" && (
                  <Pressable
                    style={styles.homeDockItem}
                    onPress={() => {
                      if (user.role === "sotuvchi") router.push("/statistics");
                      else
                        homeScrollRef.current?.scrollTo({
                          y: 0,
                          animated: true,
                        });
                    }}
                    accessibilityRole="button"
                    accessibilityLabel={
                      user.role === "sotuvchi"
                        ? "Statistika"
                        : "Statistika, bosh sahifa"
                    }
                    accessibilityState={{ selected: user.role !== "sotuvchi" }}
                  >
                    <View
                      style={[
                        styles.homeDockIcon,
                        user.role !== "sotuvchi" && styles.homeDockIconSelected,
                      ]}
                    >
                      <SymbolView
                        name={{
                          ios: "chart.bar.fill",
                          android: "bar_chart",
                          web: "bar_chart",
                        }}
                        tintColor={
                          user.role === "sotuvchi" ? "#1677D2" : "#FFFFFF"
                        }
                        size={22}
                      />
                    </View>
                    <Text
                      style={[
                        styles.homeDockLabel,
                        user.role !== "sotuvchi" &&
                          styles.homeDockLabelSelected,
                      ]}
                    >
                      Statistika
                    </Text>
                  </Pressable>
                )}
                {homeActions.map((action) => {
                  const creatorPlanDisabled =
                    user.role === "product_creator" &&
                    String(action.href) === "/assignments";
                  const sellerPlanDisabled =
                    user.role === "sotuvchi" &&
                    String(action.href) === "/assignments";
                  const debtCollectionDisabled =
                    (user.role === "sotuvchi" || user.role === "yiguvchi") &&
                    String(action.href) === "/sales";
                  const collectorSellerStatsDisabled =
                    user.role === "yiguvchi" &&
                    String(action.href) === "/sellers-statistics";
                  const collectorWorklistDisabled =
                    user.role === "yiguvchi" &&
                    String(action.href) === "/collections";
                  const inactive =
                    creatorPlanDisabled ||
                    sellerPlanDisabled ||
                    debtCollectionDisabled ||
                    collectorSellerStatsDisabled ||
                    collectorWorklistDisabled;
                  return (
                    <Pressable
                      key={action.title}
                      style={[
                        styles.homeDockItem,
                        inactive && styles.inactiveDockItem,
                      ]}
                      onPress={() => {
                        if (inactive) {
                          setInactiveActionNotice({
                            kind: collectorWorklistDisabled
                              ? "worklist"
                              : collectorSellerStatsDisabled
                              ? "sellerStats"
                              : debtCollectionDisabled
                                ? "sales"
                                : "plans",
                            openedAt: Date.now(),
                          });
                          return;
                        }
                        router.push(action.href);
                      }}
                      accessibilityRole="button"
                      accessibilityLabel={action.title}
                      accessibilityHint={
                        inactive ? "Bu bo'lim hali faol emas" : undefined
                      }
                    >
                      <View style={styles.homeDockIcon}>
                        <SymbolView
                          name={action.icon}
                          tintColor="#1677D2"
                          size={21}
                        />
                      </View>
                      <Text style={styles.homeDockLabel} numberOfLines={2}>
                        {action.shortTitle ?? action.title}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            </View>
          </BlurTargetView>
          {!!inactiveActionNotice && (
            <View
              style={[
                styles.inactivePlansToast,
                { bottom: insets.bottom + 110 },
              ]}
              accessibilityRole="alert"
            >
              <View style={{ flex: 1, gap: 4 }}>
                <Text style={styles.inactivePlansTitle}>
                  {inactiveActionNotice.kind === "worklist"
                    ? "Ish ro'yxati hozircha yopiq"
                    : inactiveActionNotice.kind === "sellerStats"
                    ? "Sotuvchilar statistikasi hozircha yopiq"
                    : inactiveActionNotice.kind === "sales"
                      ? "Qarzlarni undirish hozircha faol emas"
                      : "Rejalar hali faol emas"}
                </Text>
                <Text style={styles.inactivePlansText}>
                  {inactiveActionNotice.kind === "worklist"
                    ? "Yig'uvchi roli uchun bu bo'lim keyinroq ochiladi."
                    : inactiveActionNotice.kind === "sellerStats"
                    ? "Yig‘uvchi roli uchun bu statistika keyinroq ochiladi."
                    : inactiveActionNotice.kind === "sales"
                      ? `${user.role === "yiguvchi" ? "Yig'uvchi" : "Sotuvchi"} roli uchun bu bo'lim keyinroq ochiladi.`
                      : `${user.role === "product_creator" ? "Mahsulot yaratuvchi" : "Sotuvchi"} uchun bu bo'lim keyinroq ochiladi.`}
                </Text>
              </View>
              <Pressable
                onPress={() => setInactiveActionNotice(null)}
                accessibilityRole="button"
                accessibilityLabel="Xabarni yopish"
                style={{ padding: 10 }}
              >
                <Text style={styles.inactivePlansText}>×</Text>
              </Pressable>
            </View>
          )}
          {notificationsOpen && (
            <NotificationMenu
              categories={notificationCategories}
              blurTarget={blurTargetRef}
              onClose={closeNotifications}
            />
          )}
          {confirmSignOut && (
            <View style={styles.signOutOverlay} accessibilityViewIsModal>
              <BlurView
                blurTarget={blurTargetRef}
                blurMethod="dimezisBlurView"
                intensity={75}
                tint="light"
                style={StyleSheet.absoluteFill}
              />
              <Pressable
                style={styles.signOutScrim}
                onPress={() => setConfirmSignOut(false)}
                accessibilityRole="button"
                accessibilityLabel="Chiqish oynasini yopish"
              />
              <View style={styles.signOutCard}>
                <Text style={styles.signOutTitle}>
                  Akkauntdan chiqmoqchimisiz?
                </Text>
                <View style={styles.signOutActions}>
                  <Pressable
                    style={[styles.signOutAction, styles.cancelAction]}
                    onPress={() => setConfirmSignOut(false)}
                    accessibilityRole="button"
                  >
                    <Text style={styles.signOutActionText}>Yoʻq</Text>
                  </Pressable>
                  <Pressable
                    style={[styles.signOutAction, styles.confirmAction]}
                    onPress={() => void signOut()}
                    accessibilityRole="button"
                  >
                    <Text style={styles.signOutActionText}>Ha</Text>
                  </Pressable>
                </View>
              </View>
            </View>
          )}
        </View>
      </FullScreenLoading>
    );
  }

  return (
    <View style={styles.root}>
      <StatusBar style="dark" />
      <BlurTargetView ref={blurTargetRef} style={styles.contentLayer}>
        <KeyboardAvoidingView
          style={styles.contentLayer}
          behavior={Platform.OS === "ios" ? "padding" : undefined}
        >
          <ScrollView
            contentContainerStyle={[
              styles.scroll,
              { paddingTop: insets.top + 16 },
            ]}
            keyboardShouldPersistTaps="handled"
            refreshControl={
              <PullRefreshControl
                refreshing={refreshing}
                onRefresh={() => {
                  if (!loading) void refreshSession();
                }}
              />
            }
          >
            <Text style={styles.screenTitle}>
              {loginType === "phone" ? "Hisobga kirish" : "Super admin kirishi"}
            </Text>
            <Text style={styles.authDescription}>
              {loginType === "phone"
                ? ""
                : "Super admin login va parol bilan kiradi"}
            </Text>
            <View style={styles.loginField}>
              {editingLogin ? (
                <>
                  <Text style={styles.label}>
                    {loginType === "phone"
                      ? "Telefon raqami"
                      : "Super admin logini"}
                  </Text>
                  <View
                    style={[
                      styles.loginInputCard,
                      loginFocused && styles.loginInputCardFocused,
                      phoneComplete && styles.phoneInputComplete,
                    ]}
                  >
                    <View style={styles.loginInputIcon}>
                      <SymbolView
                        name={
                          loginType === "phone"
                            ? {
                                ios: "phone.fill",
                                android: "call",
                                web: "call",
                              }
                            : {
                                ios: "person.fill",
                                android: "person",
                                web: "person",
                              }
                        }
                        size={20}
                        tintColor="#1677D2"
                      />
                    </View>
                    {loginType === "phone" && (
                      <Text style={styles.phonePrefix}>+998</Text>
                    )}
                    <TextInput
                      style={styles.loginInput}
                      value={
                        loginType === "phone" ? formatPhoneInput(login) : login
                      }
                      onChangeText={(value) => {
                        setLogin(
                          loginType === "phone"
                            ? phoneInputDigits(value)
                            : value,
                        );
                        setError("");
                      }}
                      onFocus={() => setLoginFocused(true)}
                      onBlur={() => setLoginFocused(false)}
                      placeholder={
                        loginType === "phone"
                          ? "(90) 123-45-67"
                          : "Super admin loginini kiriting"
                      }
                      placeholderTextColor="#9AA6B5"
                      autoCapitalize="none"
                      autoCorrect={false}
                      keyboardType={
                        loginType === "phone" ? "number-pad" : "default"
                      }
                      autoComplete={loginType === "phone" ? "tel" : "username"}
                      textContentType={
                        loginType === "phone" ? "telephoneNumber" : "username"
                      }
                      returnKeyType="done"
                      onSubmitEditing={Keyboard.dismiss}
                      editable={!loading}
                      accessibilityLabel={
                        loginType === "phone"
                          ? "Telefon raqami"
                          : "Super admin logini"
                      }
                      underlineColorAndroid="transparent"
                    />
                  </View>
                  {loginType === "phone" && (
                    <View style={styles.phoneHintRow}>
                      <Text
                        style={[
                          styles.phoneHint,
                          phoneComplete && styles.phoneHintComplete,
                        ]}
                      >
                        {phoneComplete
                          ? "Telefon raqami kiritildi"
                          : "9 ta raqam kiriting"}
                      </Text>
                      <Text
                        style={[
                          styles.phoneHint,
                          phoneComplete && styles.phoneHintComplete,
                        ]}
                      >
                        {phoneDigits.length}/9
                      </Text>
                    </View>
                  )}
                </>
              ) : (
                <View style={styles.savedLoginCard}>
                  <View style={styles.savedLoginRow}>
                    <View style={styles.savedLoginIcon}>
                      <SymbolView
                        name={{
                          ios: "person.crop.circle.fill",
                          android: "account_circle",
                          web: "account_circle",
                        }}
                        size={28}
                        tintColor="#1677D2"
                      />
                    </View>
                    <View style={styles.savedLoginText}>
                      <Text style={styles.savedLoginLabel}>
                        {loginType === "phone"
                          ? "Saqlangan telefon raqami"
                          : "Super admin logini"}
                      </Text>
                      <Text style={styles.savedLoginName} numberOfLines={1}>
                        {loginType === "phone"
                          ? `+998 ${formatPhoneInput(login)}`
                          : login}
                      </Text>
                    </View>
                  </View>
                  {
                    <Pressable
                      onPress={() => {
                        setLogin("");
                        setPassword("");
                        setEditingLogin(true);
                        setError("");
                      }}
                      disabled={loading}
                      accessibilityRole="button"
                      accessibilityLabel={
                        loginType === "phone"
                          ? "Boshqa telefon raqami bilan kirish"
                          : "Boshqa login bilan kirish"
                      }
                      style={({ pressed }) => [
                        styles.changeLoginButton,
                        pressed && styles.changeLoginButtonPressed,
                        loading && styles.changeLoginButtonDisabled,
                      ]}
                    >
                      <Text style={styles.changeLoginText}>
                        {loginType === "phone"
                          ? "Boshqa raqam bilan kirish"
                          : "Boshqa login bilan kirish"}
                      </Text>
                      <SymbolView
                        name={{
                          ios: "chevron.right",
                          android: "chevron_right",
                          web: "chevron_right",
                        }}
                        size={18}
                        tintColor="#1677D2"
                      />
                    </Pressable>
                  }
                </View>
              )}
            </View>
            <View
              style={[
                styles.pinSection,
                !editingLogin && styles.savedLoginPinSection,
              ]}
            >
              <View style={styles.pinHeader}>
                <View style={styles.pinTitleRow}>
                  <Text style={styles.pinTitle}>Parolni kiriting</Text>
                  <Pressable
                    style={styles.pinLogoBadge}
                    disabled={loading || loginType === "super_admin"}
                    onLongPress={() => switchLoginType("super_admin")}
                    delayLongPress={3000}
                    hitSlop={10}
                    accessibilityRole="button"
                    accessibilityLabel="OsonNasiya logosi"
                  >
                    <Image
                      source={require("../../../assets/images/brand-mark.png")}
                      style={styles.pinLogo}
                      contentFit="contain"
                      accessibilityLabel="OsonNasiya logosi"
                    />
                  </Pressable>
                </View>
                <View style={styles.keyboardModes}>
                  {(
                    [
                      {
                        value: false,
                        label: "Raqamli panel",
                        icon: {
                          ios: "circle.grid.3x3",
                          android: "dialpad",
                          web: "dialpad",
                        },
                      },
                      {
                        value: true,
                        label: "Klaviatura",
                        icon: {
                          ios: "keyboard",
                          android: "keyboard",
                          web: "keyboard",
                        },
                      },
                    ] as const
                  ).map((option) => {
                    const selected = useSystemKeyboard === option.value;
                    return (
                      <Pressable
                        key={option.label}
                        onPress={() => {
                          if (selected) return;
                          Keyboard.dismiss();
                          setUseSystemKeyboard(option.value);
                        }}
                        disabled={loading}
                        accessibilityRole="radio"
                        accessibilityState={{ selected, disabled: loading }}
                        accessibilityLabel={option.label}
                        style={({ pressed }) => [
                          styles.keyboardModeButton,
                          selected && styles.keyboardModeSelected,
                          pressed && styles.keyboardModePressed,
                        ]}
                      >
                        <SymbolView
                          name={option.icon}
                          tintColor={selected ? "#1677D2" : "#7C899B"}
                          size={17}
                        />
                        <Text
                          style={[
                            styles.keyboardModeText,
                            selected && styles.keyboardModeTextSelected,
                          ]}
                        >
                          {option.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>

              {useSystemKeyboard ? (
                <TextInput
                  style={styles.systemPasswordInput}
                  autoFocus
                  value={password}
                  onChangeText={(value) => {
                    setPassword(value);
                    setError("");
                  }}
                  placeholder="Parolni kiriting"
                  placeholderTextColor="#9AA6B5"
                  secureTextEntry={!showPassword}
                  textContentType="password"
                  autoComplete="current-password"
                  returnKeyType="go"
                  onSubmitEditing={() => void signIn()}
                  autoCapitalize="none"
                  autoCorrect={false}
                  editable={!loading}
                  accessibilityLabel="Parol"
                />
              ) : (
                <View style={styles.pinEntryRow}>
                  <View
                    style={styles.pinDots}
                    accessibilityLabel={`${password.length} ta belgi kiritildi`}
                  >
                    {Array.from(
                      { length: Math.max(5, password.length) },
                      (_, index) => (
                        <View key={index} style={styles.pinSlot}>
                          {showPassword ? (
                            <Text style={styles.pinDigit}>
                              {password[index] ?? "–"}
                            </Text>
                          ) : (
                            <View
                              style={[
                                styles.pinDot,
                                index < password.length && styles.pinDotFilled,
                              ]}
                            />
                          )}
                        </View>
                      ),
                    )}
                  </View>
                  <Pressable
                    onPress={() => setShowPassword((current) => !current)}
                    accessibilityRole="button"
                    accessibilityLabel={
                      showPassword ? "Parolni yashirish" : "Parolni ko'rsatish"
                    }
                    style={styles.showPasswordButton}
                  >
                    <VisibilityIcon visible={showPassword} />
                  </Pressable>
                </View>
              )}
              {useSystemKeyboard && (
                <Pressable
                  onPress={() => setShowPassword((current) => !current)}
                  accessibilityRole="button"
                  accessibilityLabel={
                    showPassword ? "Parolni yashirish" : "Parolni ko'rsatish"
                  }
                  style={styles.showPasswordButton}
                >
                  <VisibilityIcon visible={showPassword} />
                </Pressable>
              )}
              {!!error && (
                <Text style={styles.error} accessibilityRole="alert">
                  {error}
                </Text>
              )}
            </View>
            <View style={styles.keypadSection}>
              {!useSystemKeyboard && (
                <>
                  <View style={styles.keypad}>
                    {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map(
                      (digit) => (
                        <Pressable
                          key={digit}
                          style={({ pressed }) => [
                            styles.key,
                            pressed && styles.keyPressed,
                          ]}
                          onPress={() => pressDigit(digit)}
                          disabled={loading}
                          accessibilityRole="button"
                          accessibilityLabel={digit}
                        >
                          <Text style={styles.keyText}>{digit}</Text>
                        </Pressable>
                      ),
                    )}
                    <View style={styles.keyEmpty} />
                    <Pressable
                      style={({ pressed }) => [
                        styles.key,
                        pressed && styles.keyPressed,
                      ]}
                      onPress={() => pressDigit("0")}
                      disabled={loading}
                      accessibilityRole="button"
                      accessibilityLabel="0"
                    >
                      <Text style={styles.keyText}>0</Text>
                    </Pressable>
                    <Pressable
                      style={({ pressed }) => [
                        styles.key,
                        pressed && styles.keyPressed,
                      ]}
                      onPress={deleteDigit}
                      disabled={loading || password.length === 0}
                      accessibilityRole="button"
                      accessibilityLabel="Oxirgi raqamni o'chirish"
                    >
                      <Text style={styles.deleteKeyText}>⌫</Text>
                    </Pressable>
                  </View>
                </>
              )}
              <Pressable
                style={[styles.button, loading && styles.buttonDisabled]}
                onPress={signIn}
                disabled={loading}
                accessibilityRole="button"
              >
                <Text style={styles.buttonText}>
                  {loading ? "Kirilmoqda..." : "Kirish"}
                </Text>
              </Pressable>
              <Text style={styles.help}>
                Parolni unutdingizmi? Tizim administratoriga murojaat qiling.
              </Text>
              {loginType === "super_admin" && (
                <Pressable
                  disabled={loading}
                  onPress={() => switchLoginType("phone")}
                  accessibilityRole="button"
                  style={styles.accountTypeSwitch}
                >
                  <Text style={styles.changeLoginText}>
                    Telefon raqami bilan kirish
                  </Text>
                </Pressable>
              )}
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </BlurTargetView>
      {(loading || refreshing) && (
        <View style={styles.loadingOverlay} accessibilityViewIsModal>
          <BlurView
            blurTarget={blurTargetRef}
            blurMethod="dimezisBlurView"
            intensity={75}
            tint="light"
            style={StyleSheet.absoluteFill}
          />
          <View style={styles.loadingScrim} />
          <View
            style={styles.loadingCard}
            accessibilityRole="progressbar"
            accessibilityLabel={refreshing ? "Yangilanmoqda" : "Kirilmoqda"}
          >
            <LoadingMark size={118} />
            <Text style={styles.loadingTitle}>
              {refreshing ? "Yangilanmoqda…" : "Kirilmoqda..."}
            </Text>
            <Text style={styles.loadingHint}>Iltimos, kuting</Text>
          </View>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  inactiveDockItem: { opacity: 0.4 },
  inactivePlansToast: {
    position: "absolute",
    left: 20,
    right: 20,
    maxWidth: 520,
    alignSelf: "center",
    borderRadius: 15,
    padding: 16,
    backgroundColor: "#FFF5E7",
    borderWidth: 1,
    borderColor: "#F4D8AA",
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    zIndex: 20,
    elevation: 10,
  },
  inactivePlansTitle: { color: "#8C5B21", fontSize: 14, fontWeight: "700" },
  inactivePlansText: { color: "#A17C4F", fontSize: 12, lineHeight: 18 },
  root: { flex: 1, backgroundColor: "#F7F8FC" },
  contentLayer: { flex: 1 },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#F6F8FB",
  },
  loadingText: { color: "#627184", fontSize: 15, marginTop: 8 },
  scroll: {
    flexGrow: 1,
    paddingHorizontal: 24,
    paddingTop: 36,
    paddingBottom: 28,
  },
  screenTitle: {
    color: "#172536",
    fontSize: 16,
    fontWeight: "700",
    textAlign: "center",
  },
  authDescription: {
    color: "#627184",
    fontSize: 13,
    textAlign: "center",
    lineHeight: 20,
    marginTop: 8,
  },
  accountTypeSwitch: {
    minHeight: 48,
    alignItems: "center",
    justifyContent: "center",
    borderTopWidth: 1,
    borderTopColor: "#E1E9F2",
    marginTop: 12,
  },
  loginField: {
    width: "90%",
    maxWidth: 300,
    alignSelf: "center",
    marginTop: 32,
  },
  savedLoginCard: {
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#E1E9F2",
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingTop: 13,
    paddingBottom: 11,
  },
  savedLoginRow: {
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    gap: 11,
  },
  savedLoginIcon: {
    width: 42,
    height: 42,
    borderRadius: 13,
    backgroundColor: "#EAF4FF",
    alignItems: "center",
    justifyContent: "center",
  },
  savedLoginText: { flex: 1 },
  savedLoginLabel: {
    color: "#718197",
    fontSize: 12,
    fontWeight: "600",
    marginBottom: 3,
  },
  savedLoginName: { color: "#172536", fontSize: 17, fontWeight: "800" },
  changeLoginButton: {
    minHeight: 45,
    borderTopWidth: 1,
    borderTopColor: "#E8EDF3",
    marginTop: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  changeLoginButtonPressed: { opacity: 0.65 },
  changeLoginButtonDisabled: { opacity: 0.45 },
  changeLoginText: { color: "#1677D2", fontSize: 13, fontWeight: "700" },
  pinSection: { alignItems: "center", marginTop: 32 },
  savedLoginPinSection: { marginTop: 44 },
  pinHeader: { width: "100%", maxWidth: 340, alignItems: "center", gap: 14 },
  pinTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
  },
  pinTitle: { color: "#172536", fontSize: 17, fontWeight: "800" },
  pinLogoBadge: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: "#EAF4FF",
    alignItems: "center",
    justifyContent: "center",
  },
  pinLogo: { width: 21, height: 21 },
  pinSubtitle: {
    color: "#8793A3",
    fontSize: 12,
    textAlign: "center",
    marginTop: 5,
  },
  pinEntryRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    marginTop: 19,
  },
  pinDots: {
    minHeight: 32,
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
    maxWidth: 280,
  },
  pinSlot: {
    width: 20,
    height: 30,
    alignItems: "center",
    justifyContent: "center",
  },
  pinDigit: { color: "#1677D2", fontSize: 20, fontWeight: "500" },
  pinDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    borderWidth: 1.5,
    borderColor: "#ECA65F",
  },
  pinDotFilled: { backgroundColor: "#E87520", borderColor: "#E87520" },
  systemPasswordInput: {
    width: "100%",
    maxWidth: 320,
    height: 50,
    marginTop: 16,
    paddingHorizontal: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#D7DFE8",
    backgroundColor: "#FFFFFF",
    color: "#172536",
    fontSize: 16,
  },
  showPasswordButton: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
    marginLeft: 7,
  },
  eyeIcon: {
    width: 24,
    height: 20,
    alignItems: "center",
    justifyContent: "center",
  },
  eyeOutline: {
    width: 23,
    height: 14,
    borderWidth: 2,
    borderColor: "#1677D2",
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  eyePupil: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: "#1677D2",
  },
  eyeSlash: {
    position: "absolute",
    width: 27,
    height: 2,
    backgroundColor: "#1677D2",
    transform: [{ rotate: "-38deg" }],
  },
  brand: {
    color: "#183B66",
    fontSize: 21,
    fontWeight: "800",
  },
  label: { color: "#172536", fontSize: 14, fontWeight: "700", marginBottom: 8 },
  keyboardModes: {
    width: 272,
    maxWidth: "100%",
    flexDirection: "row",
    padding: 3,
    gap: 3,
    borderRadius: 13,
    backgroundColor: "#E9EDF3",
  },
  keyboardModeButton: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    minHeight: 44,
    paddingVertical: 8,
    paddingHorizontal: 7,
    backgroundColor: "transparent",
    borderWidth: 1,
    borderColor: "transparent",
    borderRadius: 10,
  },
  keyboardModeSelected: { backgroundColor: "#FFFFFF", borderColor: "#D8E2ED" },
  keyboardModePressed: { opacity: 0.65 },
  keyboardModeText: {
    color: "#7C899B",
    fontSize: 12,
    fontWeight: "600",
    flexShrink: 1,
  },
  keyboardModeTextSelected: { color: "#1677D2", fontWeight: "700" },
  loginInputCard: {
    minHeight: 58,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    borderWidth: 1,
    borderColor: "#E1E9F2",
    borderRadius: 16,
    backgroundColor: "#FFFFFF",
    paddingHorizontal: 12,
  },
  loginInputCardFocused: {
    borderColor: "#1677D2",
    backgroundColor: "#FDFEFF",
  },
  phoneInputComplete: { borderColor: "#188064", backgroundColor: "#FBFEFC" },
  phonePrefix: { color: "#33465C", fontSize: 16, fontWeight: "600" },
  phoneHintRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 8,
    marginTop: 8,
    paddingHorizontal: 2,
  },
  phoneHint: { color: "#8793A3", fontSize: 12 },
  phoneHintComplete: { color: "#188064" },
  loginInputIcon: {
    width: 36,
    height: 36,
    borderRadius: 11,
    backgroundColor: "#EAF4FF",
    alignItems: "center",
    justifyContent: "center",
  },
  loginInput: {
    flex: 1,
    minWidth: 0,
    height: 54,
    paddingHorizontal: 0,
    color: "#172536",
    fontSize: 16,
  },
  keypadSection: {
    width: "100%",
    maxWidth: 340,
    alignSelf: "center",
    marginTop: "auto",
    paddingTop: 38,
  },
  keypad: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    rowGap: 10,
  },
  key: {
    width: "30%",
    height: 58,
    borderRadius: 30,
    alignItems: "center",
    justifyContent: "center",
  },
  keyEmpty: { width: "30%", height: 58 },
  keyPressed: { backgroundColor: "#EAF0F7" },
  keyText: { color: "#172536", fontSize: 26, fontWeight: "600" },
  deleteKeyText: { color: "#172536", fontSize: 26 },
  error: {
    color: "#C3333D",
    fontSize: 13,
    lineHeight: 19,
    textAlign: "center",
    marginTop: 8,
  },
  button: {
    height: 52,
    borderRadius: 12,
    backgroundColor: "#1677D2",
    alignItems: "center",
    justifyContent: "center",
    marginTop: 18,
  },
  buttonDisabled: { opacity: 0.7 },
  buttonText: { color: "#FFFFFF", fontSize: 16, fontWeight: "700" },
  loadingOverlay: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: "center",
    justifyContent: "center",
    zIndex: 10,
  },
  loadingScrim: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: "rgba(246, 248, 251, 0.34)",
  },
  loadingCard: {
    width: "78%",
    maxWidth: 320,
    alignItems: "center",
    backgroundColor: "#FFFFFF",
    borderRadius: 24,
    paddingVertical: 30,
    paddingHorizontal: 20,
    shadowColor: "#263A52",
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.16,
    shadowRadius: 24,
    elevation: 10,
  },
  loadingTitle: {
    color: "#172536",
    fontSize: 23,
    fontWeight: "800",
    marginTop: 8,
  },
  loadingHint: { color: "#627184", fontSize: 14, marginTop: 6 },
  help: {
    color: "#627184",
    fontSize: 13,
    lineHeight: 20,
    textAlign: "center",
    marginTop: 14,
  },
  home: { flex: 1, backgroundColor: "#F6F8FB" },
  homeContent: { paddingHorizontal: 20, paddingTop: 18, paddingBottom: 28 },
  stickyHomeHeader: {
    backgroundColor: "#F6F8FB",
    paddingHorizontal: 20,
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: "#E5EAF1",
    zIndex: 2,
  },
  homeHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  brandRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  brandLogo: { width: 34, height: 34 },
  headerActions: { flexDirection: "row", alignItems: "center", gap: 10 },
  callIconButton: {
    width: 46,
    height: 46,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#E8F2FF",
    borderWidth: 1,
    borderColor: "#D2E6FF",
  },
  callBadge: {
    position: "absolute",
    top: -7,
    right: -7,
    minWidth: 21,
    height: 21,
    paddingHorizontal: 4,
    borderRadius: 11,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#E23B48",
    borderWidth: 2,
    borderColor: "#F6F8FB",
  },
  callBadgeText: { color: "#FFFFFF", fontSize: 10, fontWeight: "800" },
  productNotificationBadge: {
    top: undefined,
    bottom: -7,
    backgroundColor: "#7654B5",
  },
  regionNotificationBadge: {
    top: undefined,
    right: undefined,
    bottom: -7,
    left: -7,
    backgroundColor: "#188064",
  },
  customerNotificationBadge: {
    right: undefined,
    left: -7,
    backgroundColor: "#B9681B",
  },
  signOutIconButton: {
    width: 46,
    height: 46,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#FFF1F2",
    borderWidth: 1,
    borderColor: "#F7C9CE",
  },
  signOutIconButtonPressed: {
    backgroundColor: "#FCE1E4",
    transform: [{ scale: 0.96 }],
  },
  signOutOverlay: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: "center",
    justifyContent: "center",
    zIndex: 10,
  },
  signOutScrim: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: "rgba(23, 37, 54, 0.18)",
  },
  signOutCard: {
    width: "84%",
    maxWidth: 340,
    padding: 24,
    borderRadius: 22,
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    shadowColor: "#263A52",
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.16,
    shadowRadius: 24,
    elevation: 10,
  },
  signOutTitle: {
    color: "#172536",
    fontSize: 20,
    fontWeight: "800",
    textAlign: "center",
    marginBottom: 24,
  },
  signOutActions: { width: "100%", flexDirection: "row", gap: 12 },
  signOutAction: {
    flex: 1,
    minHeight: 48,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  cancelAction: { backgroundColor: "#1677D2" },
  confirmAction: { backgroundColor: "#D33B45" },
  signOutActionText: { color: "#FFFFFF", fontSize: 16, fontWeight: "700" },
  homeIntro: {
    marginBottom: 20,
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
  },
  roleIcon: {
    width: 54,
    height: 54,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
  },
  modeSwitch: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    minHeight: 46,
    paddingHorizontal: 14,
    paddingVertical: 12,
    backgroundColor: "#E9F3FF",
    borderRadius: 12,
    marginBottom: 18,
  },
  newCustomerShortcut: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    minHeight: 108,
    padding: 18,
    borderRadius: 20,
    backgroundColor: "#1677D2",
    marginBottom: 16,
    borderWidth: 1,
    borderColor: "#126BC1",
  },
  newCustomerShortcutPressed: { backgroundColor: "#1265B5" },
  newCustomerIcon: {
    width: 52,
    height: 52,
    borderRadius: 16,
    backgroundColor: "rgba(255,255,255,0.16)",
    alignItems: "center",
    justifyContent: "center",
  },
  newCustomerCopy: { flex: 1, minWidth: 0, gap: 6 },
  newCustomerTitle: {
    color: "#FFFFFF",
    fontSize: 22,
    lineHeight: 28,
    fontWeight: "800",
  },
  newCustomerHint: { color: "#E1EFFF", fontSize: 12, lineHeight: 18 },
  newCustomerArrow: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
  },
  modeSwitchText: {
    flex: 1,
    color: "#1677D2",
    fontSize: 14,
    fontWeight: "700",
  },
  avatarImage: {
    width: 54,
    height: 54,
    borderRadius: 17,
    backgroundColor: "#E8F2FF",
  },
  homeIntroText: { flex: 1 },
  homeGreeting: { color: "#172536", fontSize: 21, fontWeight: "800" },
  homeRole: { color: "#627184", fontSize: 14, marginTop: 6 },
  currentRoleBadge: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    maxWidth: "100%",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 9,
    marginTop: 8,
  },
  currentRoleText: {
    color: "#172536",
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "600",
    flexShrink: 1,
  },
  staffShortcut: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 16,
    minHeight: 88,
    borderRadius: 18,
    backgroundColor: "#1677D2",
    marginBottom: 24,
  },
  staffShortcutPressed: { backgroundColor: "#1265B5" },
  collectorCustomersShortcut: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 16,
    minHeight: 88,
    borderRadius: 18,
    backgroundColor: "#188064",
    marginBottom: 24,
  },
  collectorCustomersShortcutPressed: { backgroundColor: "#126B54" },
  staffShortcutIcon: {
    width: 46,
    height: 46,
    borderRadius: 14,
    backgroundColor: "rgba(255,255,255,0.16)",
    alignItems: "center",
    justifyContent: "center",
  },
  staffShortcutText: { flex: 1 },
  staffShortcutTitle: { color: "#FFFFFF", fontSize: 19, fontWeight: "800" },
  staffShortcutDescription: {
    color: "#E1EFFF",
    fontSize: 13,
    lineHeight: 19,
    marginTop: 4,
  },
  homeDock: {
    backgroundColor: "#FFFFFF",
    borderTopWidth: 1,
    borderTopColor: "#E5EAF1",
    shadowColor: "#172536",
    shadowOffset: { width: 0, height: -3 },
    shadowOpacity: 0.07,
    shadowRadius: 10,
    elevation: 8,
  },
  homeDockHeading: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    paddingTop: 9,
  },
  homeDockTitle: { color: "#172536", fontSize: 12, fontWeight: "800" },
  homeDockHint: { color: "#627184", fontSize: 11 },
  homeDockContent: {
    paddingHorizontal: 12,
    paddingTop: 8,
    paddingBottom: 5,
    gap: 5,
    alignItems: "flex-start",
  },
  homeDockContentCentered: { flexGrow: 1, justifyContent: "center" },
  homeDockItem: {
    width: 76,
    minHeight: 74,
    alignItems: "center",
    justifyContent: "flex-start",
  },
  homeDockIcon: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: "#EAF4FF",
    alignItems: "center",
    justifyContent: "center",
  },
  homeDockIconSelected: { backgroundColor: "#1677D2" },
  homeDockLabel: {
    color: "#627184",
    fontSize: 10,
    fontWeight: "700",
    textAlign: "center",
    marginTop: 5,
    lineHeight: 13,
  },
  homeDockLabelSelected: { color: "#1677D2" },
});
