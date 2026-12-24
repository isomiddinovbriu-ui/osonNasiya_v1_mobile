import { router, useFocusEffect, type Href } from "expo-router";
import { SymbolView } from "expo-symbols";
import { useCallback, useRef, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { formatUzDate } from "./DateFilterField";
import FullScreenLoading from "./FullScreenLoading";
import NotificationSwitcher from "./NotificationSwitcher";
import { PullRefreshControl } from "./PullRefresh";
import { apiRequest } from "./api";
import { assignmentLabels } from "./assignments";
import { formatDate } from "./customers";
import { getStoredToken } from "./session";
type Notification = {
  id: string;
  assignmentId: string;
  type: string;
  date: string;
  actorName: string | null;
  createdAt: string;
  is_read: boolean;
};
export default function AssignmentNotificationsPage() {
  const insets = useSafeAreaInsets();
  const [items, setItems] = useState<Notification[]>([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [unread, setUnread] = useState(0);
  const [onlyUnread, setOnlyUnread] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [confirmAll, setConfirmAll] = useState(false);
  const acting = useRef(false);
  const load = useCallback(
    async (refresh = false) => {
      setLoading(true);
      setRefreshing(refresh);
      setError("");
      try {
        const token = await getStoredToken();
        if (!token) {
          router.replace("/");
          return;
        }
        const result = await apiRequest<{
          notifications: Notification[];
          total: number;
          unreadCount: number;
        }>(
          `/notifications/assignments?page=${page}&limit=20${onlyUnread ? "&is_read=false" : ""}`,
          { headers: { Authorization: `Bearer ${token}` } },
        );
        setItems(result.notifications);
        setTotal(result.total);
        setUnread(result.unreadCount);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Xabarlar yuklanmadi.");
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [page, onlyUnread],
  );
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );
  async function read(item?: Notification) {
    if (acting.current || loading) return;
    acting.current = true;
    setBusy(true);
    try {
      const token = await getStoredToken();
      if (!token) {
        router.replace("/");
        return;
      }
      await apiRequest(
        `/notifications/assignments/${item ? `${item.id}/read` : "read-all"}`,
        { method: "PATCH", headers: { Authorization: `Bearer ${token}` } },
      );
      setConfirmAll(false);
      if (item)
        router.push(
          `/assignments?id=${encodeURIComponent(item.assignmentId)}` as Href,
        );
      else await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Xabar belgilanmadi.");
    } finally {
      acting.current = false;
      setBusy(false);
    }
  }
  return (
    <FullScreenLoading
      active={busy || loading}
      message={refreshing ? "Yangilanmoqda..." : "Yuklanmoqda..."}
    >
      <View style={styles.screen}>
        <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
          <Pressable
            style={styles.touch}
            onPress={() => router.back()}
            accessibilityRole="button"
          >
            <Text style={styles.link}>‹ Orqaga</Text>
          </Pressable>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Pressable
              style={styles.refresh}
              onPress={() => void load(true)}
              disabled={busy || loading}
              accessibilityRole="button"
              accessibilityLabel="Yangilash"
            >
              <SymbolView
                name={{
                  ios: "arrow.clockwise",
                  android: "refresh",
                  web: "refresh",
                }}
                size={20}
                tintColor="#1677D2"
              />
            </Pressable>
            <NotificationSwitcher exclude="assignments" />
          </View>
        </View>
        <ScrollView
          alwaysBounceVertical
          refreshControl={
            <PullRefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                if (!loading && !acting.current) void load(true);
              }}
            />
          }
          contentContainerStyle={[
            styles.content,
            { paddingBottom: insets.bottom + 30 },
          ]}
        >
          <Text style={styles.eyebrow}>BILDIRISHNOMALAR</Text>
          <Text style={styles.title}>Reja yangiliklari</Text>
          <Text style={styles.hint}>
            Biriktirilgan rejalar va ish jarayonidagi yangiliklar.
          </Text>
          <View style={styles.summary}>
            <View style={{ flex: 1, gap: 4 }}>
              <Text style={styles.number}>{unread}</Text>
              <Text style={styles.hint}>o'qilmagan xabar</Text>
            </View>
            <Pressable
              style={[styles.readAll, unread === 0 && { opacity: 0.4 }]}
              disabled={busy || loading || unread === 0}
              onPress={() => setConfirmAll(true)}
              accessibilityRole="button"
            >
              <Text style={styles.link}>Hammasini o'qildi qilish</Text>
            </Pressable>
          </View>
          {confirmAll && (
            <View style={styles.card}>
              <Text style={styles.cardTitle}>
                Barcha xabarlar o'qildi qilinsinmi?
              </Text>
              <Text style={styles.hint}>
                Faqat joriy rolingizdagi xabarlar belgilanadi.
              </Text>
              <View style={styles.row}>
                <Pressable
                  style={styles.touch}
                  onPress={() => setConfirmAll(false)}
                >
                  <Text style={styles.link}>Bekor qilish</Text>
                </Pressable>
                <Pressable
                  style={styles.confirm}
                  disabled={busy}
                  onPress={() => void read()}
                >
                  <Text style={styles.white}>Tasdiqlash</Text>
                </Pressable>
              </View>
            </View>
          )}
          <View style={styles.tabs}>
            {[
              [false, "Barchasi"],
              [true, "O'qilmagan"],
            ].map(([value, label]) => (
              <Pressable
                key={String(value)}
                style={[styles.tab, onlyUnread === value && styles.activeTab]}
                onPress={() => {
                  setPage(1);
                  setOnlyUnread(Boolean(value));
                }}
                accessibilityRole="radio"
                accessibilityState={{ selected: onlyUnread === value }}
              >
                <Text
                  style={[
                    styles.tabText,
                    onlyUnread === value && styles.activeText,
                  ]}
                >
                  {label}
                </Text>
              </Pressable>
            ))}
          </View>
          <Text style={styles.caption}>
            O'qilganlik har bir rolingiz uchun alohida saqlanadi.
          </Text>
          {!!error && (
            <View style={styles.card}>
              <Text style={styles.error} accessibilityRole="alert">
                {error}
              </Text>
              <Pressable onPress={() => void load()}>
                <Text style={styles.link}>Qayta urinish</Text>
              </Pressable>
            </View>
          )}
          {items.map((item) => (
            <Pressable
              key={item.id}
              disabled={busy || loading}
              onPress={() => void read(item)}
              style={[styles.card, !item.is_read && styles.unreadCard]}
              accessibilityRole="button"
            >
              <View style={styles.row}>
                <View style={styles.icon}>
                  <SymbolView
                    name={{
                      ios: "calendar",
                      android: "event_note",
                      web: "event_note",
                    }}
                    size={22}
                    tintColor="#1677D2"
                  />
                </View>
                <Text style={[styles.cardTitle, { flex: 1 }]}>
                  {assignmentLabels[item.type] || "Reja yangilandi"}
                </Text>
                {!item.is_read && <View style={styles.dot} />}
              </View>
              <View style={styles.meta}>
                <Text style={styles.caption}>Reja sanasi</Text>
                <Text style={styles.value}>{formatUzDate(item.date)}</Text>
              </View>
              <View style={styles.meta}>
                <Text style={styles.caption}>Amalni bajargan</Text>
                <Text style={styles.value}>{item.actorName || "Tizim"}</Text>
              </View>
              <Text style={styles.caption}>{formatDate(item.createdAt)}</Text>
              <View style={styles.footer}>
                <Text style={styles.link}>Rejani ko'rish</Text>
                <Text style={styles.link}>›</Text>
              </View>
            </Pressable>
          ))}
          {!items.length && !loading && !error && (
            <View style={styles.empty}>
              <View style={styles.emptyIcon}>
                <SymbolView
                  name={{
                    ios: "bell",
                    android: "notifications_none",
                    web: "notifications_none",
                  }}
                  size={32}
                  tintColor="#95A6BA"
                />
              </View>
              <Text style={styles.cardTitle}>
                {onlyUnread ? "O'qilmagan xabar yo'q" : "Hozircha xabar yo'q"}
              </Text>
              <Text style={styles.emptyHint}>
                Rejalardagi yangiliklar shu yerda ko'rinadi.
              </Text>
            </View>
          )}
          {total > 20 && (
            <View style={styles.meta}>
              <Pressable
                disabled={page <= 1}
                style={styles.touch}
                onPress={() => setPage((p) => p - 1)}
              >
                <Text style={styles.link}>‹ Oldingi</Text>
              </Pressable>
              <Text style={styles.caption}>
                {page} / {Math.ceil(total / 20)}
              </Text>
              <Pressable
                disabled={page * 20 >= total}
                style={styles.touch}
                onPress={() => setPage((p) => p + 1)}
              >
                <Text style={styles.link}>Keyingi ›</Text>
              </Pressable>
            </View>
          )}
        </ScrollView>
      </View>
    </FullScreenLoading>
  );
}
const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#F6F8FB" },
  header: {
    paddingHorizontal: 20,
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: "#E8EEF5",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  touch: { minHeight: 44, justifyContent: "center", paddingHorizontal: 6 },
  refresh: {
    width: 40,
    height: 40,
    borderRadius: 13,
    backgroundColor: "#EAF4FF",
    alignItems: "center",
    justifyContent: "center",
  },
  content: { padding: 20, gap: 15, flexGrow: 1 },
  eyebrow: {
    color: "#1677D2",
    fontSize: 10,
    letterSpacing: 1.5,
    fontWeight: "800",
  },
  title: { color: "#172536", fontSize: 26, fontWeight: "800" },
  hint: { color: "#7A899C", fontSize: 12, lineHeight: 20 },
  summary: {
    padding: 16,
    borderRadius: 16,
    backgroundColor: "#EAF4FF",
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  number: { color: "#1677D2", fontSize: 28, fontWeight: "800" },
  readAll: {
    maxWidth: "58%",
    borderWidth: 1,
    borderColor: "#CCE1F7",
    borderRadius: 12,
    backgroundColor: "white",
    padding: 13,
  },
  link: { color: "#1677D2", fontSize: 12, fontWeight: "700" },
  tabs: {
    flexDirection: "row",
    backgroundColor: "#EAF0F6",
    padding: 4,
    borderRadius: 13,
  },
  tab: {
    flex: 1,
    minHeight: 42,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  activeTab: { backgroundColor: "white" },
  tabText: { color: "#8492A5", fontSize: 12, fontWeight: "600" },
  activeText: { color: "#1677D2" },
  caption: { color: "#8A99AC", fontSize: 11, lineHeight: 18 },
  card: {
    padding: 16,
    gap: 12,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#E3EAF2",
    backgroundColor: "white",
  },
  unreadCard: { borderColor: "#BDD9F5" },
  cardTitle: {
    color: "#34445A",
    fontSize: 16,
    fontWeight: "700",
    lineHeight: 23,
  },
  row: { flexDirection: "row", alignItems: "center", gap: 10 },
  icon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: "#EAF4FF",
    alignItems: "center",
    justifyContent: "center",
  },
  dot: { width: 8, height: 8, backgroundColor: "#1677D2", borderRadius: 4 },
  meta: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  value: {
    flex: 1,
    textAlign: "right",
    color: "#617289",
    fontSize: 12,
    fontWeight: "600",
  },
  footer: {
    borderTopWidth: 1,
    borderTopColor: "#EEF2F7",
    paddingTop: 12,
    flexDirection: "row",
    justifyContent: "space-between",
  },
  empty: {
    padding: 30,
    borderWidth: 1,
    borderColor: "#E8EDF4",
    borderRadius: 18,
    backgroundColor: "white",
    alignItems: "center",
    gap: 12,
  },
  emptyIcon: {
    width: 66,
    height: 66,
    borderRadius: 22,
    backgroundColor: "#F1F5F9",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 4,
  },
  emptyHint: {
    color: "#8A99AC",
    fontSize: 12,
    textAlign: "center",
    lineHeight: 20,
  },
  error: { color: "#C3333D", fontSize: 13 },
  confirm: {
    flex: 1,
    padding: 13,
    alignItems: "center",
    borderRadius: 10,
    backgroundColor: "#1677D2",
  },
  white: { color: "white", fontWeight: "700" },
});
