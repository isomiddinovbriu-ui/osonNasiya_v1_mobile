import { router } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { ApiError, apiRequest, type User } from "./api";
import LoadingMark from "./LoadingMark";
import { PullRefreshControl } from "./PullRefresh";
import { deleteStoredToken, getStoredToken } from "./session";

type Organization = {
  id: string;
  name: string;
  status: "active" | "suspended";
  adminUserId: string;
  createdAt: string;
  updatedAt: string | null;
};

type Detail = { organization: Organization; admin: User | null };

export default function OrganizationsPage() {
  const [token, setToken] = useState<string | null>(null);
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [creating, setCreating] = useState(false);
  const [selected, setSelected] = useState<Detail | null>(null);
  const [name, setName] = useState("");
  const [adminLogin, setAdminLogin] = useState("");
  const [adminName, setAdminName] = useState("");
  const [adminPassword, setAdminPassword] = useState("");
  const [confirmSuspend, setConfirmSuspend] = useState(false);
  const [sessionRequest, setSessionRequest] = useState(0);

  async function handleError(cause: unknown) {
    if (cause instanceof ApiError && cause.status === 401) {
      await deleteStoredToken();
      router.replace("/");
      return;
    }
    setError(cause instanceof Error ? cause.message : "Amalni bajarib bo‘lmadi.");
  }

  async function load(access: string) {
    const result = await apiRequest<{ organizations: Organization[] }>("/organizations", {
      headers: { Authorization: `Bearer ${access}` },
    });
    setOrganizations(result.organizations);
  }

  useEffect(() => {
    let active = true;
    async function start() {
      try {
        const access = await getStoredToken();
        if (!access) { router.replace("/"); return; }
        const session = await apiRequest<{ user: User }>("/auth/me", {
          headers: { Authorization: `Bearer ${access}` },
        });
        if (session.user.role !== "super_admin") { router.replace("/"); return; }
        const result = await apiRequest<{ organizations: Organization[] }>("/organizations", {
          headers: { Authorization: `Bearer ${access}` },
        });
        if (active) { setToken(access); setOrganizations(result.organizations); }
      } catch (cause) {
        if (active) await handleError(cause);
      } finally {
        if (active) setLoading(false);
      }
    }
    void start();
    return () => { active = false; };
  }, [sessionRequest]);

  function resetForm() {
    setName(""); setAdminLogin(""); setAdminName(""); setAdminPassword("");
    setCreating(false); setSelected(null); setConfirmSuspend(false);
    setError("");
  }

  async function refresh() {
    if (!token) { setLoading(true); setSessionRequest((value) => value + 1); return; }
    if (busy) return;
    setLoading(true); setError("");
    try { await load(token); } catch (cause) { await handleError(cause); }
    finally { setLoading(false); }
  }

  async function openOrganization(item: Organization) {
    if (!token || busy) return;
    setBusy(true); setError(""); setMessage("");
    try {
      const detail = await apiRequest<Detail>(`/organizations/${item.id}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      setSelected(detail); setCreating(false);
      setName(detail.organization.name);
      setAdminLogin(detail.admin?.login ?? "");
      setAdminName(detail.admin?.name ?? "");
      setAdminPassword("");
      setConfirmSuspend(false);
    } catch (cause) { await handleError(cause); }
    finally { setBusy(false); }
  }

  async function createOrganization() {
    if (!token || busy) return;
    if (!name.trim() || !adminLogin.trim() || !adminName.trim() || adminPassword.length < 8) {
      setError("Tashkilot nomi, admin logini, ismi va kamida 8 belgili parolni kiriting.");
      return;
    }
    setBusy(true); setError(""); setMessage("");
    try {
      await apiRequest<Detail>("/organizations", {
        method: "POST", headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ name: name.trim(), adminLogin: adminLogin.trim(), adminName: adminName.trim(), adminPassword }),
      });
      await load(token);
      resetForm(); setMessage("Tashkilot va uning admini yaratildi.");
    } catch (cause) { await handleError(cause); }
    finally { setBusy(false); }
  }

  async function saveOrganization() {
    if (!token || !selected || busy) return;
    const nextName = name.trim();
    if (!nextName) { setError("Tashkilot nomini kiriting."); return; }
    if (nextName === selected.organization.name) return;
    setBusy(true); setError(""); setMessage("");
    try {
      const result = await apiRequest<{ organization: Organization }>(`/organizations/${selected.organization.id}`, {
        method: "PATCH", headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ name: nextName }),
      });
      setSelected({ ...selected, organization: result.organization });
      await load(token); setMessage("Tashkilot nomi saqlandi.");
    } catch (cause) { await handleError(cause); }
    finally { setBusy(false); }
  }

  async function saveAdmin() {
    if (!token || !selected || busy) return;
    const changes: { login?: string; name?: string; password?: string } = {};
    if (adminLogin.trim() !== selected.admin?.login) changes.login = adminLogin.trim();
    if (adminName.trim() !== selected.admin?.name) changes.name = adminName.trim();
    if (adminPassword) changes.password = adminPassword;
    if (!adminLogin.trim() || !adminName.trim() || (adminPassword && adminPassword.length < 8)) {
      setError("Admin logini, ismi va kamida 8 belgili yangi parolni to‘g‘ri kiriting."); return;
    }
    if (!Object.keys(changes).length) return;
    setBusy(true); setError(""); setMessage("");
    try {
      const result = await apiRequest<{ admin: User }>(`/organizations/${selected.organization.id}/admin`, {
        method: "PATCH", headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify(changes),
      });
      setSelected({ ...selected, admin: result.admin });
      setAdminPassword(""); setMessage("Admin ma’lumotlari saqlandi. Login yoki parol o‘zgargan bo‘lsa, u qayta kirishi kerak.");
    } catch (cause) { await handleError(cause); }
    finally { setBusy(false); }
  }

  async function changeStatus() {
    if (!token || !selected || busy) return;
    const status = selected.organization.status === "active" ? "suspended" : "active";
    if (status === "suspended" && !confirmSuspend) { setConfirmSuspend(true); return; }
    setBusy(true); setError(""); setMessage("");
    try {
      const result = await apiRequest<{ organization: Organization }>(`/organizations/${selected.organization.id}`, {
        method: "PATCH", headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify({ status }),
      });
      setSelected({ ...selected, organization: result.organization });
      setConfirmSuspend(false); await load(token);
      setMessage(status === "suspended" ? "Tashkilot to‘xtatildi. Xodimlarning sessiyalari bekor qilindi." : "Tashkilot faollashtirildi.");
    } catch (cause) { await handleError(cause); }
    finally { setBusy(false); }
  }

  return <ScrollView style={styles.screen} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled"
    refreshControl={<PullRefreshControl refreshing={loading} onRefresh={() => { void refresh(); }} />}>
    <Pressable onPress={() => router.back()} style={styles.back} accessibilityRole="button"><Text style={styles.link}>‹  Orqaga</Text></Pressable>
    <Text style={styles.eyebrow}>BOSHQARUV</Text>
    <Text style={styles.title}>Tashkilotlar</Text>
    <Text style={styles.subtitle}>Tashkilotlar va ularning yagona admin akkauntlarini boshqaring.</Text>
    {!!error && <Text style={styles.error} accessibilityRole="alert">{error}</Text>}
    {!!message && <Text style={styles.success} accessibilityRole="alert">{message}</Text>}
    {!loading && !token && <Pressable style={styles.primary} onPress={() => { void refresh(); }} accessibilityRole="button"><Text style={styles.primaryText}>Qayta urinish</Text></Pressable>}
    {loading && <View style={styles.loading}><LoadingMark size={72} /></View>}
    {!loading && !!token && <>
      {!creating && !selected && <>
        <Pressable style={styles.primary} onPress={() => { resetForm(); setMessage(""); setCreating(true); }} accessibilityRole="button">
          <Text style={styles.primaryText}>+ Yangi tashkilot</Text>
        </Pressable>
        {organizations.length === 0 && <Text style={styles.empty}>Hozircha tashkilot yo‘q.</Text>}
        {organizations.map((item) => <Pressable key={item.id} style={styles.card} onPress={() => { void openOrganization(item); }} accessibilityRole="button">
          <View style={styles.row}><Text style={styles.cardTitle}>{item.name}</Text><Text style={[styles.badge, item.status === "active" ? styles.active : styles.suspended]}>{item.status === "active" ? "Faol" : "To‘xtatilgan"}</Text></View>
          <Text style={styles.muted}>Tashkilot va adminni ko‘rish  ›</Text>
        </Pressable>)}
      </>}
      {(creating || selected) && <>
        <Pressable onPress={resetForm} style={styles.back} accessibilityRole="button"><Text style={styles.link}>‹  Ro‘yxatga qaytish</Text></Pressable>
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>{creating ? "Yangi tashkilot" : "Tashkilot"}</Text>
          <Text style={styles.label}>Tashkilot nomi</Text>
          <TextInput style={styles.input} value={name} onChangeText={setName} maxLength={100} autoCapitalize="words" placeholder="Masalan, Toshkent savdo" />
          {selected && <Pressable style={[styles.primary, busy && styles.disabled]} disabled={busy || name.trim() === selected.organization.name} onPress={() => { void saveOrganization(); }} accessibilityRole="button"><Text style={styles.primaryText}>Nomni saqlash</Text></Pressable>}
          <Text style={[styles.sectionTitle, styles.adminTitle]}>Admin akkaunti</Text>
          <Text style={styles.label}>Admin logini</Text>
          <TextInput style={styles.input} value={adminLogin} onChangeText={setAdminLogin} maxLength={100} autoCapitalize="none" autoCorrect={false} placeholder="toshkent_admin" />
          <Text style={styles.label}>Admin ismi</Text>
          <TextInput style={styles.input} value={adminName} onChangeText={setAdminName} maxLength={100} autoCapitalize="words" placeholder="Toshkent administratori" />
          <Text style={styles.label}>{creating ? "Parol" : "Yangi parol (ixtiyoriy)"}</Text>
          <TextInput style={styles.input} value={adminPassword} onChangeText={setAdminPassword} maxLength={1024} secureTextEntry autoCapitalize="none" autoCorrect={false} placeholder="Kamida 8 belgi" />
          {creating ? <Pressable style={[styles.primary, busy && styles.disabled]} disabled={busy} onPress={() => { void createOrganization(); }} accessibilityRole="button"><Text style={styles.primaryText}>{busy ? "Saqlanmoqda..." : "Tashkilot va adminni yaratish"}</Text></Pressable>
            : <Pressable style={[styles.primary, busy && styles.disabled]} disabled={busy} onPress={() => { void saveAdmin(); }} accessibilityRole="button"><Text style={styles.primaryText}>{busy ? "Saqlanmoqda..." : "Adminni saqlash"}</Text></Pressable>}
        </View>
        {selected && <View style={styles.card}>
          <Text style={styles.sectionTitle}>Holat</Text>
          <Text style={styles.muted}>{selected.organization.status === "active" ? "Tashkilot faol." : "Tashkilot to‘xtatilgan. Uning xodimlari kira olmaydi."}</Text>
          {confirmSuspend && <Text style={styles.warning}>To‘xtatilsa, barcha xodimlarning sessiyalari bekor qilinadi. Davom etasizmi?</Text>}
          <View style={styles.row}>
            <Pressable style={[styles.statusButton, selected.organization.status === "active" && styles.danger]} disabled={busy} onPress={() => { void changeStatus(); }} accessibilityRole="button"><Text style={styles.statusText}>{selected.organization.status === "active" ? confirmSuspend ? "Ha, to‘xtatish" : "To‘xtatish" : "Faollashtirish"}</Text></Pressable>
            {confirmSuspend && <Pressable onPress={() => setConfirmSuspend(false)} style={styles.cancel} accessibilityRole="button"><Text style={styles.link}>Bekor qilish</Text></Pressable>}
          </View>
        </View>}
      </>}
    </>}
  </ScrollView>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#F6F8FB" },
  content: { paddingHorizontal: 20, paddingTop: 56, paddingBottom: 48 },
  back: { alignSelf: "flex-start", paddingVertical: 10, marginBottom: 10 },
  link: { color: "#1677D2", fontSize: 15, fontWeight: "700" },
  eyebrow: { color: "#1677D2", fontSize: 12, fontWeight: "800", letterSpacing: 1.5 },
  title: { color: "#172536", fontSize: 30, fontWeight: "800", marginTop: 8 },
  subtitle: { color: "#627184", fontSize: 15, lineHeight: 22, marginTop: 8, marginBottom: 22 },
  loading: { alignItems: "center", paddingVertical: 40 },
  error: { color: "#B42331", marginBottom: 14, lineHeight: 21 },
  success: { color: "#12664E", marginBottom: 14, lineHeight: 21 },
  empty: { color: "#627184", paddingVertical: 24, textAlign: "center" },
  card: { backgroundColor: "#FFFFFF", borderRadius: 16, padding: 18, marginTop: 12, borderWidth: 1, borderColor: "#E3E9F0" },
  cardTitle: { color: "#172536", fontSize: 17, fontWeight: "700", flexShrink: 1 },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
  badge: { overflow: "hidden", borderRadius: 8, paddingHorizontal: 9, paddingVertical: 5, fontSize: 12, fontWeight: "700" },
  active: { color: "#12664E", backgroundColor: "#E3F5EE" },
  suspended: { color: "#A1343C", backgroundColor: "#FCE9EA" },
  muted: { color: "#627184", fontSize: 14, lineHeight: 21, marginTop: 8 },
  sectionTitle: { color: "#172536", fontSize: 19, fontWeight: "800", marginBottom: 12 },
  adminTitle: { marginTop: 24 },
  label: { color: "#33465C", fontSize: 14, fontWeight: "700", marginTop: 12, marginBottom: 6 },
  input: { minHeight: 48, borderWidth: 1, borderColor: "#CCD7E3", backgroundColor: "#FFFFFF", borderRadius: 10, paddingHorizontal: 12, color: "#172536", fontSize: 16 },
  primary: { minHeight: 48, borderRadius: 11, backgroundColor: "#1677D2", paddingHorizontal: 16, paddingVertical: 12, alignItems: "center", justifyContent: "center", marginTop: 15 },
  primaryText: { color: "#FFFFFF", fontSize: 15, fontWeight: "700", textAlign: "center" },
  disabled: { opacity: 0.5 },
  warning: { color: "#A1343C", lineHeight: 21, marginTop: 12 },
  statusButton: { borderRadius: 10, backgroundColor: "#16805E", minHeight: 44, paddingHorizontal: 16, alignItems: "center", justifyContent: "center", marginTop: 14 },
  danger: { backgroundColor: "#B42331" },
  statusText: { color: "#FFFFFF", fontWeight: "700" },
  cancel: { padding: 10, marginTop: 14 },
});
