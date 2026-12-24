import { router, useFocusEffect, type Href } from "expo-router";
import { SymbolView } from "expo-symbols";
import { useCallback, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { apiRequest, getAuthSession, type UserRole } from "./api";
import { getCustomerNotifications } from "./customerNotifications";
import { getMonthlyPaymentNotifications } from "./monthlyPaymentNotifications";
import { getProductNotifications } from "./productNotifications";
import { getRegionNotifications } from "./regionNotifications";
import { getStoredToken } from "./session";

export type NotificationKind =
  | "products"
  | "regions"
  | "customers"
  | "assignments"
  | "payments"
  | "monthly";
type Kind = NotificationKind;
const shortcuts = [
  {
    kind: "monthly",
    title: "Oylik to'lovlar",
    hint: "Muddati kelgan to'lov eslatmalari",
    href: "/monthly-payments",
    color: "#C45644",
    background: "#FFF0EC",
    icon: { ios: "calendar", android: "event", web: "event" },
  },
  {
    kind: "payments",
    title: "Yangi to'lovlar",
    hint: "Qabul qilingan pullar va hudud tushumi",
    href: "/notifications/payments",
    color: "#16804A",
    background: "#E6F6EC",
    icon: { ios: "banknote", android: "payments", web: "payments" },
  },
  {
    kind: "assignments",
    title: "Reja yangiliklari",
    hint: "Biriktirilgan rejalar va ish natijalari",
    href: "/notifications/assignments",
    color: "#2369B5",
    background: "#EAF4FF",
    icon: { ios: "calendar", android: "event_note", web: "event_note" },
  },
  {
    kind: "customers",
    title: "Mijoz yangiliklari",
    hint: "Mijozlar haqidagi xabarlar",
    href: "/notifications/customers",
    color: "#B9681B",
    background: "#FFF0DE",
    icon: { ios: "person.fill", android: "person", web: "person" },
  },
  {
    kind: "products",
    title: "Mahsulot yangiliklari",
    hint: "Mahsulotlar haqidagi xabarlar",
    href: "/notifications/products",
    color: "#7654B5",
    background: "#F0EAFC",
    icon: {
      ios: "shippingbox.fill",
      android: "inventory_2",
      web: "inventory_2",
    },
  },
  {
    kind: "regions",
    title: "Hudud yangiliklari",
    hint: "Hududlar haqidagi xabarlar",
    href: "/notifications/regions",
    color: "#188064",
    background: "#E3F5EE",
    icon: { ios: "map.fill", android: "map", web: "map" },
  },
] as const;

export default function NotificationShortcuts({
  exclude,
  only,
  refreshKey = 0,
  onNavigate,
}: {
  exclude?: Kind;
  only?: Kind;
  refreshKey?: number;
  onNavigate?: (href: string) => void;
}) {
  const [counts, setCounts] = useState<Record<Kind, number | null>>({
    products: null,
    regions: null,
    customers: null,
    assignments: null,
    payments: null,
    monthly: null,
  });
  const [role, setRole] = useState<UserRole | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  useFocusEffect(
    useCallback(() => {
      void refreshKey;
      void attempt;
      let active = true;
      setRole(null);
      setLoading(true);
      setError("");
      void (async () => {
        try {
          const token = await getStoredToken();
          if (!token) return;
          const session = await getAuthSession({
            headers: { Authorization: `Bearer ${token}` },
          });
          if (!active) return;
          const boss = session.user.role === "org_admin";
          const canSeeWorkUpdates = session.user.role !== "product_creator";
          setRole(session.user.role);
          const [products, regions, customers, assignments, payments, monthly] =
            await Promise.allSettled([
              exclude !== "products" && (!only || only === "products")
                ? getProductNotifications(token, { limit: 1 })
                : Promise.resolve(null),
              canSeeWorkUpdates &&
              exclude !== "regions" &&
              (!only || only === "regions")
                ? getRegionNotifications(token, { limit: 1 })
                : Promise.resolve(null),
              exclude !== "customers" && (!only || only === "customers")
                ? getCustomerNotifications(token, { limit: 1 })
                : Promise.resolve(null),
              canSeeWorkUpdates &&
              exclude !== "assignments" &&
              (!only || only === "assignments")
                ? apiRequest<{ unreadCount: number }>(
                    "/notifications/assignments?limit=1",
                    { headers: { Authorization: `Bearer ${token}` } },
                  )
                : Promise.resolve(null),
              boss && exclude !== "payments" && (!only || only === "payments")
                ? apiRequest<{ unreadCount: number }>(
                    "/notifications/payments?limit=1",
                    { headers: { Authorization: `Bearer ${token}` } },
                  )
                : Promise.resolve(null),
              canSeeWorkUpdates &&
              exclude !== "monthly" &&
              (!only || only === "monthly")
                ? getMonthlyPaymentNotifications(token, {
                    status: "all",
                    page: 1,
                    limit: 1,
                  })
                : Promise.resolve(null),
            ]);
          if (active)
            setCounts({
              monthly:
                monthly.status === "fulfilled" && monthly.value
                  ? monthly.value.counts.due + monthly.value.counts.partial
                  : null,
              payments:
                payments.status === "fulfilled"
                  ? (payments.value?.unreadCount ?? null)
                  : null,
              assignments:
                assignments.status === "fulfilled"
                  ? (assignments.value?.unreadCount ?? null)
                  : null,
              products:
                products.status === "fulfilled"
                  ? (products.value?.unreadCount ?? null)
                  : null,
              regions:
                regions.status === "fulfilled"
                  ? (regions.value?.unreadCount ?? null)
                  : null,
              customers:
                customers.status === "fulfilled"
                  ? (customers.value?.unreadCount ?? null)
                  : null,
            });
        } catch (cause) {
          if (active)
            setError(
              cause instanceof Error
                ? cause.message
                : "Bildirishnomalar yuklanmadi.",
            );
        } finally {
          if (active) setLoading(false);
        }
      })();
      return () => {
        active = false;
      };
    }, [exclude, only, refreshKey, attempt]),
  );

  if (error)
    return (
      <View style={styles.list}>
        <Text style={styles.hint}>{error}</Text>
        <Pressable
          style={styles.retry}
          onPress={() => setAttempt((value) => value + 1)}
          accessibilityRole="button"
        >
          <Text style={styles.title}>Qayta urinish</Text>
        </Pressable>
      </View>
    );
  return (
    <View style={styles.list}>
      {loading && <Text style={styles.hint}>Bo'limlar yuklanmoqda...</Text>}
      {shortcuts
        .filter(
          (item) =>
            role !== null &&
            item.kind !== exclude &&
            (!only || item.kind === only) &&
            (item.kind !== "payments" || role === "org_admin") &&
            (role !== "product_creator" ||
              (item.kind !== "assignments" &&
                item.kind !== "regions" &&
                item.kind !== "monthly")),
        )
        .map((item) => {
          const count = counts[item.kind];
          return (
            <Pressable
              key={item.kind}
              onPress={() =>
                onNavigate
                  ? onNavigate(item.href)
                  : router.push(item.href as Href)
              }
              style={({ pressed }) => [styles.card, pressed && styles.pressed]}
              accessibilityRole="button"
              accessibilityLabel={`${item.title}${count !== null ? `, ${count} ta o'qilmagan` : ""}`}
            >
              <View style={[styles.icon, { backgroundColor: item.background }]}>
                <SymbolView name={item.icon} tintColor={item.color} size={23} />
              </View>
              <View style={styles.copy}>
                <Text style={styles.title}>{item.title}</Text>
                <Text style={styles.hint}>
                  {count ? `${count} ta o'qilmagan xabar` : item.hint}
                </Text>
              </View>
              {!!count && (
                <Text style={[styles.count, { backgroundColor: item.color }]}>
                  {count > 99 ? "99+" : count}
                </Text>
              )}
              <SymbolView
                name={{
                  ios: "chevron.right",
                  android: "chevron_right",
                  web: "chevron_right",
                }}
                tintColor="#9AA6B5"
                size={18}
              />
            </Pressable>
          );
        })}
    </View>
  );
}

const styles = StyleSheet.create({
  retry: { minHeight: 44, justifyContent: "center", alignSelf: "flex-start" },
  list: { gap: 12 },
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 78,
    padding: 14,
    borderWidth: 1,
    borderColor: "#E4EAF1",
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
  },
  pressed: { opacity: 0.7 },
  icon: {
    width: 44,
    height: 44,
    borderRadius: 13,
    alignItems: "center",
    justifyContent: "center",
  },
  copy: { flex: 1, minWidth: 0, gap: 4 },
  title: { color: "#172536", fontSize: 14, lineHeight: 20, fontWeight: "700" },
  hint: { color: "#7C899B", fontSize: 12, lineHeight: 18 },
  count: {
    color: "#FFFFFF",
    minWidth: 24,
    textAlign: "center",
    paddingHorizontal: 7,
    paddingVertical: 4,
    borderRadius: 8,
    fontSize: 12,
    fontWeight: "700",
    overflow: "hidden",
  },
});
