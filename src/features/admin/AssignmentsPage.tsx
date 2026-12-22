import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { apiRequest, getAuthSession, type User } from "./api";
import { type Assignment, assignmentLabels } from "./assignments";
import ContactDatePicker from "./ContactDatePicker";
import { formatDate, formatMoney } from "./customers";
import { tashkentToday, validPlanDate } from "./dailyPlans";
import FullScreenLoading from "./FullScreenLoading";
import { getStoredToken } from "./session";

type Event = { id: string; type: string; actorName: string | null; actorRole: string; createdAt: string; data: Record<string, unknown> };
export default function AssignmentsPage() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const insets = useSafeAreaInsets();
  const [token, setToken] = useState(""); const [user, setUser] = useState<User | null>(null);
  const [items, setItems] = useState<Assignment[]>([]); const [total, setTotal] = useState(0); const [page, setPage] = useState(1);
  const [detail, setDetail] = useState<Assignment | null>(null); const [events, setEvents] = useState<Event[]>([]); const [eventPage, setEventPage] = useState(1); const [eventTotal, setEventTotal] = useState(0);
  const [regions, setRegions] = useState<{ id: string; name: string }[]>([]); const [staff, setStaff] = useState<User[]>([]);
  const [busy, setBusy] = useState(false); const [error, setError] = useState(""); const [notice, setNotice] = useState("");
  const [form, setForm] = useState(false); const [editing, setEditing] = useState(false);
  const [customerNumber, setCustomerNumber] = useState("");
  const [confirmClose, setConfirmClose] = useState(false);
  const [region, setRegion] = useState(""); const [employees, setEmployees] = useState<string[]>([]); const [title, setTitle] = useState(""); const [note, setNote] = useState("");
  const [date, setDate] = useState(tashkentToday); const [dates, setDates] = useState<string[]>([]); const [range, setRange] = useState(false); const [end, setEnd] = useState(tashkentToday); const [weekdays, setWeekdays] = useState<number[]>([]);
  const [from, setFrom] = useState(""); const [to, setTo] = useState(""); const [filterEmployee, setFilterEmployee] = useState(""); const [filterRegion, setFilterRegion] = useState("");
  const [appliedDates, setAppliedDates] = useState({ from: "", to: "" });
  const admin = user?.role === "org_admin";
  const load = useCallback(async () => {
    setError(""); setBusy(true);
    try {
      const access = await getStoredToken(); if (!access) { router.replace("/"); return; }
      setToken(access); const headers = { Authorization: `Bearer ${access}` };
      const session = await getAuthSession({ headers }); setUser(session.user);
      const regionResult = await apiRequest<{ regions: { id: string; name: string }[] }>("/regions", { headers }); setRegions(regionResult.regions);
      if (["org_admin", "super_admin"].includes(session.user.role)) {
        const people = await apiRequest<{ users: User[] }>("/users", { headers }); setStaff(people.users.filter(p => !["org_admin", "super_admin"].includes(p.role)));
      }
      if (id) {
        const result = await apiRequest<{ assignment: Assignment }>(`/assignments/${encodeURIComponent(id)}`, { headers }); setDetail(result.assignment);
        const history = await apiRequest<{ events: Event[]; total: number }>(`/assignments/${encodeURIComponent(id)}/events?page=${eventPage}&limit=20`, { headers }); setEvents(history.events); setEventTotal(history.total);
      } else {
        setDetail(null); const q = new URLSearchParams({ page: String(page), limit: "20" });
        if ((appliedDates.from && !validPlanDate(appliedDates.from)) || (appliedDates.to && !validPlanDate(appliedDates.to))) throw new Error("Sanani YYYY-MM-DD shaklida kiriting.");
        if (appliedDates.from) q.set("from", appliedDates.from); if (appliedDates.to) q.set("to", appliedDates.to); if (filterRegion) q.set("regionId", filterRegion); if (filterEmployee && ["org_admin", "super_admin"].includes(session.user.role)) q.set("employeeId", filterEmployee);
        const result = await apiRequest<{ assignments: Assignment[]; total: number }>(`/assignments?${q}`, { headers }); setItems(result.assignments); setTotal(result.total);
      }
    } catch (e) { setError(e instanceof Error ? e.message : "Rejalar yuklanmadi."); } finally { setBusy(false); }
  }, [id, page, eventPage, appliedDates, filterRegion, filterEmployee]);
  useFocusEffect(useCallback(() => { void load(); }, [load]));
  async function mutate(path: string, method: string, body: unknown) {
    if (busy) return; setBusy(true); setError(""); setNotice("");
    try { await apiRequest(path, { method, headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify(body) }); setForm(false); setConfirmClose(false); setNotice("Saqlandi."); await load(); }
    catch (e) { setError(e instanceof Error ? e.message : "Amal bajarilmadi."); } finally { setBusy(false); }
  }
  function openForm(edit: boolean) {
    setEditing(edit); setRegion(edit ? detail!.regionId : ""); setEmployees([]); setTitle(edit ? detail!.title : ""); setNote(edit ? detail!.note : ""); setDate(edit ? detail!.date : tashkentToday()); setDates([]); setRange(false); setWeekdays([]); setForm(true);
  }
  function save() {
    const chosen = dates.length ? dates : [date];
    if (!region || (!editing && !employees.length)) { setError("Hudud va xodimlarni tanlang."); return; }
    if (!editing && (range ? !validPlanDate(date) || !validPlanDate(end) || date < tashkentToday() || end < date || (Date.parse(end) - Date.parse(date)) / 86400000 >= 366 : chosen.some(d => !validPlanDate(d) || d < tashkentToday()) || chosen.length > 366)) { setError("Bugun yoki kelajakdagi 366 kungacha sanalarni tanlang."); return; }
    if (employees.length > 100) { setError("100 tagacha xodim tanlang."); return; }
    if (editing) {
      const body: Record<string, unknown> = { title, note };
      if (!detail!.participants.some(p => p.startedAt)) { if (date !== detail!.date) body.date = date; if (region !== detail!.regionId) body.regionId = region; }
      if (employees.length) body.addEmployeeIds = employees;
      void mutate(`/assignments/${id}`, "PATCH", body);
    } else void mutate("/assignments", "POST", { regionId: region, employeeIds: employees, ...(range ? { startDate: date, endDate: end, ...(weekdays.length ? { weekdays } : {}) } : { dates: chosen }), ...(title.trim() ? { title: title.trim() } : {}), note });
  }
  const name = (value: string) => staff.find(p => p.id === value)?.name || (value === user?.id ? user.name : value);
  const regionName = (value: string) => regions.find(p => p.id === value)?.name || value;
  const me = detail?.participants.find(p => p.employeeId === user?.id);
  const button = (label: string, action: () => void) => <Pressable accessibilityRole="button" disabled={busy} style={styles.button} onPress={action}><Text style={styles.buttonText}>{label}</Text></Pressable>;
  const chips = (values: { id: string; name: string }[], selected: string[], pick: (id: string) => void) => <View style={styles.chips}>{values.map(v => <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: selected.includes(v.id) }} key={v.id} onPress={() => pick(v.id)} style={[styles.chip, selected.includes(v.id) && styles.selected]}><Text>{v.name}</Text></Pressable>)}</View>;
  return <FullScreenLoading active={busy} message="Yuklanmoqda..."><ScrollView style={styles.screen} contentContainerStyle={{ padding: 20, paddingTop: insets.top + 16, paddingBottom: insets.bottom + 30, gap: 14 }} keyboardShouldPersistTaps="handled">
    <Pressable onPress={() => { setForm(false); if (id) router.setParams({ id: "" }); else router.back(); }}><Text style={styles.link}>‹ Orqaga</Text></Pressable>
    <Text style={styles.title}>Boshliq belgilagan rejalar</Text>
    {!!error && <Text style={styles.error} accessibilityRole="alert">{error}</Text>}{!!notice && <Text>{notice}</Text>}
    {form ? <View style={styles.card}>
      <Text style={styles.title}>{editing ? "Rejani tahrirlash" : "Reja belgilash"}</Text>
      <Text>Reja nomi</Text><TextInput style={styles.input} value={title} onChangeText={setTitle} maxLength={150} placeholder="Hudud nomi ishlatiladi" />
      <Text>Izoh</Text><TextInput style={styles.input} value={note} onChangeText={setNote} maxLength={1000} multiline />
      {(!editing || !detail?.participants.some(p => p.startedAt)) && <><Text>Hudud</Text>{chips(regions, [region], setRegion)}
      {!editing && button(range ? "Alohida sanalar tanlash" : "Sana oralig‘ini tanlash", () => setRange(!range))}
      <ContactDatePicker label="Reja sanasi" value={date} onChange={setDate} getToday={tashkentToday} />
      {!editing && (range ? <><ContactDatePicker label="Oxirgi sana" value={end} onChange={setEnd} getToday={tashkentToday} />{chips(["Du", "Se", "Ch", "Pa", "Ju", "Sh", "Ya"].map((n,i) => ({ id: String(i+1), name: n })), weekdays.map(String), v => setWeekdays(a => a.includes(Number(v)) ? a.filter(x => x !== Number(v)) : [...a, Number(v)]))}<Text>Hafta kuni tanlanmasa, barcha kunlar olinadi.</Text></> : <>{button("Sanani qo‘shish", () => setDates(a => [...new Set([...a, date])]))}{chips(dates.map(d => ({ id: d, name: d })), dates, v => setDates(a => a.filter(d => d !== v)))}</>)}
      </>}
      <Text>{editing ? "Yordamchi xodimlar qo‘shish" : "Xodimlar"}</Text>{chips(staff.filter(p => !editing || !detail?.participants.some(x => x.employeeId === p.id)), employees, v => setEmployees(a => a.includes(v) ? a.filter(x => x !== v) : [...a, v]))}
      {button("Saqlash", save)}{button("Bekor qilish", () => setForm(false))}
    </View> : detail ? <>
      <View style={styles.card}><Text style={styles.title}>{detail.title}</Text><Text>{detail.date} · {regionName(detail.regionId)}</Text><Text>{assignmentLabels[detail.status]}</Text><Text>{detail.note}</Text><Text>{formatMoney(detail.totalAmount)} · {detail.paymentCount} ta to‘lov</Text>
      {detail.participants.map(p => <View key={p.employeeId} style={styles.card}><Text>{name(p.employeeId)} · {assignmentLabels[p.status] || p.status}</Text><Text>{formatMoney(p.amount)} · {p.paymentCount} ta to‘lov</Text>{!!p.startedAt && <Text>Boshlagan: {formatDate(p.startedAt)}</Text>}{!!p.finishedAt && <Text>Yakunlagan: {formatDate(p.finishedAt)}</Text>}</View>)}
      {detail.status === "scheduled" && <>{admin && <>{button("Tahrirlash / yordamchi qo‘shish", () => openForm(true))}{button("Rejani yopish", () => setConfirmClose(true))}</>}
      {me && detail.date === tashkentToday() && <>{!me.startedAt ? button("Ishni boshlash", () => void mutate(`/assignments/${id}/start`, "POST", {})) : !me.finishedAt && button("Ishni yakunlash", () => void mutate(`/assignments/${id}/finish`, "POST", {}))}</>}</>}
      {confirmClose && <View style={styles.card}><Text>Reja yopilgandan keyin qayta ochilmaydi. Keyingi pullar bu rejaga kirmaydi.</Text>{button("Ha, rejani yopish", () => void mutate(`/assignments/${id}/close`, "POST", {}))}{button("Bekor qilish", () => setConfirmClose(false))}</View>}
      {!!me?.finishedAt && <Text>Yakunlash belgisi reja yopilguncha to‘lovlarni biriktirishni to‘xtatmaydi.</Text>}
      {user?.role !== "super_admin" && <><TextInput style={styles.input} value={customerNumber} onChangeText={setCustomerNumber} keyboardType="number-pad" placeholder="Mijoz raqami" />{button("Mijozdan to‘lov olish", () => { if (!/^[1-9]\d*$/.test(customerNumber) || !Number.isSafeInteger(Number(customerNumber))) { setError("Mijoz raqamini kiriting."); return; } router.push({ pathname: "/customers/payments", params: { mijoz_id: customerNumber, assignmentId: detail.id } }); })}<Text>Yopiq rejadan olingan to‘lov oddiy tushum sifatida saqlanadi.</Text></>}
      </View><Text style={styles.title}>Amallar tarixi</Text>{events.map(e => <View key={e.id} style={styles.card}><Text>{assignmentLabels[e.type] || e.type}</Text><Text>{e.actorName || "Tizim"} · {e.actorRole}</Text><Text>{formatDate(e.createdAt)}</Text>{typeof e.data.amount === "number" && <Text>{formatMoney(e.data.amount)}</Text>}{typeof e.data.message === "string" && <Text>{e.data.message}</Text>}{typeof e.data.date === "string" && <Text>Yangi sana: {e.data.date}</Text>}</View>)}
      <View style={styles.chips}>{eventPage > 1 && button("‹ Oldingi", () => setEventPage(p => p-1))}{eventPage * 20 < eventTotal && button("Keyingi ›", () => setEventPage(p => p+1))}</View>
    </> : <>{admin && button("Xodimlarga reja belgilash", () => openForm(false))}
      <View style={styles.card}><Text>Sana bo‘yicha saralash</Text><TextInput style={styles.input} value={from} onChangeText={setFrom} placeholder="Dan: YYYY-MM-DD" maxLength={10}  /><TextInput style={styles.input} value={to} onChangeText={setTo} placeholder="Gacha: YYYY-MM-DD" maxLength={10}  />
      {button("Sanalarni qo‘llash", () => { setPage(1); setAppliedDates({ from, to }); })}<Text>Hudud</Text>{chips(regions, [filterRegion], v => { setPage(1); setFilterRegion(filterRegion === v ? "" : v); })}
      {(admin || user?.role === "super_admin") && <><Text>Xodim</Text>{chips(staff, [filterEmployee], v => { setPage(1); setFilterEmployee(filterEmployee === v ? "" : v); })}</>}{button("Filtrlarni tozalash", () => { setPage(1); setFrom(""); setTo(""); setAppliedDates({ from: "", to: "" }); setFilterRegion(""); setFilterEmployee(""); })}</View>
      {items.map(a => <Pressable key={a.id} style={styles.card} onPress={() => { setEventPage(1); router.setParams({ id: a.id }); }}><Text style={styles.title}>{a.title}</Text><Text>{a.date} · {regionName(a.regionId)}</Text><Text>{assignmentLabels[a.status]}</Text><Text>{formatMoney(a.totalAmount)} · {a.paymentCount} ta to‘lov</Text></Pressable>)}{!items.length && <Text>Reja topilmadi.</Text>}
      <View style={styles.chips}>{page > 1 && button("‹ Oldingi", () => setPage(p => p-1))}{page * 20 < total && button("Keyingi ›", () => setPage(p => p+1))}</View></>}
    {button("Yangilash", () => void load())}
  </ScrollView></FullScreenLoading>;
}
const styles = StyleSheet.create({ screen: { flex: 1, backgroundColor: "#F6F8FB" }, card: { padding: 16, borderRadius: 16, backgroundColor: "white", gap: 12, borderWidth: 1, borderColor: "#E4EAF1" }, title: { fontSize: 19, fontWeight: "700", color: "#172536" }, link: { color: "#1677D2", paddingVertical: 12 }, error: { color: "#C3333D" }, input: { borderWidth: 1, borderColor: "#D7DFE8", borderRadius: 10, padding: 12 }, chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 }, chip: { padding: 12, borderRadius: 10, borderWidth: 1, borderColor: "#D7DFE8" }, selected: { backgroundColor: "#EAF4FF", borderColor: "#1677D2" }, button: { padding: 14, backgroundColor: "#1677D2", borderRadius: 12, alignItems: "center" }, buttonText: { color: "white", fontWeight: "700" } });
