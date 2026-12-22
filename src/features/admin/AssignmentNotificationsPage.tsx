import { router, useFocusEffect, type Href } from "expo-router";
import { useCallback, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { apiRequest } from "./api";
import { assignmentLabels } from "./assignments";
import { formatDate } from "./customers";
import { getStoredToken } from "./session";
type Notification = { id: string; assignmentId: string; type: string; date: string; actorName: string | null; createdAt: string; is_read: boolean };
export default function AssignmentNotificationsPage() {
  const insets = useSafeAreaInsets(); const [items, setItems] = useState<Notification[]>([]); const [page, setPage] = useState(1); const [total, setTotal] = useState(0); const [unread, setUnread] = useState(0); const [onlyUnread, setOnlyUnread] = useState(false); const [error, setError] = useState(""); const [busy, setBusy] = useState(false);
  const load = useCallback(async () => { setError(""); try { const token = await getStoredToken(); if (!token) { router.replace("/"); return; } const result = await apiRequest<{ notifications: Notification[]; total: number; unreadCount: number }>(`/notifications/assignments?page=${page}&limit=20${onlyUnread ? "&is_read=false" : ""}`, { headers: { Authorization: `Bearer ${token}` } }); setItems(result.notifications); setTotal(result.total); setUnread(result.unreadCount); } catch(e) { setError(e instanceof Error ? e.message : "Xabarlar yuklanmadi."); } }, [page, onlyUnread]);
  useFocusEffect(useCallback(() => { void load(); }, [load]));
  async function read(item?: Notification) { if (busy) return; setBusy(true); try { const token = await getStoredToken(); await apiRequest(`/notifications/assignments/${item ? `${item.id}/read` : "read-all"}`, { method: "PATCH", headers: { Authorization: `Bearer ${token}` } }); if (item) router.push(`/assignments?id=${encodeURIComponent(item.assignmentId)}` as Href); else await load(); } catch(e) { setError(e instanceof Error ? e.message : "Xabar belgilanmadi."); } finally { setBusy(false); } }
  return <ScrollView style={{ flex: 1, backgroundColor: "#F6F8FB" }} contentContainerStyle={{ padding: 20, paddingTop: insets.top + 16, gap: 16 }}>
    <Pressable onPress={() => router.back()}><Text>‹ Orqaga</Text></Pressable><Text style={{ fontSize: 22, fontWeight: "700" }}>Reja bildirishnomalari · {unread}</Text>
    <Pressable onPress={() => { setPage(1); setOnlyUnread(v => !v); }}><Text>{onlyUnread ? "Barcha xabarlar" : "Faqat o‘qilmaganlar"}</Text></Pressable><Pressable disabled={busy} onPress={() => void read()}><Text>Hammasini o‘qildi qilish</Text></Pressable><Text>O‘qilgan holat faqat joriy rolingizga tegishli.</Text>
    {!!error && <Text style={{ color: "#C3333D" }}>{error}</Text>}{items.map(item => <Pressable key={item.id} disabled={busy} onPress={() => void read(item)} style={{ padding: 16, borderRadius: 16, backgroundColor: item.is_read ? "white" : "#EAF4FF", gap: 8 }}><Text style={{ fontWeight: "700" }}>{assignmentLabels[item.type] || item.type}</Text><Text>{item.date} · {item.actorName || "Tizim"}</Text><Text>{formatDate(item.createdAt)}</Text></Pressable>)}
    {!items.length && <Text>Xabar topilmadi.</Text>}<View style={{ flexDirection: "row", justifyContent: "space-between" }}>{page > 1 && <Pressable onPress={() => setPage(p => p-1)}><Text>‹ Oldingi</Text></Pressable>}{page * 20 < total && <Pressable onPress={() => setPage(p => p+1)}><Text>Keyingi ›</Text></Pressable>}</View>
  </ScrollView>;
}
