import { router, useFocusEffect, useLocalSearchParams, type Href } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ApiError, apiRequest, getAuthSession } from "./api";
import { formatDate, formatMoney } from "./customers";
import { tashkentToday, validPlanDate } from "./dailyPlans";
import FullScreenLoading from "./FullScreenLoading";
import { getPaymentNotifications, getRegionPayments, markPaymentNotificationRead, type PaymentNotification, type ReceivedPayment } from "./paymentNotifications";
import { getStoredToken } from "./session";
const methods: Record<string, string> = { cash: "Naqd", transfer: "O‘tkazma", card: "Bank kartasi", payment_app: "To‘lov ilovasi" };
const roles: Record<string, string> = { org_admin: "Boshliq", sotuvchi: "Sotuvchi", yiguvchi: "Yig‘uvchi", product_creator: "Mahsulot yaratuvchi" };
export default function PaymentNotificationsPage({ regionPayments = false }: { regionPayments?: boolean }) {
  const params = useLocalSearchParams<{ regionId?: string; date?: string }>(); const insets = useSafeAreaInsets();
  const [regions, setRegions] = useState<{ id: string; name: string }[]>([]); const [region, setRegion] = useState(params.regionId ?? "");
  const [date, setDate] = useState(params.date ?? (regionPayments ? tashkentToday() : "")); const [query, setQuery] = useState({ region: params.regionId ?? "", date: params.date ?? (regionPayments ? tashkentToday() : ""), read: "all" });
  const [page, setPage] = useState(1); const [items, setItems] = useState<PaymentNotification[]>([]); const [payments, setPayments] = useState<ReceivedPayment[]>([]);
  const [total, setTotal] = useState(0); const [amount, setAmount] = useState(0); const [unread, setUnread] = useState(0); const [regionName, setRegionName] = useState("");
  const [busy, setBusy] = useState(false); const [error, setError] = useState(""); const [notice, setNotice] = useState(""); const [confirmAll, setConfirmAll] = useState(false); const [authorized, setAuthorized] = useState(false); const version = useRef(0); const acting = useRef(false);
  const load = useCallback(async () => {
    const request = ++version.current; setBusy(true); setError(""); setAuthorized(false); setItems([]); setPayments([]); setTotal(0); setAmount(0);
    try {
      const token = await getStoredToken(); if (!token) { router.replace("/"); return; }
      const headers = { Authorization: `Bearer ${token}` }; const session = await getAuthSession({ headers });
      if (!(session.user.role === "org_admin" || (regionPayments && session.user.role === "super_admin"))) throw new Error("Bu bo‘limni ko‘rish uchun ruxsat yo‘q.");
      if (request !== version.current) return; setAuthorized(true);
      const list = await apiRequest<{ regions: { id: string; name: string }[] }>("/regions", { headers });
      if (request !== version.current) return; setRegions(list.regions);
      if (regionPayments) {
        if (!query.region) { setRegionName(""); return; }
        const result = await getRegionPayments(token, query.region, query.date, page); if (request !== version.current) return;
        setPayments(result.payments); setAmount(result.totalAmount); setRegionName(result.regionName); setTotal(result.total);
      } else {
        const result = await getPaymentNotifications(token, { page, regionId: query.region, date: query.date, ...(query.read === "all" ? {} : { is_read: query.read === "read" }) }); if (request !== version.current) return;
        setItems(result.notifications); setTotal(result.total); setUnread(result.unreadCount);
      }
      setAuthorized(true);
    } catch(e) { if (request === version.current) { if (e instanceof ApiError && e.status === 401) router.replace("/"); else setError(e instanceof Error ? e.message : "Ma’lumot yuklanmadi."); } }
    finally { if (request === version.current) setBusy(false); }
  }, [regionPayments, query, page]);
  useFocusEffect(useCallback(() => { void load(); return () => { version.current += 1; }; }, [load]));
  async function read(item?: PaymentNotification) {
    if (acting.current || busy) return; acting.current = true; setBusy(true); setError("");
    try { const token = await getStoredToken(); if (!token) { router.replace("/"); return; } await markPaymentNotificationRead(token, item?.id);
      setConfirmAll(false); if (item) { setItems(a => a.map(n => n.id === item.id ? { ...n, is_read: true } : n)); router.push(`/notifications/region-payments?regionId=${encodeURIComponent(item.regionId)}&date=${encodeURIComponent(item.date)}` as Href); }
      else { setNotice("Barcha hudud va sanalardagi xabarlar o‘qildi qilindi."); await load(); }
    } catch(e) { setError(e instanceof Error ? e.message : "Xabar belgilanmadi."); } finally { acting.current = false; setBusy(false); }
  }
  const button = (label: string, action: () => void) => <Pressable style={styles.button} onPress={action} disabled={busy} accessibilityRole="button"><Text style={styles.blue}>{label}</Text></Pressable>;
  return <FullScreenLoading active={busy} message="Yuklanmoqda..."><ScrollView style={styles.screen} contentContainerStyle={{ padding: 20, paddingTop: insets.top + 16, paddingBottom: insets.bottom + 30, gap: 14 }} keyboardShouldPersistTaps="handled">
    {button("‹ Orqaga", () => router.back())}<Text style={styles.title}>{regionPayments ? "Hududdagi kunlik tushum" : "Yangi to‘lovlar"}</Text>
    {!!error && <Text style={styles.error} accessibilityRole="alert">{error}</Text>}{!!notice && <Text>{notice}</Text>}
    {authorized && <><View style={styles.card}><Text>Hudud</Text><View style={styles.row}>{!regionPayments && button("Barcha hududlar", () => setRegion(""))}{regions.map(r => <Pressable key={r.id} style={[styles.chip, r.id === region && styles.selected]} onPress={() => setRegion(r.id)} accessibilityRole="radio" accessibilityState={{ selected: r.id === region }}><Text>{r.name}</Text></Pressable>)}</View>
      <Text>Sana (Toshkent vaqti)</Text><TextInput style={styles.input} placeholder="YYYY-MM-DD" value={date} onChangeText={setDate} maxLength={10} />
      {button("Filtrni qo‘llash", () => { if ((date && !validPlanDate(date)) || (regionPayments && (!date || !region))) { setError("Hudud va sanani to‘g‘ri tanlang."); return; } setPage(1); setQuery(q => ({ ...q, region, date })); })}
      {!regionPayments && <><View style={styles.row}>{[ ["all", "Barchasi"], ["unread", "O‘qilmagan"], ["read", "O‘qilgan"] ].map(([value,label]) => <Pressable key={value} style={[styles.chip, query.read === value && styles.selected]} onPress={() => { setPage(1); setQuery(q => ({ ...q, read: value })); }}><Text>{label}</Text></Pressable>)}</View><Text>Jami o‘qilmagan: {unread}</Text>{button("Hammasini o‘qildi qilish", () => setConfirmAll(true))}{confirmAll && <><Text>Barcha hudud va sanalardagi o‘qilmagan xabarlar belgilanadi.</Text><Pressable style={styles.button} disabled={busy} onPress={() => void read()}><Text style={styles.blue}>Tasdiqlash</Text></Pressable>{button("Bekor qilish", () => setConfirmAll(false))}</>}</>}
    </View>
    {regionPayments ? <><View style={styles.card}><Text style={styles.title}>{regionName} · {query.date}</Text><Text style={styles.amount}>{formatMoney(amount)}</Text><Text>{total} ta faol to‘lov · barcha sahifalar bo‘yicha jami</Text></View>{payments.map(p => <Pressable key={p.paymentId} style={styles.card} onPress={() => router.push({ pathname: "/customers/payment-detail", params: { mijoz_id: String(p.mijoz_id), paymentId: p.paymentId } })}><Text style={styles.title}>{p.customerName} · #{p.mijoz_id}</Text><Text style={styles.amount}>{formatMoney(p.amount)}</Text><Text>{p.type === "initial" ? "Boshlang‘ich" : "Keyingi to‘lov"} · {methods[p.method] || p.method}</Text><Text>{p.receivedByName || "Ism topilmadi"} · {roles[p.receivedByRole ?? ""] || p.receivedByRole}</Text><Text>{formatDate(p.paidAt)}</Text>{!!p.assignmentWarning && <Text style={styles.error}>Yopilgan reja orqali qabul qilingan</Text>}</Pressable>)}</> : <><Text>Xabarda pul qabul qilingan paytdagi ma’lumot saqlanadi. Joriy summalar hudud tushumida ko‘rinadi.</Text>{items.map(n => <Pressable key={n.id} style={[styles.card, !n.is_read && styles.selected]} onPress={() => void read(n)} disabled={busy}><Text style={styles.title}>{n.customerName} · #{n.mijoz_id}</Text><Text style={styles.amount}>{formatMoney(n.amount)}</Text><Text>{n.regionName} · {n.date}</Text><Text>{n.actorName || "Ism topilmadi"} · {roles[n.actorRole] || n.actorRole}</Text><Text>{n.paymentType === "initial" ? "Boshlang‘ich" : "Keyingi to‘lov"} · {methods[n.method] || n.method}</Text><Text>{formatDate(n.createdAt)}</Text>{!!n.assignmentWarning && <Text style={styles.error}>Yopilgan reja orqali qabul qilingan</Text>}<Text style={styles.blue}>Hududning shu kundagi tushumini ko‘rish ›</Text></Pressable>)}</>}
    {total === 0 && <Text>Ma’lumot topilmadi.</Text>}<View style={styles.row}>{page > 1 && button("‹ Oldingi", () => setPage(p => p-1))}<Text>{page} / {Math.max(1, Math.ceil(total / 20))}</Text>{page * 20 < total && button("Keyingi ›", () => setPage(p => p+1))}</View></>}
    <Pressable style={styles.button} disabled={busy} onPress={() => void load()}><Text style={styles.blue}>Yangilash</Text></Pressable>
  </ScrollView></FullScreenLoading>;
}
const styles = StyleSheet.create({ screen: { flex: 1, backgroundColor: "#F6F8FB" }, card: { backgroundColor: "white", padding: 16, borderRadius: 16, borderWidth: 1, borderColor: "#E4EAF1", gap: 10 }, title: { fontSize: 19, fontWeight: "700", color: "#172536" }, amount: { color: "#188064", fontSize: 20, fontWeight: "800" }, input: { borderWidth: 1, borderColor: "#D7DFE8", borderRadius: 12, padding: 12 }, row: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 }, chip: { borderWidth: 1, borderColor: "#D7DFE8", borderRadius: 10, padding: 12 }, selected: { backgroundColor: "#EAF4FF", borderColor: "#1677D2" }, button: { paddingVertical: 12, paddingHorizontal: 6 }, blue: { color: "#1677D2", fontWeight: "700" }, error: { color: "#C3333D" } });
