import { router } from "expo-router";
import { useEffect, useRef, useState } from "react";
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
import { ApiError, apiRequest, getAuthSession } from "./api";
import LoadingMark from "./LoadingMark";
import { PullRefreshControl } from "./PullRefresh";
import { deleteStoredToken, getStoredToken } from "./session";

type Owner = { id: string; name: string; phoneNumber: string };
type Organization = {
  id: string;
  name: string;
  status: "active" | "blocked";
  createdAt: string;
};
type Detail = { organization: Organization; owner: Owner | null };
type OrganizationList = { organizations: Organization[]; total: number };
const PAGE_SIZE = 20;
type EditPanel = "organization" | "owner" | "password" | "status";

function formatPhone(value: string) {
  const phone = normalizePhone(value);
  return phone
    ? `${phone.slice(0, 4)} ${phone.slice(4, 6)} ${phone.slice(6, 9)} ${phone.slice(9, 11)} ${phone.slice(11)}`
    : value;
}

function normalizePhone(value: string) {
  const digits = value.replace(/[\s()+-]/g, "");
  if (/^\d{9}$/.test(digits)) return `+998${digits}`;
  if (/^998\d{9}$/.test(digits)) return `+${digits}`;
  return null;
}

// Native runtimes do not all expose TextEncoder.
function passwordBytes(value: string) {
  return Array.from(value).reduce((total, character) => {
    const code = character.codePointAt(0)!;
    return (
      total + (code <= 0x7f ? 1 : code <= 0x7ff ? 2 : code <= 0xffff ? 3 : 4)
    );
  }, 0);
}

export default function OrganizationsPage() {
  const insets = useSafeAreaInsets();
  const [token, setToken] = useState<string | null>(null);
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [creating, setCreating] = useState(false);
  const [selected, setSelected] = useState<Detail | null>(null);
  const [name, setName] = useState("");
  const [ownerName, setOwnerName] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [editPanel, setEditPanel] = useState<EditPanel | null>(null);
  const [reason, setReason] = useState("");
  const [request, setRequest] = useState(0);
  const mutationInFlight = useRef(false);
  const scrollRef = useRef<ScrollView>(null);

  async function handleError(cause: unknown) {
    if (cause instanceof ApiError && cause.status === 401) {
      await deleteStoredToken();
      router.replace("/");
      return;
    }
    setError(
      cause instanceof Error ? cause.message : "Amalni bajarib bo'lmadi.",
    );
  }

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      setError("");
      try {
        const access = await getStoredToken();
        if (!active) return;
        if (!access) {
          router.replace("/");
          return;
        }
        const session = await getAuthSession({
          headers: { Authorization: `Bearer ${access}` },
        });
        if (!active) return;
        if (session.user.role !== "super_admin") {
          router.replace("/");
          return;
        }
        const result = await apiRequest<OrganizationList>(
          `/organizations?page=${page}&limit=${PAGE_SIZE}`,
          { headers: { Authorization: `Bearer ${access}` } },
        );
        if (active) {
          setToken(access);
          setOrganizations(result.organizations);
          setTotal(result.total);
        }
      } catch (cause) {
        if (active) await handleError(cause);
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [page, request]);

  function clearForm() {
    setName("");
    setOwnerName("");
    setPhone("");
    setPassword("");
    setShowPassword(false);
    setEditPanel(null);
    setReason("");
    setError("");
    setSelected(null);
    setCreating(false);
    Keyboard.dismiss();
    scrollRef.current?.scrollTo({ y: 0, animated: true });
  }

  async function openOrganization(item: Organization) {
    if (!token || mutationInFlight.current) return;
    mutationInFlight.current = true;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const detail = await apiRequest<Detail>(`/organizations/${item.id}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      setSelected(detail);
      setCreating(false);
      setEditPanel(null);
      setReason("");
      setName(detail.organization.name);
      setOwnerName(detail.owner?.name ?? "");
      setPhone(detail.owner?.phoneNumber ?? "");
      setPassword("");
      setShowPassword(false);
      scrollRef.current?.scrollTo({ y: 0, animated: true });
    } catch (cause) {
      await handleError(cause);
    } finally {
      mutationInFlight.current = false;
      setBusy(false);
    }
  }

  async function createOrganization() {
    if (!token || mutationInFlight.current) return;
    const phoneNumber = normalizePhone(phone);
    if (!name.trim() || !ownerName.trim()) {
      setError("Tashkilot nomi va boshliq ismini kiriting.");
      return;
    }
    if (!phoneNumber) {
      setError(
        "Telefonni 90 123 45 67 yoki +998 90 123 45 67 shaklida kiriting.",
      );
      return;
    }
    if (password.length < 5 || passwordBytes(password) > 72) {
      setError(
        "Parol kamida 5 belgi va UTF-8 formatida ko'pi bilan 72 bayt bo'lishi kerak.",
      );
      return;
    }
    mutationInFlight.current = true;
    setBusy(true);
    setError("");
    setMessage("");
    Keyboard.dismiss();
    try {
      await apiRequest("/organizations", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          name: name.trim(),
          owner: { name: ownerName.trim(), phoneNumber, password },
        }),
      });
      clearForm();
      setMessage(
        "Tashkilot va uning boshlig'i yaratildi. Boshliq telefon raqami va berilgan parol bilan kiradi.",
      );
      setPage(1);
      setRequest((value) => value + 1);
    } catch (cause) {
      await handleError(cause);
    } finally {
      mutationInFlight.current = false;
      setBusy(false);
    }
  }

  async function saveOrganizationName() {
    if (!token || !selected || mutationInFlight.current) return;
    const nextName = name.trim();
    if (!nextName) {
      setError("Tashkilot nomini kiriting.");
      return;
    }
    if (nextName === selected.organization.name) return;
    mutationInFlight.current = true;
    setBusy(true);
    setError("");
    setMessage("");
    Keyboard.dismiss();
    try {
      const result = await apiRequest<{ organization?: Organization } | null>(
        `/organizations/${selected.organization.id}`,
        {
          method: "PATCH",
          headers: { Authorization: `Bearer ${token}` },
          body: JSON.stringify({ name: nextName }),
        },
      );
      const organization = result?.organization ?? {
        ...selected.organization,
        name: nextName,
      };
      setSelected({ ...selected, organization });
      setName(organization.name);
      setOrganizations((items) =>
        items.map((item) =>
          item.id === organization.id ? organization : item,
        ),
      );
      setEditPanel(null);
      setMessage("Tashkilot nomi saqlandi.");
    } catch (cause) {
      await handleError(cause);
    } finally {
      mutationInFlight.current = false;
      setBusy(false);
    }
  }

  async function saveOwner() {
    if (!token || !selected?.owner || mutationInFlight.current) return;
    const changes: { name?: string; phoneNumber?: string; password?: string } =
      {};
    if (ownerName.trim() !== selected.owner.name) {
      if (!ownerName.trim()) {
        setError("Boshliq ismini kiriting.");
        return;
      }
      changes.name = ownerName.trim();
    }
    if (phone.trim() !== selected.owner.phoneNumber) {
      const phoneNumber = normalizePhone(phone);
      if (!phoneNumber) {
        setError(
          "Telefonni 90 123 45 67 yoki +998 90 123 45 67 shaklida kiriting.",
        );
        return;
      }
      if (phoneNumber !== selected.owner.phoneNumber)
        changes.phoneNumber = phoneNumber;
    }
    if (password) {
      if (password.length < 5 || passwordBytes(password) > 72) {
        setError(
          "Parol kamida 5 belgi va UTF-8 formatida ko'pi bilan 72 bayt bo'lishi kerak.",
        );
        return;
      }
      changes.password = password;
    }
    if (!Object.keys(changes).length) {
      setMessage("Boshliq ma'lumotlari o'zgarmagan.");
      setError("");
      return;
    }
    mutationInFlight.current = true;
    setBusy(true);
    setError("");
    setMessage("");
    Keyboard.dismiss();
    try {
      const result = await apiRequest<{ owner?: Owner } | null>(
        `/organizations/${selected.organization.id}/owner`,
        {
          method: "PATCH",
          headers: { Authorization: `Bearer ${token}` },
          body: JSON.stringify(changes),
        },
      );
      const owner = result?.owner ?? {
        ...selected.owner,
        ...(changes.name !== undefined ? { name: changes.name } : {}),
        ...(changes.phoneNumber !== undefined
          ? { phoneNumber: changes.phoneNumber }
          : {}),
      };
      setSelected({ ...selected, owner });
      setOwnerName(owner.name);
      setPhone(owner.phoneNumber);
      setPassword("");
      setShowPassword(false);
      setEditPanel(null);
      setMessage(
        changes.phoneNumber || changes.password
          ? "Boshliq ma'lumotlari saqlandi. Telefon yoki parol o'zgargani uchun boshliq qayta kirishi kerak."
          : "Boshliq ma'lumotlari saqlandi.",
      );
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 409)
        setError("Bu telefon raqami band. Boshqa raqam kiriting.");
      else await handleError(cause);
    } finally {
      mutationInFlight.current = false;
      setBusy(false);
    }
  }

  async function changeStatus() {
    if (!token || !selected || mutationInFlight.current) return;
    const status =
      selected.organization.status === "active" ? "blocked" : "active";
    if (
      status === "blocked" &&
      (!reason.trim() || reason.trim().length > 500)
    ) {
      setError("Bloklash sababini kiriting (1–500 belgi).");
      return;
    }
    mutationInFlight.current = true;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await apiRequest(`/organizations/${selected.organization.id}/status`, {
        method: "PATCH",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          status,
          ...(status === "blocked" ? { reason: reason.trim() } : {}),
        }),
      });
      setSelected({
        ...selected,
        organization: { ...selected.organization, status },
      });
      setOrganizations((items) =>
        items.map((item) =>
          item.id === selected.organization.id ? { ...item, status } : item,
        ),
      );
      setEditPanel(null);
      setReason("");
      setMessage(
        status === "blocked"
          ? "Tashkilot bloklandi. Uning barcha sessiyalari bekor qilindi."
          : "Tashkilot faollashtirildi. Foydalanuvchilar qayta kirishi kerak.",
      );
    } catch (cause) {
      await handleError(cause);
    } finally {
      mutationInFlight.current = false;
      setBusy(false);
    }
  }

  function refresh() {
    if (mutationInFlight.current || loading) return;
    setLoading(true);
    setRequest((value) => value + 1);
  }

  function beginEditing(panel: EditPanel) {
    if (!selected || mutationInFlight.current) return;
    setName(selected.organization.name);
    setOwnerName(selected.owner?.name ?? "");
    setPhone(selected.owner?.phoneNumber ?? "");
    setPassword("");
    setShowPassword(false);
    setReason("");
    setError("");
    setMessage("");
    setEditPanel(panel);
    scrollRef.current?.scrollTo({ y: 0, animated: true });
  }

  function closeEditor() {
    setEditPanel(null);
    setPassword("");
    setShowPassword(false);
    setReason("");
    setError("");
    Keyboard.dismiss();
    scrollRef.current?.scrollTo({ y: 0, animated: true });
  }

  const ownerChanged =
    !!selected?.owner &&
    (ownerName.trim() !== selected.owner.name ||
      (normalizePhone(phone) ?? phone.trim()) !== selected.owner.phoneNumber);
  const editorTitle =
    editPanel === "organization"
      ? "Tashkilot nomi"
      : editPanel === "owner"
        ? "Boshliq ma'lumotlari"
        : editPanel === "password"
          ? "Yangi parol"
          : selected?.organization.status === "active"
            ? "Tashkilotni bloklash"
            : "Tashkilotni faollashtirish";
  const saveDisabled =
    busy ||
    (editPanel === "organization" &&
      (!name.trim() || name.trim() === selected?.organization.name)) ||
    (editPanel === "owner" && !ownerChanged) ||
    (editPanel === "password" && !password) ||
    (editPanel === "status" &&
      selected?.organization.status === "active" &&
      !reason.trim());

  return (
    <KeyboardAvoidingView
      style={styles.screen}
      behavior={Platform.OS === "ios" ? "padding" : "height"}
    >
      <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
        <Pressable
          disabled={busy}
          onPress={() => {
            if (editPanel) closeEditor();
            else if (creating || selected) {
              clearForm();
              setMessage("");
            } else router.replace("/");
          }}
          style={styles.back}
          accessibilityRole="button"
          accessibilityLabel={
            editPanel
              ? "Tashkilotga qaytish"
              : creating || selected
                ? "Tashkilotlar ro'yxatiga qaytish"
                : "Bosh sahifaga qaytish"
          }
        >
          <Text style={styles.link}>
            ‹{" "}
            {editPanel
              ? "Tashkilotga qaytish"
              : creating || selected
                ? "Tashkilotlar"
                : "Bosh sahifa"}
          </Text>
        </Pressable>
        <Text style={styles.eyebrow}>
          {selected ? "TASHKILOT" : "SUPER ADMIN"}
        </Text>
        <Text style={styles.title}>
          {creating
            ? "Yangi tashkilot"
            : editPanel
              ? editorTitle
              : selected
                ? selected.organization.name
                : "Tashkilotlar"}
        </Text>
      </View>
      <ScrollView
        ref={scrollRef}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[
          styles.content,
          { paddingBottom: insets.bottom + 28 },
        ]}
        refreshControl={
          !creating && !selected ? (
            <PullRefreshControl refreshing={loading} onRefresh={refresh} />
          ) : undefined
        }
      >
        {(!selected || editPanel) && (
          <Text style={styles.subtitle}>
            {creating
              ? "Tashkilot va uning yagona boshlig'ini birga qo'shing."
              : editPanel === "organization"
                ? "Tashkilotning yangi nomini kiriting."
                : editPanel === "owner"
                  ? "Boshliqning ismi yoki telefon raqamini yangilang."
                  : editPanel === "password"
                    ? "Boshliq uchun yangi kirish parolini belgilang."
                    : editPanel === "status"
                      ? selected?.organization.name
                      : "Tashkilotlarni ko'ring va yangi tashkilot qo'shing."}
          </Text>
        )}
        {!!message && (
          <Text style={styles.success} accessibilityRole="alert">
            {message}
          </Text>
        )}
        {!!error && (
          <View style={styles.notice}>
            <Text style={styles.error} accessibilityRole="alert">
              {error}
            </Text>
            {!creating && !selected && (
              <Pressable
                onPress={refresh}
                disabled={loading || busy}
                style={styles.back}
                accessibilityRole="button"
              >
                <Text style={styles.link}>Qayta yuklash</Text>
              </Pressable>
            )}
          </View>
        )}
        {creating ? (
          <>
            <View style={styles.card}>
              <Text style={styles.sectionTitle}>Tashkilot</Text>
              <Text style={styles.label}>Tashkilot nomi</Text>
              <TextInput
                style={styles.input}
                value={name}
                onChangeText={setName}
                editable={!busy}
                autoCapitalize="words"
                placeholder="Masalan, Oson Savdo"
                accessibilityLabel="Tashkilot nomi"
              />
            </View>
            <View style={styles.card}>
              <Text style={styles.sectionTitle}>Tashkilot boshlig'i</Text>
              <Text style={styles.label}>Ism-familiya</Text>
              <TextInput
                style={styles.input}
                value={ownerName}
                onChangeText={setOwnerName}
                editable={!busy}
                autoCapitalize="words"
                placeholder="Boshliqning ism-familiyasi"
                accessibilityLabel="Boshliqning ism-familiyasi"
              />
              <Text style={styles.label}>Telefon raqami</Text>
              <TextInput
                style={styles.input}
                value={phone}
                onChangeText={setPhone}
                editable={!busy}
                keyboardType="phone-pad"
                autoComplete="tel"
                placeholder="+998 90 123 45 67"
                accessibilityLabel="Boshliq telefon raqami"
              />
              <Text style={styles.muted}>
                Bu raqam boshliqning kirish raqami bo'ladi.
              </Text>
              <Text style={styles.label}>Parol</Text>
              <TextInput
                style={styles.input}
                value={password}
                onChangeText={setPassword}
                editable={!busy}
                secureTextEntry={!showPassword}
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="new-password"
                placeholder="Kamida 5 belgi"
                accessibilityLabel="Boshliq uchun parol"
              />
              <Pressable
                style={styles.back}
                disabled={busy}
                onPress={() => setShowPassword((value) => !value)}
                accessibilityRole="button"
              >
                <Text style={styles.link}>
                  {showPassword ? "Parolni yashirish" : "Parolni ko'rsatish"}
                </Text>
              </Pressable>
            </View>
            <Pressable
              style={[styles.primary, busy && styles.disabled]}
              disabled={busy}
              onPress={() => void createOrganization()}
              accessibilityRole="button"
            >
              <Text style={styles.primaryText}>
                {busy ? "Yaratilmoqda..." : "Tashkilot va boshliqni yaratish"}
              </Text>
            </Pressable>
          </>
        ) : selected ? (
          <>
            {!editPanel ? (
              <>
                <View style={styles.card}>
                  <View style={styles.row}>
                    <Text style={styles.sectionTitle}>Tashkilot</Text>
                    <Text
                      style={[
                        styles.badge,
                        selected.organization.status === "active"
                          ? styles.active
                          : styles.blocked,
                      ]}
                    >
                      {selected.organization.status === "active"
                        ? "Faol"
                        : "Bloklangan"}
                    </Text>
                  </View>
                  <Text style={styles.detailLabel}>Tashkilot nomi</Text>
                  <Text style={styles.detailValue}>
                    {selected.organization.name}
                  </Text>
                  <Pressable
                    style={styles.secondary}
                    disabled={busy}
                    onPress={() => beginEditing("organization")}
                    accessibilityRole="button"
                  >
                    <Text style={styles.link}>Nomini o'zgartirish</Text>
                  </Pressable>
                </View>
                <View style={styles.card}>
                  <Text style={styles.sectionTitle}>Boshliq</Text>
                  {selected.owner ? (
                    <>
                      <Text style={styles.detailLabel}>Ism-familiya</Text>
                      <Text style={styles.detailValue}>
                        {selected.owner.name}
                      </Text>
                      <Text style={styles.detailLabel}>
                        Telefon · kirish raqami
                      </Text>
                      <Text style={styles.detailValue}>
                        {formatPhone(selected.owner.phoneNumber)}
                      </Text>
                      <Pressable
                        style={styles.secondary}
                        disabled={busy}
                        onPress={() => beginEditing("owner")}
                        accessibilityRole="button"
                      >
                        <Text style={styles.link}>
                          Ma'lumotlarni tahrirlash
                        </Text>
                      </Pressable>
                      <Pressable
                        style={styles.settingRow}
                        disabled={busy}
                        onPress={() => beginEditing("password")}
                        accessibilityRole="button"
                        accessibilityLabel="Boshliq parolini almashtirish"
                      >
                        <Text style={styles.settingText}>
                          Parolni almashtirish
                        </Text>
                        <Text style={styles.chevron}>›</Text>
                      </Pressable>
                    </>
                  ) : (
                    <Text style={styles.muted}>
                      Boshliq ma'lumoti mavjud emas.
                    </Text>
                  )}
                </View>
                <View style={styles.statusCard}>
                  <Text style={styles.sectionTitle}>Kirishni boshqarish</Text>
                  <Text style={styles.muted}>
                    {selected.organization.status === "active"
                      ? "Boshliq va xodimlar ilovaga kira oladi."
                      : "Boshliq va xodimlarning kirishi bloklangan."}
                  </Text>
                  <Pressable
                    style={[
                      styles.secondary,
                      selected.organization.status === "active" &&
                        styles.dangerOutline,
                    ]}
                    disabled={busy}
                    onPress={() => beginEditing("status")}
                    accessibilityRole="button"
                  >
                    <Text
                      style={[
                        styles.link,
                        selected.organization.status === "active" &&
                          styles.dangerText,
                      ]}
                    >
                      {selected.organization.status === "active"
                        ? "Kirishni bloklash"
                        : "Kirishni faollashtirish"}
                    </Text>
                  </Pressable>
                </View>
              </>
            ) : (
              <>
                <View style={styles.card}>
                  {editPanel === "organization" && (
                    <>
                      <Text style={styles.label}>Tashkilot nomi</Text>
                      <TextInput
                        style={styles.input}
                        value={name}
                        onChangeText={setName}
                        editable={!busy}
                        autoCapitalize="words"
                        accessibilityLabel="Tashkilot nomini tahrirlash"
                      />
                    </>
                  )}
                  {editPanel === "owner" && (
                    <>
                      <Text style={styles.label}>Ism-familiya</Text>
                      <TextInput
                        style={styles.input}
                        value={ownerName}
                        onChangeText={setOwnerName}
                        editable={!busy}
                        autoCapitalize="words"
                        accessibilityLabel="Boshliq ism-familiyasini tahrirlash"
                      />
                      <Text style={styles.label}>Telefon raqami</Text>
                      <TextInput
                        style={styles.input}
                        value={phone}
                        onChangeText={setPhone}
                        editable={!busy}
                        keyboardType="phone-pad"
                        autoComplete="tel"
                        placeholder="+998 90 123 45 67"
                        accessibilityLabel="Boshliq telefon raqamini tahrirlash"
                      />
                      <Text style={styles.hint}>
                        Telefon o'zgarsa, boshliq yangi raqam bilan qayta
                        kiradi.
                      </Text>
                    </>
                  )}
                  {editPanel === "password" && (
                    <>
                      <Text style={styles.label}>Yangi parol</Text>
                      <TextInput
                        style={styles.input}
                        value={password}
                        onChangeText={setPassword}
                        editable={!busy}
                        secureTextEntry={!showPassword}
                        autoCapitalize="none"
                        autoCorrect={false}
                        autoComplete="new-password"
                        placeholder="Kamida 5 belgi"
                        accessibilityLabel="Boshliqning yangi paroli"
                      />
                      <Pressable
                        style={styles.back}
                        disabled={busy}
                        onPress={() => setShowPassword((value) => !value)}
                        accessibilityRole="button"
                      >
                        <Text style={styles.link}>
                          {showPassword
                            ? "Parolni yashirish"
                            : "Parolni ko'rsatish"}
                        </Text>
                      </Pressable>
                      <Text style={styles.hint}>
                        Saqlangandan keyin boshliq yangi parol bilan qayta
                        kiradi.
                      </Text>
                    </>
                  )}
                  {editPanel === "status" && (
                    <>
                      <Text style={styles.sectionTitle}>
                        {selected.organization.status === "active"
                          ? "Kirish bloklansinmi?"
                          : "Kirish faollashtirilsinmi?"}
                      </Text>
                      <Text style={styles.muted}>
                        {selected.organization.status === "active"
                          ? "Boshliq va barcha xodimlar hisobdan chiqariladi. Tashkilot ma'lumotlari saqlanadi va sizga ko'rinadi."
                          : "Boshliq va xodimlar qayta login qilib, ishni davom ettirishi mumkin."}
                      </Text>
                      {selected.organization.status === "active" && (
                        <>
                          <Text style={styles.label}>Bloklash sababi</Text>
                          <TextInput
                            style={[styles.input, styles.reason]}
                            value={reason}
                            onChangeText={setReason}
                            editable={!busy}
                            maxLength={500}
                            multiline
                            placeholder="Masalan, shartnoma to'xtatilgan"
                            accessibilityLabel="Tashkilotni bloklash sababi"
                          />
                        </>
                      )}
                    </>
                  )}
                </View>
                <Pressable
                  style={[
                    styles.primary,
                    editPanel === "status" &&
                      (selected.organization.status === "active"
                        ? styles.danger
                        : styles.activate),
                    saveDisabled && styles.disabled,
                  ]}
                  disabled={saveDisabled}
                  onPress={() => {
                    if (editPanel === "organization")
                      void saveOrganizationName();
                    else if (editPanel === "status") void changeStatus();
                    else void saveOwner();
                  }}
                  accessibilityRole="button"
                >
                  <Text style={styles.primaryText}>
                    {busy
                      ? "Saqlanmoqda..."
                      : editPanel === "status"
                        ? selected.organization.status === "active"
                          ? "Ha, kirishni bloklash"
                          : "Ha, faollashtirish"
                        : "O'zgarishlarni saqlash"}
                  </Text>
                </Pressable>
                <Pressable
                  style={styles.cancelButton}
                  disabled={busy}
                  onPress={closeEditor}
                  accessibilityRole="button"
                >
                  <Text style={styles.cancelText}>Bekor qilish</Text>
                </Pressable>
              </>
            )}
          </>
        ) : (
          <>
            <Pressable
              style={[
                styles.primary,
                (loading || busy || !token) && styles.disabled,
              ]}
              disabled={loading || busy || !token}
              onPress={() => {
                clearForm();
                setMessage("");
                setCreating(true);
              }}
              accessibilityRole="button"
            >
              <Text style={styles.primaryText}>
                + Tashkilot va boshliq qo'shish
              </Text>
            </Pressable>
            {loading ? (
              <View style={styles.loading}>
                <LoadingMark size={72} />
              </View>
            ) : (
              <>
                {!error && (
                  <Text style={styles.muted}>Jami: {total} ta tashkilot</Text>
                )}
                {!error && organizations.length === 0 && (
                  <View style={styles.card}>
                    <Text style={styles.cardTitle}>
                      Hozircha tashkilot yo'q
                    </Text>
                    <Text style={styles.muted}>
                      Birinchi tashkilot va uning boshlig'ini qo'shishdan
                      boshlang.
                    </Text>
                  </View>
                )}
                {organizations.map((item) => (
                  <Pressable
                    key={item.id}
                    disabled={busy}
                    style={[styles.card, busy && styles.disabled]}
                    onPress={() => void openOrganization(item)}
                    accessibilityRole="button"
                    accessibilityLabel={`${item.name}, ${item.status === "active" ? "faol" : "bloklangan"}`}
                  >
                    <View style={styles.row}>
                      <Text style={styles.cardTitle}>{item.name}</Text>
                      <Text
                        style={[
                          styles.badge,
                          item.status === "active"
                            ? styles.active
                            : styles.blocked,
                        ]}
                      >
                        {item.status === "active" ? "Faol" : "Bloklangan"}
                      </Text>
                    </View>
                    <Text style={styles.muted}>
                      Tashkilot va boshliqni ko'rish ›
                    </Text>
                  </Pressable>
                ))}
                {total > PAGE_SIZE && (
                  <View style={styles.pagination}>
                    <Pressable
                      disabled={page === 1 || busy}
                      style={[
                        styles.pageButton,
                        (page === 1 || busy) && styles.disabled,
                      ]}
                      onPress={() => {
                        setLoading(true);
                        setPage((value) => value - 1);
                      }}
                      accessibilityRole="button"
                    >
                      <Text style={styles.link}>Oldingi</Text>
                    </Pressable>
                    <Text style={styles.muted}>
                      {page} / {Math.max(1, Math.ceil(total / PAGE_SIZE))}
                    </Text>
                    <Pressable
                      disabled={page * PAGE_SIZE >= total || busy}
                      style={[
                        styles.pageButton,
                        (page * PAGE_SIZE >= total || busy) && styles.disabled,
                      ]}
                      onPress={() => {
                        setLoading(true);
                        setPage((value) => value + 1);
                      }}
                      accessibilityRole="button"
                    >
                      <Text style={styles.link}>Keyingi</Text>
                    </Pressable>
                  </View>
                )}
              </>
            )}
          </>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#F6F8FB" },
  header: {
    paddingHorizontal: 20,
    paddingBottom: 16,
    backgroundColor: "#FFFFFF",
    borderBottomWidth: 1,
    borderBottomColor: "#E3E9F0",
  },
  content: {
    paddingHorizontal: 20,
    maxWidth: 640,
    width: "100%",
    alignSelf: "center",
  },
  back: {
    alignSelf: "flex-start",
    minHeight: 44,
    paddingVertical: 12,
    justifyContent: "center",
  },
  link: { color: "#1677D2", fontSize: 15, fontWeight: "700" },
  eyebrow: {
    color: "#1677D2",
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 1.5,
  },
  title: { color: "#172536", fontSize: 24, fontWeight: "800", marginTop: 6 },
  subtitle: {
    color: "#627184",
    fontSize: 15,
    lineHeight: 22,
    marginTop: 18,
    marginBottom: 12,
  },
  loading: { alignItems: "center", paddingVertical: 40 },
  notice: { marginTop: 12 },
  error: { color: "#B42331", lineHeight: 21 },
  success: {
    color: "#12664E",
    backgroundColor: "#E3F5EE",
    padding: 14,
    borderRadius: 12,
    lineHeight: 22,
    marginTop: 12,
  },
  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    padding: 18,
    marginTop: 14,
    borderWidth: 1,
    borderColor: "#E3E9F0",
  },
  statusCard: { paddingHorizontal: 4, paddingTop: 24, paddingBottom: 8 },
  detailLabel: {
    color: "#627184",
    fontSize: 12,
    marginTop: 12,
    marginBottom: 5,
  },
  detailValue: {
    color: "#172536",
    fontSize: 17,
    fontWeight: "600",
    lineHeight: 25,
  },
  secondary: {
    minHeight: 46,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#D7E6F6",
    backgroundColor: "#F3F8FE",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginTop: 16,
  },
  settingRow: {
    minHeight: 48,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderTopWidth: 1,
    borderTopColor: "#EDF1F6",
    marginTop: 16,
    paddingTop: 10,
    gap: 12,
  },
  settingText: {
    color: "#33465C",
    fontSize: 14,
    fontWeight: "600",
    flexShrink: 1,
  },
  chevron: { color: "#8795A6", fontSize: 24 },
  hint: { color: "#627184", fontSize: 13, lineHeight: 20, marginTop: 14 },
  dangerOutline: { borderColor: "#EBCDD0", backgroundColor: "#FFF8F8" },
  dangerText: { color: "#B42331" },
  cancelButton: {
    minHeight: 48,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 6,
  },
  cancelText: { color: "#627184", fontSize: 15, fontWeight: "600" },
  cardTitle: {
    color: "#172536",
    fontSize: 17,
    fontWeight: "700",
    flexShrink: 1,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  badge: {
    overflow: "hidden",
    borderRadius: 8,
    paddingHorizontal: 9,
    paddingVertical: 5,
    fontSize: 12,
    fontWeight: "700",
  },
  active: { color: "#12664E", backgroundColor: "#E3F5EE" },
  blocked: { color: "#A1343C", backgroundColor: "#FCE9EA" },
  muted: { color: "#627184", fontSize: 14, lineHeight: 21, marginTop: 8 },
  sectionTitle: {
    color: "#172536",
    fontSize: 19,
    fontWeight: "800",
    marginBottom: 8,
  },
  label: {
    color: "#33465C",
    fontSize: 14,
    fontWeight: "700",
    marginTop: 12,
    marginBottom: 8,
  },
  input: {
    minHeight: 50,
    borderWidth: 1,
    borderColor: "#CCD7E3",
    backgroundColor: "#FFFFFF",
    borderRadius: 10,
    paddingHorizontal: 12,
    color: "#172536",
    fontSize: 16,
  },
  reason: { minHeight: 96, paddingVertical: 12, textAlignVertical: "top" },
  primary: {
    minHeight: 50,
    borderRadius: 12,
    backgroundColor: "#1677D2",
    paddingHorizontal: 16,
    paddingVertical: 14,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 16,
  },
  primaryText: {
    color: "#FFFFFF",
    fontSize: 15,
    fontWeight: "700",
    textAlign: "center",
  },
  disabled: { opacity: 0.5 },
  danger: { backgroundColor: "#B42331" },
  activate: { backgroundColor: "#16805E" },
  pagination: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 20,
  },
  pageButton: { minHeight: 44, padding: 10, justifyContent: "center" },
});
