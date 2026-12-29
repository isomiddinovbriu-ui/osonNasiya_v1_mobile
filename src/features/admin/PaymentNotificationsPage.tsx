import {
    router,
    useFocusEffect,
    useLocalSearchParams,
    type Href,
} from "expo-router";
import { SymbolView } from "expo-symbols";
import { useCallback, useRef, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ApiError, apiRequest, getAuthSession } from "./api";
import { formatDate, formatMoney } from "./customers";
import { tashkentToday, validPlanDate } from "./dailyPlans";
import DateFilterField, { formatUzDate } from "./DateFilterField";
import FullScreenLoading from "./FullScreenLoading";
import NotificationSwitcher from "./NotificationSwitcher";
import {
    getPaymentNotifications,
    getRegionPayments,
    markPaymentNotificationRead,
    type PaymentNotification,
    type ReceivedPayment,
} from "./paymentNotifications";
import { PullRefreshControl } from "./PullRefresh";
import RegionSearchPicker from "./RegionSearchPicker";
import { getStoredToken } from "./session";
const methods: Record<string, string> = {
  cash: "Naqd",
  transfer: "O'tkazma",
  card: "Bank kartasi",
  payment_app: "To'lov ilovasi",
};
const roles: Record<string, string> = {
  org_admin: "Boshliq",
  sotuvchi: "Sotuvchi",
  yiguvchi: "Yig'uvchi",
  product_creator: "Mahsulot yaratuvchi",
};
export default function PaymentNotificationsPage({
  regionPayments = false,
}: {
  regionPayments?: boolean;
}) {
  const params = useLocalSearchParams<{ regionId?: string; date?: string }>();
  const insets = useSafeAreaInsets();
  const [regions, setRegions] = useState<{ id: string; name: string }[]>([]);
  const [region, setRegion] = useState(params.regionId ?? "");
  const [date, setDate] = useState(
    params.date ?? (regionPayments ? tashkentToday() : ""),
  );
  const [query, setQuery] = useState({
    region: params.regionId ?? "",
    date: params.date ?? (regionPayments ? tashkentToday() : ""),
    read: "unread",
  });
  const [page, setPage] = useState(1);
  const [items, setItems] = useState<PaymentNotification[]>([]);
  const [payments, setPayments] = useState<ReceivedPayment[]>([]);
  const [total, setTotal] = useState(0);
  const [amount, setAmount] = useState(0);
  const [unread, setUnread] = useState(0);
  const [regionName, setRegionName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [confirmAll, setConfirmAll] = useState(false);
  const [authorized, setAuthorized] = useState(false);
  const version = useRef(0);
  const acting = useRef(false);
  const [refreshing, setRefreshing] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const load = useCallback(
    async (refresh = false) => {
      const request = ++version.current;
      setBusy(true);
      setRefreshing(refresh);
      setError("");
      if (!refresh) {
        setAuthorized(false);
        setItems([]);
        setPayments([]);
        setTotal(0);
        setAmount(0);
      }
      try {
        const token = await getStoredToken();
        if (!token) {
          router.replace("/");
          return;
        }
        const headers = { Authorization: `Bearer ${token}` };
        const session = await getAuthSession({ headers });
        if (
          !(
            session.user.role === "org_admin" ||
            (regionPayments && session.user.role === "super_admin")
          )
        )
          throw new Error("Bu bo'limni ko'rish uchun ruxsat yo'q.");
        if (request !== version.current) return;
        setAuthorized(true);
        const list = await apiRequest<{
          regions: { id: string; name: string }[];
        }>("/regions", { headers });
        if (request !== version.current) return;
        setRegions(list.regions);
        if (regionPayments) {
          if (!query.region) {
            setRegionName("");
            return;
          }
          const result = await getRegionPayments(
            token,
            query.region,
            query.date,
            page,
          );
          if (request !== version.current) return;
          setPayments(result.payments);
          setAmount(result.totalAmount);
          setRegionName(result.regionName);
          setTotal(result.total);
        } else {
          const result = await getPaymentNotifications(token, {
            page,
            regionId: query.region,
            date: query.date,
            ...(query.read === "all" ? {} : { is_read: query.read === "read" }),
          });
          if (request !== version.current) return;
          setItems(result.notifications);
          setTotal(result.total);
          setUnread(result.unreadCount);
        }
        setAuthorized(true);
      } catch (e) {
        if (request === version.current) {
          if (e instanceof ApiError && e.status === 401) router.replace("/");
          else
            setError(e instanceof Error ? e.message : "Ma'lumot yuklanmadi.");
        }
      } finally {
        if (request === version.current) {
          setBusy(false);
          setRefreshing(false);
        }
      }
    },
    [regionPayments, query, page],
  );
  useFocusEffect(
    useCallback(() => {
      void load();
      return () => {
        version.current += 1;
      };
    }, [load]),
  );
  async function read(item?: PaymentNotification) {
    if (acting.current || busy) return;
    acting.current = true;
    setBusy(true);
    setError("");
    try {
      const token = await getStoredToken();
      if (!token) {
        router.replace("/");
        return;
      }
      await markPaymentNotificationRead(token, item?.id);
      setConfirmAll(false);
      if (item) {
        setItems((a) =>
          a.map((n) => (n.id === item.id ? { ...n, is_read: true } : n)),
        );
        router.push(
          `/notifications/region-payments?regionId=${encodeURIComponent(item.regionId)}&date=${encodeURIComponent(item.date)}` as Href,
        );
      } else {
        setNotice("Barcha hudud va sanalardagi xabarlar o'qildi qilindi.");
        await load();
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Xabar belgilanmadi.");
    } finally {
      acting.current = false;
      setBusy(false);
    }
  }
  const button = (label: string, action: () => void) => (
    <Pressable
      style={styles.button}
      onPress={action}
      disabled={busy}
      accessibilityRole="button"
    >
      <Text style={styles.blue}>{label}</Text>
    </Pressable>
  );
  return (
    <FullScreenLoading
      active={busy}
      message={refreshing ? "Yangilanmoqda..." : "Yuklanmoqda..."}
    >
      <View style={styles.screen}>
        <View
          style={[
            styles.topRow,
            styles.fixedHeader,
            { paddingTop: insets.top + 8 },
          ]}
        >
          {button("‹ Orqaga", () => router.back())}
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Pressable
              style={styles.refreshButton}
              disabled={busy}
              onPress={() => void load(true)}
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
            {!regionPayments && <NotificationSwitcher exclude="payments" />}
          </View>
        </View>
        <ScrollView
          style={styles.screen}
          alwaysBounceVertical
          refreshControl={
            <PullRefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                if (!busy && !acting.current) void load(true);
              }}
            />
          }
          contentContainerStyle={{
            flexGrow: 1,
            padding: 20,
            paddingTop: 18,
            paddingBottom: insets.bottom + 30,
            gap: 14,
          }}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.intro}>
            <Text style={styles.eyebrow}>
              {regionPayments ? "KUNLIK HISOBOT" : "BILDIRISHNOMALAR"}
            </Text>
            <Text style={styles.pageTitle}>
              {regionPayments ? "Hududdagi kunlik tushum" : "Yangi to'lovlar"}
            </Text>
            <Text style={styles.muted}>
              {regionPayments
                ? "Tanlangan kunda qabul qilingan pullar."
                : "Kim, qaysi mijozdan va qancha pul qabul qilganini kuzating."}
            </Text>
          </View>
          {!!error && (
            <Text style={styles.error} accessibilityRole="alert">
              {error}
            </Text>
          )}
          {!!notice && <Text>{notice}</Text>}
          {authorized && (
            <>
              {!regionPayments && (
                <View style={styles.summary}>
                  <View>
                    <Text style={styles.summaryNumber}>{unread}</Text>
                    <Text style={styles.muted}>o'qilmagan xabar</Text>
                  </View>
                  <Pressable
                    disabled={busy || unread === 0}
                    accessibilityRole="button"
                    style={styles.readAll}
                    onPress={() => setConfirmAll(true)}
                  >
                    <Text style={styles.blue}>Hammasini o'qildi qilish</Text>
                  </Pressable>
                </View>
              )}
              {confirmAll && (
                <View style={styles.card}>
                  <Text style={styles.muted}>
                    Barcha hudud va sanalardagi xabarlar o'qildi deb
                    belgilanadi.
                  </Text>
                  <Pressable
                    style={styles.primaryButton}
                    disabled={busy}
                    onPress={() => void read()}
                  >
                    <Text style={styles.white}>Tasdiqlash</Text>
                  </Pressable>
                  {button("Bekor qilish", () => setConfirmAll(false))}
                </View>
              )}
              <View style={styles.card}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ expanded: filtersOpen }}
                  style={styles.topRow}
                  onPress={() => {
                    setRegion(query.region);
                    setDate(query.date);
                    setFiltersOpen((v) => !v);
                  }}
                >
                  <View style={styles.filterCopy}>
                    <Text style={styles.filterTitle}>Hudud va sana</Text>
                    <Text style={styles.muted}>
                      {[
                        query.region
                          ? regions.find((r) => r.id === query.region)?.name ||
                            "Tanlangan hudud"
                          : "Barcha hududlar",
                        query.date
                          ? formatUzDate(query.date)
                          : "Barcha sanalar",
                      ].join(" · ")}
                    </Text>
                  </View>
                  <SymbolView
                    name={{
                      ios: "slider.horizontal.3",
                      android: "tune",
                      web: "tune",
                    }}
                    tintColor="#60758D"
                    size={22}
                  />
                </Pressable>
                {filtersOpen && (
                  <>
                    <Text style={styles.fieldLabel}>Hududni tanlang</Text>
                    <RegionSearchPicker
                      regions={regions}
                      value={region}
                      onChange={setRegion}
                      allowAll={!regionPayments}
                    />
                    <DateFilterField
                      label="To'lov qabul qilingan sana"
                      value={date}
                      onChange={setDate}
                      todayKey={tashkentToday()}
                      modal
                    />
                    <Pressable
                      accessibilityRole="button"
                      style={styles.primaryButton}
                      onPress={() => {
                        if (
                          (date && !validPlanDate(date)) ||
                          (regionPayments && (!date || !region))
                        ) {
                          setError("Hudud va sanani to'g'ri tanlang.");
                          return;
                        }
                        setPage(1);
                        setQuery((q) => ({ ...q, region, date }));
                        setFiltersOpen(false);
                      }}
                    >
                      <Text style={styles.white}>Natijalarni ko'rsatish</Text>
                    </Pressable>
                    {!regionPayments && (
                      <Pressable
                        accessibilityRole="button"
                        disabled={busy}
                        style={[styles.primaryButton, styles.clearFilters]}
                        onPress={() => {
                          setRegion("");
                          setDate("");
                          setPage(1);
                          setQuery((q) => ({ ...q, region: "", date: "" }));
                          setFiltersOpen(false);
                        }}
                      >
                        <Text style={styles.white}>Filtrlarni tozalash</Text>
                      </Pressable>
                    )}
                  </>
                )}
              </View>
              {!regionPayments && (
                <View style={styles.tabs}>
                  {[
                    ["all", "Barchasi"],
                    ["unread", "O'qilmagan"],
                    ["read", "O'qilgan"],
                  ].map(([value, label]) => (
                    <Pressable
                      key={value}
                      style={[
                        styles.tab,
                        query.read === value && styles.activeTab,
                      ]}
                      accessibilityRole="radio"
                      accessibilityState={{ selected: query.read === value }}
                      onPress={() => {
                        setPage(1);
                        setQuery((q) => ({ ...q, read: value }));
                      }}
                    >
                      <Text
                        style={[
                          styles.tabText,
                          query.read === value && styles.activeTabText,
                        ]}
                      >
                        {label}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              )}
              {regionPayments ? (
                <>
                  {query.region ? (
                    <View style={styles.receiptSummary}>
                      <View style={styles.topRow}>
                        <View style={styles.regionIcon}>
                          <SymbolView
                            name={{
                              ios: "map",
                              android: "location_on",
                              web: "location_on",
                            }}
                            size={22}
                            tintColor="#188064"
                          />
                        </View>
                        <View style={styles.filterCopy}>
                          <Text style={styles.customerName}>
                            {regionName || "Tanlangan hudud"}
                          </Text>
                          <Text style={styles.muted}>
                            {formatUzDate(query.date)}
                          </Text>
                        </View>
                      </View>
                      <View style={styles.totalPanel}>
                        <Text style={styles.totalLabel}>
                          SHU KUNGI JAMI TUSHUM
                        </Text>
                        <Text style={styles.totalAmount}>
                          {formatMoney(amount)}
                        </Text>
                      </View>
                      <View style={styles.receiptCount}>
                        <Text style={styles.countNumber}>{total}</Text>
                        <Text style={styles.muted}>ta faol to'lov</Text>
                      </View>
                      <Text style={styles.summaryHint}>
                        Jami summaga bekor qilingan to'lovlar kirmaydi.
                      </Text>
                    </View>
                  ) : (
                    <View style={styles.empty}>
                      <Text style={styles.filterTitle}>
                        Avval hududni tanlang
                      </Text>
                      <Text style={styles.muted}>
                        Hudud va sanani belgilang, shu kundagi tushumlarni
                        ko'ring.
                      </Text>
                    </View>
                  )}
                  {!!query.region && (
                    <View style={styles.topRow}>
                      <Text style={styles.sectionTitle}>
                        Qabul qilingan to'lovlar
                      </Text>
                      <Text style={styles.muted}>{total} ta</Text>
                    </View>
                  )}
                  {payments.map((p) => (
                    <Pressable
                      key={p.paymentId}
                      style={styles.card}
                      accessibilityRole="button"
                      onPress={() =>
                        router.push({
                          pathname: "/customers/payment-detail",
                          params: {
                            mijoz_id: String(p.mijoz_id),
                            paymentId: p.paymentId,
                          },
                        })
                      }
                    >
                      <View style={styles.topRow}>
                        <Text style={styles.customerName}>
                          {p.customerName}
                        </Text>
                        <Text style={styles.customerId}>#{p.mijoz_id}</Text>
                      </View>
                      <View style={styles.amountBox}>
                        <Text style={styles.amountLabel}>
                          QABUL QILINGAN SUMMA
                        </Text>
                        <Text style={styles.amount}>
                          {formatMoney(p.amount)}
                        </Text>
                      </View>
                      <View style={styles.detailRow}>
                        <Text style={styles.muted}>To'lov turi</Text>
                        <Text style={styles.detailValue}>
                          {p.type === "initial"
                            ? "Boshlang'ich to'lov"
                            : "Keyingi to'lov"}
                        </Text>
                      </View>
                      <View style={styles.detailRow}>
                        <Text style={styles.muted}>To'lov usuli</Text>
                        <Text style={styles.detailValue}>
                          {methods[p.method] || p.method}
                        </Text>
                      </View>
                      <View style={styles.detailRow}>
                        <Text style={styles.muted}>Qabul qilgan</Text>
                        <Text style={styles.detailValue}>
                          {p.receivedByName || "Ism topilmadi"}
                        </Text>
                      </View>
                      <View style={styles.detailRow}>
                        <Text style={styles.muted}>Qabul qilingan rol</Text>
                        <Text style={styles.detailValue}>
                          {roles[p.receivedByRole ?? ""] ||
                            p.receivedByRole ||
                            "Rol saqlanmagan"}
                        </Text>
                      </View>
                      <Text style={styles.muted}>{formatDate(p.paidAt)}</Text>
                      {!!p.assignmentWarning && (
                        <Text style={styles.warning}>
                          Yopilgan reja orqali olingan. Umumiy tushumga
                          kiritilgan.
                        </Text>
                      )}
                      <View style={styles.cardFooter}>
                        <Text style={styles.blue}>
                          To'lov tafsilotlarini ko'rish
                        </Text>
                        <Text style={styles.blue}>›</Text>
                      </View>
                    </Pressable>
                  ))}
                </>
              ) : (
                <>
                  <Text style={styles.infoHint}>
                    Xabar summasi qabul qilingan paytdagi holat. Kartani ochib,
                    hududning joriy tushumini ko'ring.
                  </Text>
                  {items.map((n) => (
                    <Pressable
                      key={n.id}
                      style={[styles.card, !n.is_read && styles.unreadCard]}
                      onPress={() => void read(n)}
                      disabled={busy}
                      accessibilityRole="button"
                    >
                      <View style={styles.topRow}>
                        <Text style={styles.customerName}>
                          {n.customerName}
                        </Text>
                        <Text
                          style={[
                            styles.statusPill,
                            !n.is_read && styles.newPill,
                          ]}
                        >
                          {n.is_read ? "O'qilgan" : "Yangi"}
                        </Text>
                      </View>
                      <Text style={styles.muted}>
                        Mijoz #{n.mijoz_id} · {n.regionName}
                      </Text>
                      <View style={styles.amountBox}>
                        <Text style={styles.amountLabel}>
                          QABUL QILINGAN SUMMA
                        </Text>
                        <Text style={styles.amount}>
                          {formatMoney(n.amount)}
                        </Text>
                      </View>
                      <View style={styles.detailRow}>
                        <Text style={styles.muted}>Qabul qilgan</Text>
                        <Text style={styles.detailValue}>
                          {n.actorName || "Ism topilmadi"} ·{" "}
                          {roles[n.actorRole] || n.actorRole}
                        </Text>
                      </View>
                      <View style={styles.detailRow}>
                        <Text style={styles.muted}>To'lov turi</Text>
                        <Text style={styles.detailValue}>
                          {n.paymentType === "initial"
                            ? "Boshlang'ich to'lov"
                            : "Keyingi to'lov"}
                        </Text>
                      </View>
                      <View style={styles.detailRow}>
                        <Text style={styles.muted}>To'lov usuli</Text>
                        <Text style={styles.detailValue}>
                          {methods[n.method] || n.method}
                        </Text>
                      </View>
                      <Text style={styles.muted}>
                        {formatDate(n.createdAt)}
                      </Text>
                      {!!n.assignmentWarning && (
                        <Text style={styles.error}>
                          Yopilgan reja orqali qabul qilingan
                        </Text>
                      )}
                      <View style={styles.cardFooter}>
                        <Text style={styles.blue}>
                          Hududning shu kundagi tushumi
                        </Text>
                        <Text style={styles.blue}>›</Text>
                      </View>
                    </Pressable>
                  ))}
                </>
              )}

              {total === 0 && !error && (!regionPayments || !!query.region) && (
                <View style={styles.empty}>
                  <Text style={styles.filterTitle}>To'lov topilmadi</Text>
                  <Text style={styles.muted}>
                    Boshqa hudud yoki sanani tanlab ko'ring.
                  </Text>
                </View>
              )}
              <View style={styles.row}>
                {page > 1 && button("‹ Oldingi", () => setPage((p) => p - 1))}
                {total > 20 && (
                  <Text style={styles.muted}>
                    {page} / {Math.ceil(total / 20)}
                  </Text>
                )}
                {page * 20 < total &&
                  button("Keyingi ›", () => setPage((p) => p + 1))}
              </View>
            </>
          )}
        </ScrollView>
      </View>
    </FullScreenLoading>
  );
}
const styles = StyleSheet.create({
  fixedHeader: {
    backgroundColor: "#F6F8FB",
    paddingHorizontal: 20,
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: "#E8EEF5",
  },
  receiptSummary: {
    backgroundColor: "#FFFFFF",
    borderRadius: 18,
    padding: 18,
    borderWidth: 1,
    borderColor: "#DCECE4",
    gap: 14,
  },
  regionIcon: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: "#E6F6ED",
    alignItems: "center",
    justifyContent: "center",
  },
  totalPanel: {
    backgroundColor: "#EDF8F2",
    borderRadius: 13,
    padding: 15,
    gap: 7,
  },
  totalLabel: {
    color: "#5E9276",
    fontSize: 10,
    letterSpacing: 1,
    fontWeight: "700",
  },
  totalAmount: { color: "#176B49", fontSize: 28, fontWeight: "800" },
  receiptCount: { flexDirection: "row", alignItems: "center", gap: 7 },
  countNumber: { color: "#44576F", fontSize: 17, fontWeight: "800" },
  summaryHint: { color: "#98A4B4", fontSize: 11, lineHeight: 17 },
  sectionTitle: {
    color: "#34445A",
    fontSize: 16,
    fontWeight: "700",
    flex: 1,
    marginTop: 5,
  },
  customerId: {
    overflow: "hidden",
    color: "#75869B",
    fontSize: 12,
    fontWeight: "700",
    backgroundColor: "#F1F5F9",
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: 8,
  },
  warning: {
    backgroundColor: "#FFF3E8",
    color: "#A66D36",
    borderRadius: 9,
    padding: 10,
    fontSize: 11,
    lineHeight: 18,
  },
  clearFilters: { backgroundColor: "#D33B45" },
  topRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  refreshButton: {
    width: 42,
    height: 42,
    borderRadius: 13,
    backgroundColor: "#EAF4FF",
    alignItems: "center",
    justifyContent: "center",
  },
  intro: { gap: 8, marginBottom: 4 },
  eyebrow: {
    color: "#1677D2",
    fontSize: 10,
    letterSpacing: 1.5,
    fontWeight: "800",
  },
  pageTitle: { color: "#172536", fontSize: 26, fontWeight: "800" },
  muted: { color: "#7A899C", fontSize: 12, lineHeight: 19 },
  summary: {
    padding: 16,
    borderRadius: 16,
    backgroundColor: "#EAF4FF",
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    justifyContent: "space-between",
  },
  summaryNumber: { fontSize: 28, fontWeight: "800", color: "#1677D2" },
  readAll: {
    paddingVertical: 12,
    paddingHorizontal: 14,
    minHeight: 46,
    maxWidth: "58%",
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#CCE1F7",
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  filterCopy: { flex: 1, gap: 5 },
  filterTitle: { color: "#34445A", fontSize: 15, fontWeight: "700" },
  fieldLabel: {
    color: "#617289",
    fontSize: 12,
    fontWeight: "700",
    marginTop: 10,
  },
  primaryButton: {
    padding: 14,
    borderRadius: 12,
    alignItems: "center",
    backgroundColor: "#1677D2",
  },
  white: { color: "white", fontWeight: "700", fontSize: 13 },
  chipText: { color: "#526780", fontSize: 13 },
  tabs: {
    flexDirection: "row",
    padding: 4,
    borderRadius: 13,
    backgroundColor: "#EAF0F6",
  },
  tab: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    minHeight: 42,
    borderRadius: 10,
  },
  activeTab: { backgroundColor: "white" },
  tabText: { color: "#8492A5", fontSize: 12, fontWeight: "600" },
  activeTabText: { color: "#1677D2" },
  infoHint: { color: "#8A99AC", fontSize: 11, lineHeight: 18 },
  unreadCard: { borderColor: "#C1DDF8" },
  customerName: { flex: 1, color: "#26394E", fontSize: 17, fontWeight: "700" },
  statusPill: {
    overflow: "hidden",
    backgroundColor: "#F0F3F7",
    borderRadius: 8,
    color: "#8A99AC",
    paddingVertical: 5,
    paddingHorizontal: 9,
    fontSize: 10,
    fontWeight: "700",
  },
  newPill: { color: "#1677D2", backgroundColor: "#EAF4FF" },
  amountBox: {
    backgroundColor: "#EDF8F2",
    padding: 13,
    borderRadius: 12,
    gap: 5,
    marginVertical: 4,
  },
  amountLabel: {
    color: "#588E72",
    fontSize: 9,
    letterSpacing: 1,
    fontWeight: "700",
  },
  detailRow: { flexDirection: "row", justifyContent: "space-between", gap: 14 },
  detailValue: {
    flex: 1,
    textAlign: "right",
    color: "#526780",
    fontSize: 12,
    fontWeight: "600",
    lineHeight: 19,
  },
  cardFooter: {
    borderTopWidth: 1,
    borderTopColor: "#EEF2F7",
    paddingTop: 12,
    marginTop: 3,
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 8,
  },
  empty: {
    padding: 24,
    backgroundColor: "white",
    borderRadius: 16,
    alignItems: "center",
    gap: 8,
  },
  screen: { flex: 1, backgroundColor: "#F6F8FB" },
  card: {
    backgroundColor: "white",
    padding: 16,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#E4EAF1",
    gap: 10,
  },
  title: { fontSize: 19, fontWeight: "700", color: "#172536" },
  amount: { color: "#188064", fontSize: 20, fontWeight: "800" },
  input: {
    borderWidth: 1,
    borderColor: "#D7DFE8",
    borderRadius: 12,
    padding: 12,
  },
  row: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 },
  chip: {
    borderWidth: 1,
    borderColor: "#D7DFE8",
    borderRadius: 10,
    padding: 12,
  },
  selected: { backgroundColor: "#EAF4FF", borderColor: "#1677D2" },
  button: { paddingVertical: 12, paddingHorizontal: 6 },
  blue: { color: "#1677D2", fontWeight: "700" },
  error: { color: "#C3333D" },
});
