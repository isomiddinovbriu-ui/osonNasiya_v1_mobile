import { router, useFocusEffect, type Href } from "expo-router";
import { SymbolView } from "expo-symbols";
import { useCallback, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { getProductNotifications } from "./productNotifications";
import { getRegionNotifications } from "./regionNotifications";
import { getCustomerNotifications } from "./customerNotifications";
import { apiRequest, getAuthSession } from "./api";
import { getStoredToken } from "./session";

type Kind = "products" | "regions" | "customers" | "assignments" | "payments";
const shortcuts = [
  { kind: "payments", title: "Yangi to‘lovlar", hint: "Qabul qilingan pullar va hudud tushumi", href: "/notifications/payments", color: "#16804A", background: "#E6F6EC", icon: { ios: "banknote", android: "payments", web: "payments" } },
  { kind: "assignments", title: "Reja yangiliklari", hint: "Biriktirilgan rejalar va ish natijalari", href: "/notifications/assignments", color: "#2369B5", background: "#EAF4FF", icon: { ios: "calendar", android: "event_note", web: "event_note" } },
  { kind: "customers", title: "Mijoz yangiliklari", hint: "Mijozlar haqidagi xabarlar", href: "/notifications/customers", color: "#B9681B", background: "#FFF0DE", icon: { ios: "person.fill", android: "person", web: "person" } },
  { kind: "products", title: "Mahsulot yangiliklari", hint: "Mahsulotlar haqidagi xabarlar", href: "/notifications/products", color: "#7654B5", background: "#F0EAFC", icon: { ios: "shippingbox.fill", android: "inventory_2", web: "inventory_2" } },
  { kind: "regions", title: "Hudud yangiliklari", hint: "Hududlar haqidagi xabarlar", href: "/notifications/regions", color: "#188064", background: "#E3F5EE", icon: { ios: "map.fill", android: "map", web: "map" } },
] as const;

export default function NotificationShortcuts({ exclude, only, refreshKey = 0 }: { exclude?: Kind; only?: Kind; refreshKey?: number }) {
  const [counts, setCounts] = useState<Record<Kind, number | null>>({ products: null, regions: null, customers: null, assignments: null, payments: null });
  const [isBoss, setIsBoss] = useState(false);
  useFocusEffect(useCallback(() => {
    void refreshKey;
    let active = true;
    void (async () => {
      try {
        const token = await getStoredToken();
        if (!token) return;
        const session = await getAuthSession({ headers: { Authorization: `Bearer ${token}` } });
        const boss = session.user.role === "org_admin";
        if (active) setIsBoss(boss);
        const [products, regions, customers, assignments, payments] = await Promise.allSettled([
          exclude !== "products" && (!only || only === "products") ? getProductNotifications(token, { limit: 1 }) : Promise.resolve(null),
          exclude !== "regions" && (!only || only === "regions") ? getRegionNotifications(token, { limit: 1 }) : Promise.resolve(null),
          exclude !== "customers" && (!only || only === "customers") ? getCustomerNotifications(token, { limit: 1 }) : Promise.resolve(null),
          exclude !== "assignments" && (!only || only === "assignments") ? apiRequest<{ unreadCount: number }>("/notifications/assignments?limit=1", { headers: { Authorization: `Bearer ${token}` } }) : Promise.resolve(null),
          boss && exclude !== "payments" && (!only || only === "payments") ? apiRequest<{ unreadCount: number }>("/notifications/payments?limit=1", { headers: { Authorization: `Bearer ${token}` } }) : Promise.resolve(null),
        ]);
        if (active) setCounts({ payments: payments.status === "fulfilled" ? payments.value?.unreadCount ?? null : null, assignments: assignments.status === "fulfilled" ? assignments.value?.unreadCount ?? null : null, products: products.status === "fulfilled" ? products.value?.unreadCount ?? null : null, regions: regions.status === "fulfilled" ? regions.value?.unreadCount ?? null : null, customers: customers.status === "fulfilled" ? customers.value?.unreadCount ?? null : null });
      } catch {
        if (active) setCounts({ products: null, regions: null, customers: null, assignments: null, payments: null });
      }
    })();
    return () => { active = false; };
  }, [exclude, only, refreshKey]));

  return <View style={styles.list}>{shortcuts.filter((item) => item.kind !== exclude && (!only || item.kind === only) && (item.kind !== "payments" || isBoss)).map((item) => {
    const count = counts[item.kind];
    return <Pressable key={item.kind} onPress={() => router.push(item.href as Href)} style={({ pressed }) => [styles.card, pressed && styles.pressed]} accessibilityRole="button" accessibilityLabel={`${item.title}${count !== null ? `, ${count} ta o‘qilmagan` : ""}`}>
      <View style={[styles.icon, { backgroundColor: item.background }]}><SymbolView name={item.icon} tintColor={item.color} size={23} /></View>
      <View style={styles.copy}><Text style={styles.title}>{item.title}</Text><Text style={styles.hint}>{count ? `${count} ta o‘qilmagan xabar` : item.hint}</Text></View>
      {!!count && <Text style={[styles.count, { backgroundColor: item.color }]}>{count > 99 ? "99+" : count}</Text>}
      <SymbolView name={{ ios: "chevron.right", android: "chevron_right", web: "chevron_right" }} tintColor="#9AA6B5" size={18} />
    </Pressable>;
  })}</View>;
}

const styles = StyleSheet.create({
  list: { gap: 12 },
  card: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 78, padding: 14, borderWidth: 1, borderColor: "#E4EAF1", backgroundColor: "#FFFFFF", borderRadius: 16 },
  pressed: { opacity: 0.7 },
  icon: { width: 44, height: 44, borderRadius: 13, alignItems: "center", justifyContent: "center" },
  copy: { flex: 1, minWidth: 0, gap: 4 },
  title: { color: "#172536", fontSize: 14, lineHeight: 20, fontWeight: "700" },
  hint: { color: "#7C899B", fontSize: 12, lineHeight: 18 },
  count: { color: "#FFFFFF", minWidth: 24, textAlign: "center", paddingHorizontal: 7, paddingVertical: 4, borderRadius: 8, fontSize: 12, fontWeight: "700", overflow: "hidden" },
});
