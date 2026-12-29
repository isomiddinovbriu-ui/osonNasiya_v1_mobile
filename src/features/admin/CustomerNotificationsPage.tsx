import { router, useFocusEffect } from "expo-router";
import { SymbolView } from "expo-symbols";
import { useCallback, useRef, useState } from "react";
import { FlatList, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ApiError, getAuthSession, type UserRole } from "./api";
import {
    canOpenCustomerNotification,
    customerChangedFieldLabels,
    customerNotificationMessage,
    getCustomerNotifications,
    markAllCustomerNotificationsRead,
    markCustomerNotificationRead,
    openCustomerNotification,
    type CustomerNotification,
    type CustomerNotificationsResponse,
} from "./customerNotifications";
import { formatDate } from "./customers";
import FullScreenLoading from "./FullScreenLoading";
import LoadingMark from "./LoadingMark";
import { formatMoneyWithUnits } from "./money";
import NotificationSwitcher from "./NotificationSwitcher";
import { PullRefreshControl } from "./PullRefresh";
import { deleteStoredToken, getStoredToken } from "./session";

type Filter = "all" | "unread" | "read";
const roleNames: Record<UserRole, string> = {
  org_admin: "Boshliq",
  super_admin: "Super admin",
  employee: "Xodim",
  sotuvchi: "Sotuvchi",
  yiguvchi: "Yig'uvchi",
  product_creator: "Mahsulot yaratuvchi",
};
const eventNames: Record<CustomerNotification["type"], string> = {
  "customer.created": "Mijoz yaratildi",
  "customer.updated": "Mijoz ma'lumotlari o'zgartirildi",
  "customer.terms_updated": "Narx yoki muddat o'zgartirildi",
};
const filters: { value: Filter; label: string }[] = [
  { value: "all", label: "Barchasi" },
  { value: "unread", label: "O'qilmagan" },
  { value: "read", label: "O'qilgan" },
];

export default function CustomerNotificationsPage() {
  const insets = useSafeAreaInsets();
  const [filter, setFilter] = useState<Filter>("unread");
  const [page, setPage] = useState(1);
  const [refreshKey, setRefreshKey] = useState(0);
  const [result, setResult] = useState<CustomerNotificationsResponse | null>(
    null,
  );
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);
  const [actionMessage, setActionMessage] = useState(
    "O'qildi deb belgilanmoqda…",
  );
  const [error, setError] = useState("");
  const actionInFlight = useRef(false);
  const [canSeeCustomer, setCanSeeCustomer] = useState(false);
  const [recipientRole, setRecipientRole] = useState<UserRole | null>(null);

  const handleError = useCallback(async (cause: unknown) => {
    if (cause instanceof ApiError && cause.status === 401) {
      await deleteStoredToken();
      router.replace("/");
    } else {
      setError(
        cause instanceof Error
          ? cause.message
          : "Bildirishnomalarni yuklab bo'lmadi.",
      );
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void refreshKey;
      let active = true;
      setLoading(true);
      setError("");
      void (async () => {
        try {
          const token = await getStoredToken();
          if (!token) {
            router.replace("/");
            return;
          }
          const session = await getAuthSession({
            headers: { Authorization: `Bearer ${token}` },
          });
          if (
            session.user.accountRole !== "org_admin" &&
            !(
              session.user.accountRole === "employee" && session.user.activeMode
            )
          ) {
            router.replace("/");
            return;
          }
          const data = await getCustomerNotifications(token, {
            page,
            limit: 20,
            is_read: filter === "all" ? undefined : filter === "read",
          });
          if (!active) return;
          const lastPage = Math.max(1, Math.ceil(data.total / data.limit));
          if (page > lastPage) {
            setPage(lastPage);
            return;
          }
          setResult(data);
          setCanSeeCustomer(canOpenCustomerNotification(session.user.role));
          setRecipientRole(session.user.role);
        } catch (cause) {
          if (active) await handleError(cause);
        } finally {
          if (active) {
            setLoading(false);
            setRefreshing(false);
          }
        }
      })();
      return () => {
        active = false;
      };
    }, [filter, page, refreshKey, handleError]),
  );

  function refresh() {
    if (actionInFlight.current || loading || refreshing) return;
    setRefreshing(true);
    setRefreshKey((current) => current + 1);
  }

  async function runAction(
    action: (token: string) => Promise<void>,
    message = "O'qildi deb belgilanmoqda…",
  ) {
    if (actionInFlight.current) return;
    actionInFlight.current = true;
    setActionBusy(true);
    setActionMessage(message);
    setError("");
    try {
      const token = await getStoredToken();
      if (!token) {
        router.replace("/");
        return;
      }
      await action(token);
    } catch (cause) {
      await handleError(cause);
    } finally {
      actionInFlight.current = false;
      setActionBusy(false);
    }
  }

  function markRead(item: CustomerNotification) {
    if (item.is_read) return;
    void runAction(async (token) => {
      await markCustomerNotificationRead(token, item.id);
      setRefreshing(true);
      setRefreshKey((current) => current + 1);
    });
  }

  function openCustomer(item: CustomerNotification) {
    void runAction(async (token) => {
      const customerNumber = await openCustomerNotification(token, item);
      router.push({
        pathname: "/customers/detail",
        params: { mijoz_id: String(customerNumber) },
      });
    }, "Mijoz ochilmoqda…");
  }

  function readAll() {
    void runAction(async (token) => {
      await markAllCustomerNotificationsRead(token);
      setRefreshing(true);
      setPage(1);
      setRefreshKey((current) => current + 1);
    }, "Barchasi o'qildi deb belgilanmoqda…");
  }

  const totalPages = result
    ? Math.max(1, Math.ceil(result.total / result.limit))
    : 1;
  const busy = loading || refreshing || actionBusy;

  return (
    <FullScreenLoading
      active={refreshing || actionBusy}
      message={actionBusy ? actionMessage : "Yangilanmoqda…"}
    >
      <View style={styles.screen}>
        <View style={[styles.header, { paddingTop: insets.top + 6 }]}>
          <View style={styles.headerRow}>
            <Pressable
              onPress={() =>
                router.canGoBack() ? router.back() : router.replace("/")
              }
              style={styles.back}
              accessibilityRole="button"
            >
              <Text style={styles.link}>‹ Orqaga</Text>
            </Pressable>
            <NotificationSwitcher exclude="customers" />
          </View>
          <Text style={styles.title}>Mijoz yangiliklari</Text>
          <Text style={styles.subtitle}>
            {recipientRole ? `${roleNames[recipientRole]} · ` : ""}
            {result?.unreadCount ?? 0} ta o'qilmagan bildirishnoma
          </Text>
        </View>
        <FlatList
          data={loading || error ? [] : (result?.notifications ?? [])}
          keyExtractor={(item) => item.id}
          contentContainerStyle={[
            styles.content,
            { paddingBottom: insets.bottom + 24 },
          ]}
          refreshControl={
            <PullRefreshControl refreshing={refreshing} onRefresh={refresh} />
          }
          ItemSeparatorComponent={() => <View style={styles.separator} />}
          ListHeaderComponent={
            <View style={styles.listHeader}>
              <Text style={styles.muted}>
                O'qildi belgisi faqat joriy rolingizga tegishli.
              </Text>
              <View style={styles.filters}>
                {filters.map((option) => (
                  <Pressable
                    key={option.value}
                    disabled={actionBusy}
                    onPress={() => {
                      setFilter(option.value);
                      setPage(1);
                    }}
                    style={[
                      styles.filter,
                      filter === option.value && styles.filterSelected,
                    ]}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: filter === option.value }}
                  >
                    <Text
                      style={[
                        styles.filterText,
                        filter === option.value && styles.filterTextSelected,
                      ]}
                    >
                      {option.label}
                    </Text>
                  </Pressable>
                ))}
              </View>
              <View style={styles.summaryRow}>
                <Text style={styles.muted}>Jami: {result?.total ?? 0}</Text>
                <Pressable
                  onPress={readAll}
                  disabled={busy || !result?.unreadCount}
                  style={styles.readAll}
                  accessibilityRole="button"
                >
                  <Text
                    style={[
                      styles.link,
                      (busy || !result?.unreadCount) && styles.disabled,
                    ]}
                  >
                    Barchasini o'qildi qilish
                  </Text>
                </Pressable>
              </View>
              {!!error && (
                <View style={styles.errorCard}>
                  <Text style={styles.error} accessibilityRole="alert">
                    {error}
                  </Text>
                  <Pressable
                    onPress={() => setRefreshKey((current) => current + 1)}
                    style={styles.back}
                    accessibilityRole="button"
                  >
                    <Text style={styles.link}>Qayta urinish</Text>
                  </Pressable>
                </View>
              )}
            </View>
          }
          renderItem={({ item }) => (
            <View style={[styles.card, !item.is_read && styles.unreadCard]}>
              <View style={styles.cardTop}>
                <View style={styles.customerIcon}>
                  <SymbolView
                    name={{
                      ios: "person.fill",
                      android: "person",
                      web: "person",
                    }}
                    tintColor="#B9681B"
                    size={21}
                  />
                </View>
                <View style={styles.customerHeading}>
                  <Text style={styles.customerName}>
                    {item.customerName || `Mijoz #${item.mijoz_id}`}
                  </Text>
                  <Text style={styles.date}>Mijoz #{item.mijoz_id}</Text>
                </View>
                {!item.is_read && <View style={styles.unreadDot} />}
              </View>
              <Text style={styles.eventLabel}>{eventNames[item.type]}</Text>
              <Text style={styles.body}>
                {customerNotificationMessage(item)}
              </Text>
              <View style={styles.snapshot}>
                <Text style={styles.fieldLabel}>Xabardagi ma'lumotlar</Text>
                {!!item.phoneNumber && (
                  <Text style={styles.body}>Telefon: {item.phoneNumber}</Text>
                )}
                {!!item.productName && (
                  <Text style={styles.body}>Mahsulot: {item.productName}</Text>
                )}
                {item.totalPrice !== null && (
                  <Text style={styles.body}>
                    Narx: {formatMoneyWithUnits(item.totalPrice, true) ?? "—"}
                  </Text>
                )}
                {item.termMonths !== null && (
                  <Text style={styles.body}>Muddat: {item.termMonths} oy</Text>
                )}
              </View>
              {customerChangedFieldLabels(item.changedFields).length > 0 && (
                <View style={styles.changedFields}>
                  <Text style={styles.fieldLabel}>O'zgargan maydonlar</Text>
                  <View style={styles.fieldChips}>
                    {customerChangedFieldLabels(item.changedFields).map(
                      (label) => (
                        <Text key={label} style={styles.fieldChip}>
                          {label}
                        </Text>
                      ),
                    )}
                  </View>
                </View>
              )}
              <Text style={styles.date}>
                {roleNames[item.actorRole] || item.actorRole} ·{" "}
                {formatDate(item.createdAt)}
              </Text>
              <View style={styles.cardActions}>
                <Pressable
                  onPress={() => markRead(item)}
                  disabled={actionBusy || item.is_read}
                  style={styles.readButton}
                  accessibilityRole="button"
                  accessibilityLabel={`Mijoz #${item.mijoz_id}: ${item.is_read ? "o'qilgan" : "o'qildi deb belgilash"}`}
                >
                  <Text style={[styles.link, item.is_read && styles.disabled]}>
                    {item.is_read ? "O'qilgan" : "O'qildi deb belgilash"}
                  </Text>
                </Pressable>
                {canSeeCustomer && (
                  <Pressable
                    onPress={() => openCustomer(item)}
                    disabled={actionBusy}
                    style={styles.readButton}
                    accessibilityRole="button"
                  >
                    <Text style={styles.link}>Mijozni ko'rish ›</Text>
                  </Pressable>
                )}
              </View>
            </View>
          )}
          ListEmptyComponent={
            loading ? (
              <View style={styles.empty}>
                <LoadingMark size={72} />
                <Text style={styles.muted}>Yuklanmoqda…</Text>
              </View>
            ) : !error ? (
              <View style={styles.empty}>
                <SymbolView
                  name={{
                    ios: "bell.slash",
                    android: "notifications_off",
                    web: "notifications_off",
                  }}
                  tintColor="#9AA6B5"
                  size={40}
                />
                <Text style={styles.emptyTitle}>Bildirishnoma yo'q</Text>
                <Text style={styles.emptyText}>
                  {filter === "unread"
                    ? "Barcha bildirishnomalar o'qilgan."
                    : filter === "read"
                      ? "Hali o'qilgan bildirishnoma yo'q."
                      : "Yangi mijozlar haqidagi xabarlar shu yerda chiqadi."}
                </Text>
              </View>
            ) : null
          }
          ListFooterComponent={
            !loading && !error && totalPages > 1 ? (
              <View style={styles.pagination}>
                <Pressable
                  disabled={page <= 1 || busy}
                  style={styles.back}
                  onPress={() => setPage((current) => current - 1)}
                  accessibilityRole="button"
                >
                  <Text style={[styles.link, page <= 1 && styles.disabled]}>
                    ‹ Oldingi
                  </Text>
                </Pressable>
                <Text style={styles.muted}>
                  {page} / {totalPages}
                </Text>
                <Pressable
                  disabled={page >= totalPages || busy}
                  style={styles.back}
                  onPress={() => setPage((current) => current + 1)}
                  accessibilityRole="button"
                >
                  <Text
                    style={[styles.link, page >= totalPages && styles.disabled]}
                  >
                    Keyingi ›
                  </Text>
                </Pressable>
              </View>
            ) : null
          }
        />
      </View>
    </FullScreenLoading>
  );
}

const styles = StyleSheet.create({
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  screen: { flex: 1, backgroundColor: "#F6F8FB" },
  header: {
    paddingHorizontal: 18,
    paddingBottom: 18,
    backgroundColor: "#FFFFFF",
    borderBottomWidth: 1,
    borderBottomColor: "#E8EDF4",
  },
  back: { minHeight: 44, justifyContent: "center", alignSelf: "flex-start" },
  title: { color: "#172536", fontSize: 26, fontWeight: "800" },
  subtitle: { color: "#627184", fontSize: 14, marginTop: 7 },
  content: { padding: 18, maxWidth: 640, width: "100%", alignSelf: "center" },
  listHeader: { gap: 14, marginBottom: 14 },
  link: { color: "#1677D2", fontSize: 14, fontWeight: "700" },
  filters: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  filter: {
    paddingHorizontal: 13,
    paddingVertical: 12,
    borderRadius: 11,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#DFE6EF",
  },
  filterSelected: { backgroundColor: "#1677D2", borderColor: "#1677D2" },
  filterText: { color: "#627184", fontSize: 13, fontWeight: "600" },
  filterTextSelected: { color: "#FFFFFF" },
  summaryRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: 8,
  },
  readAll: { minHeight: 44, justifyContent: "center" },
  muted: { color: "#627184", fontSize: 13 },
  separator: { height: 12 },
  card: {
    padding: 16,
    gap: 12,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#E4EAF1",
    backgroundColor: "#FFFFFF",
  },
  unreadCard: { backgroundColor: "#FFFAF2", borderColor: "#F3DEC2" },
  eventLabel: { color: "#B9681B", fontSize: 12, fontWeight: "700" },
  cardActions: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    gap: 10,
    borderTopWidth: 1,
    borderTopColor: "#E5EBF2",
    paddingTop: 6,
  },
  readButton: { minHeight: 44, justifyContent: "center" },
  customerHeading: { flex: 1, gap: 4 },
  snapshot: {
    backgroundColor: "#F7F8FB",
    padding: 12,
    borderRadius: 11,
    gap: 6,
  },
  changedFields: { gap: 8 },
  fieldLabel: { color: "#627184", fontSize: 12, fontWeight: "600" },
  fieldChips: { flexDirection: "row", flexWrap: "wrap", gap: 7 },
  fieldChip: {
    color: "#8F4E12",
    backgroundColor: "#FFF0DE",
    fontSize: 12,
    lineHeight: 18,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 8,
    overflow: "hidden",
  },
  cardTop: { flexDirection: "row", gap: 10, alignItems: "center" },
  customerIcon: {
    width: 38,
    height: 38,
    borderRadius: 11,
    backgroundColor: "#FFF0DE",
    alignItems: "center",
    justifyContent: "center",
  },
  customerName: {
    color: "#172536",
    fontSize: 16,
    lineHeight: 23,
    fontWeight: "700",
  },
  unreadDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: "#B9681B",
  },
  body: { color: "#46586D", fontSize: 14, lineHeight: 22 },
  date: { color: "#7C899B", fontSize: 12 },
  empty: { alignItems: "center", paddingVertical: 42, gap: 14 },
  emptyTitle: { color: "#172536", fontSize: 18, fontWeight: "700" },
  emptyText: {
    color: "#627184",
    fontSize: 14,
    lineHeight: 22,
    textAlign: "center",
    maxWidth: 280,
  },
  errorCard: { backgroundColor: "#FFF1F1", borderRadius: 12, padding: 14 },
  error: { color: "#C3333D", fontSize: 14, lineHeight: 22 },
  pagination: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginTop: 20,
  },
  disabled: { opacity: 0.5 },
});
