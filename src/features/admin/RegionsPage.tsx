import { router, useFocusEffect, type Href } from "expo-router";
import { SymbolView } from "expo-symbols";
import { useCallback, useRef, useState } from "react";
import {
    FlatList,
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
import { ApiError, getAuthSession } from "./api";
import FullScreenLoading, {
    type DeleteConfirmation,
} from "./FullScreenLoading";
import LoadingMark from "./LoadingMark";
import NotificationShortcuts from "./NotificationShortcuts";
import { PullRefreshControl } from "./PullRefresh";
import { canViewRegionHistory } from "./regionAudit";
import {
    createRegion,
    deleteRegion,
    getRegions,
    regionPayload,
    updateRegion,
    type ManagedRegion,
} from "./regions";
import { deleteStoredToken, getStoredToken } from "./session";

export default function RegionsPage() {
  const insets = useSafeAreaInsets();
  const [regions, setRegions] = useState<ManagedRegion[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [error, setError] = useState("");
  const [canManage, setCanManage] = useState(false);
  const [canViewHistory, setCanViewHistory] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<ManagedRegion | null>(null);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [formError, setFormError] = useState("");
  const [busy, setBusy] = useState(false);
  const [busyMessage, setBusyMessage] = useState("Saqlanmoqda…");
  const inFlight = useRef(false);
  const [confirmation, setConfirmation] = useState<DeleteConfirmation | null>(
    null,
  );
  const [success, setSuccess] = useState<{
    id: number;
    message: string;
  } | null>(null);
  const successSequence = useRef(0);
  const dismissSuccess = useCallback(
    (id: number) =>
      setSuccess((current) => (current?.id === id ? null : current)),
    [],
  );

  const expire = useCallback(async () => {
    await deleteStoredToken();
    router.replace("/");
  }, []);

  useFocusEffect(
    useCallback(() => {
      void refreshKey;
      let active = true;
      setLoading(true);
      setError("");
      const timer = setTimeout(
        () => {
          void (async () => {
            try {
              const token = await getStoredToken();
              if (!token) {
                router.replace("/");
                return;
              }
              const { user } = await getAuthSession({
                headers: { Authorization: `Bearer ${token}` },
              });
              if (
                !canViewRegionHistory(user.accountRole) &&
                !(user.accountRole === "employee" && user.activeMode)
              ) {
                router.replace("/");
                return;
              }
              if (active) {
                setCanManage(user.accountRole !== "super_admin");
                setCanViewHistory(canViewRegionHistory(user.accountRole));
              }
              const result = await getRegions(token, search);
              if (active) setRegions(result.regions);
            } catch (cause) {
              if (!active) return;
              if (cause instanceof ApiError && cause.status === 401)
                await expire();
              else
                setError(
                  cause instanceof Error
                    ? cause.message
                    : "Hududlarni yuklab bo'lmadi.",
                );
            } finally {
              if (active) {
                setLoading(false);
                setRefreshing(false);
              }
            }
          })();
        },
        search.trim() ? 300 : 0,
      );
      return () => {
        active = false;
        clearTimeout(timer);
      };
    }, [search, refreshKey, expire]),
  );

  function openForm(region: ManagedRegion | null = null) {
    if (!canManage) return;
    setEditing(region);
    setName(region?.name ?? "");
    setDescription(region?.description ?? "");
    setFormError("");
    setSuccess(null);
    setFormOpen(true);
  }

  function closeForm() {
    if (inFlight.current) return;
    Keyboard.dismiss();
    setFormOpen(false);
    setEditing(null);
    setFormError("");
  }

  function showSuccess(message: string) {
    setSuccess({ id: ++successSequence.current, message });
  }

  async function save() {
    if (inFlight.current || !canManage) return;
    setFormError("");
    try {
      regionPayload(name, description);
    } catch (cause) {
      setFormError(
        cause instanceof Error ? cause.message : "Ma'lumotlarni tekshiring.",
      );
      return;
    }
    Keyboard.dismiss();
    inFlight.current = true;
    setBusyMessage(editing ? "Hudud yangilanmoqda…" : "Hudud yaratilmoqda…");
    setBusy(true);
    try {
      const token = await getStoredToken();
      if (!token) {
        await expire();
        return;
      }
      if (editing) await updateRegion(token, editing.id, name, description);
      else await createRegion(token, name, description);
      setFormOpen(false);
      setEditing(null);
      setSearch("");
      setRefreshKey((current) => current + 1);
      showSuccess(editing ? "Hudud yangilandi." : "Hudud yaratildi.");
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 401) await expire();
      else
        setFormError(
          cause instanceof Error ? cause.message : "Hududni saqlab bo'lmadi.",
        );
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  async function remove(region: ManagedRegion) {
    if (inFlight.current || !canManage) return;
    inFlight.current = true;
    setConfirmation(null);
    setSuccess(null);
    setError("");
    setBusyMessage("Hudud o'chirilmoqda…");
    setBusy(true);
    try {
      const token = await getStoredToken();
      if (!token) {
        await expire();
        return;
      }
      await deleteRegion(token, region.id);
      setRegions((current) => current.filter((item) => item.id !== region.id));
      setRefreshKey((current) => current + 1);
      showSuccess("Hudud o'chirildi.");
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 401) await expire();
      else
        setError(
          cause instanceof Error ? cause.message : "Hududni o'chirib bo'lmadi.",
        );
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  function refresh() {
    if (inFlight.current || loading || refreshing) return;
    setRefreshing(true);
    setRefreshKey((current) => current + 1);
  }

  return (
    <FullScreenLoading
      active={busy || refreshing}
      message={busy ? busyMessage : "Yangilanmoqda…"}
      confirmation={confirmation}
      onCancelConfirmation={() => setConfirmation(null)}
      successToast={success}
      onSuccessDismiss={dismissSuccess}
    >
      <KeyboardAvoidingView
        style={styles.screen}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <View style={[styles.header, { paddingTop: insets.top + 6 }]}>
          <View style={styles.headerRow}>
            <Pressable
              onPress={() =>
                formOpen
                  ? closeForm()
                  : router.canGoBack()
                    ? router.back()
                    : router.replace("/")
              }
              disabled={busy}
              style={styles.back}
              accessibilityRole="button"
            >
              <Text style={styles.link}>‹ Orqaga</Text>
            </Pressable>
            {!formOpen && (
              <View style={styles.headerActions}>
                {canViewHistory && (
                  <Pressable
                    onPress={() => router.push("/regions/history" as Href)}
                    style={styles.historyButton}
                    accessibilityRole="button"
                    accessibilityLabel="Barcha hududlar tarixi"
                  >
                    <SymbolView
                      name={{
                        ios: "clock.arrow.circlepath",
                        android: "history",
                        web: "history",
                      }}
                      size={18}
                      tintColor="#7654B5"
                    />
                    <Text style={styles.historyText}>Tarix</Text>
                  </Pressable>
                )}
                {canManage && (
                  <Pressable
                    onPress={() => openForm()}
                    disabled={busy}
                    style={styles.addButton}
                    accessibilityRole="button"
                  >
                    <SymbolView
                      name={{ ios: "plus", android: "add", web: "add" }}
                      size={18}
                      tintColor="#FFFFFF"
                    />
                    <Text style={styles.addText}>Yangi hudud</Text>
                  </Pressable>
                )}
              </View>
            )}
          </View>
          <Text style={styles.title}>
            {formOpen
              ? editing
                ? "Hududni tahrirlash"
                : "Yangi hudud"
              : "Hududlar boshqaruvi"}
          </Text>
          <Text style={styles.subtitle}>
            {formOpen
              ? "Hudud nomi va izohini kiriting."
              : canManage
                ? "Tashkilotingiz hududlarini qo'shing va boshqaring."
                : "Hududlarni va ular bo'yicha amallar tarixini ko'ring."}
          </Text>
        </View>
        {formOpen ? (
          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={[
              styles.content,
              { paddingBottom: insets.bottom + 24 },
            ]}
          >
            <View style={styles.formCard}>
              <View style={styles.regionIcon}>
                <SymbolView
                  name={{ ios: "map.fill", android: "map", web: "map" }}
                  tintColor="#188064"
                  size={26}
                />
              </View>
              <Text style={styles.label}>Hudud nomi *</Text>
              <TextInput
                value={name}
                onChangeText={(value) => {
                  setName(value);
                  setFormError("");
                }}
                maxLength={100}
                editable={!busy}
                placeholder="Masalan, Chilonzor"
                placeholderTextColor="#9AA6B5"
                style={styles.input}
                accessibilityLabel="Hudud nomi"
                autoCapitalize="sentences"
              />
              <Text style={styles.label}>Izoh</Text>
              <TextInput
                value={description}
                onChangeText={(value) => {
                  setDescription(value);
                  setFormError("");
                }}
                maxLength={1000}
                editable={!busy}
                placeholder="Hudud haqida qo'shimcha ma'lumot"
                placeholderTextColor="#9AA6B5"
                style={[styles.input, styles.descriptionInput]}
                multiline
                textAlignVertical="top"
                accessibilityLabel="Hudud izohi"
              />
              <Text style={styles.counter}>{description.length} / 1000</Text>
              {!!formError && (
                <Text style={styles.error} accessibilityRole="alert">
                  {formError}
                </Text>
              )}
              <Pressable
                onPress={() => void save()}
                disabled={busy}
                style={styles.saveButton}
                accessibilityRole="button"
              >
                <Text style={styles.addText}>
                  {editing ? "O'zgarishlarni saqlash" : "Hududni yaratish"}
                </Text>
              </Pressable>
              <Pressable
                onPress={closeForm}
                disabled={busy}
                style={styles.cancelButton}
                accessibilityRole="button"
              >
                <Text style={styles.link}>Bekor qilish</Text>
              </Pressable>
            </View>
          </ScrollView>
        ) : (
          <FlatList
            data={loading ? [] : regions}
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
                {canManage && (
                  <NotificationShortcuts
                    only="regions"
                    refreshKey={refreshKey}
                  />
                )}
                <TextInput
                  value={search}
                  onChangeText={setSearch}
                  maxLength={100}
                  placeholder="Hudud nomini qidiring"
                  placeholderTextColor="#9AA6B5"
                  style={styles.search}
                  accessibilityLabel="Hudud qidirish"
                  autoCorrect={false}
                />
                {!loading && (
                  <Text style={styles.muted}>
                    {regions.length} ta hudud
                    {search.trim() ? " topildi" : " mavjud"}
                  </Text>
                )}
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
                      <Text style={styles.link}>Qayta yuklash</Text>
                    </Pressable>
                  </View>
                )}
              </View>
            }
            renderItem={({ item }) => (
              <View style={styles.card}>
                <View style={styles.cardTop}>
                  <View style={styles.regionIcon}>
                    <SymbolView
                      name={{
                        ios: "mappin.and.ellipse",
                        android: "location_on",
                        web: "location_on",
                      }}
                      size={23}
                      tintColor="#188064"
                    />
                  </View>
                  <Text style={styles.regionName}>{item.name}</Text>
                </View>
                {!!item.description?.trim() && (
                  <Text style={styles.regionDescription}>
                    {item.description}
                  </Text>
                )}
                <View style={styles.actions}>
                  {canManage && (
                    <>
                      <Pressable
                        onPress={() => openForm(item)}
                        disabled={busy}
                        style={styles.editButton}
                        accessibilityRole="button"
                        accessibilityLabel={`${item.name} hududini tahrirlash`}
                      >
                        <SymbolView
                          name={{ ios: "pencil", android: "edit", web: "edit" }}
                          size={17}
                          tintColor="#1677D2"
                        />
                        <Text style={styles.link}>Tahrirlash</Text>
                      </Pressable>
                      <Pressable
                        onPress={() =>
                          setConfirmation({
                            message: "Hududni o'chirasizmi?",
                            subject: item.name,
                            detail:
                              "Mijoz yoki kunlik reja biriktirilgan hududni o'chirib bo'lmaydi.",
                            onConfirm: () => {
                              void remove(item);
                            },
                          })
                        }
                        disabled={busy}
                        style={styles.deleteButton}
                        accessibilityRole="button"
                        accessibilityLabel={`${item.name} hududini o'chirish`}
                      >
                        <SymbolView
                          name={{
                            ios: "trash",
                            android: "delete",
                            web: "delete",
                          }}
                          size={17}
                          tintColor="#C3333D"
                        />
                        <Text style={styles.deleteText}>O'chirish</Text>
                      </Pressable>
                    </>
                  )}
                  {canViewHistory && (
                    <Pressable
                      onPress={() =>
                        router.push({
                          pathname: "/regions/history",
                          params: { regionId: item.id, regionName: item.name },
                        } as Href)
                      }
                      style={styles.regionHistory}
                      accessibilityRole="button"
                      accessibilityLabel={`${item.name} hududining tarixi`}
                    >
                      <SymbolView
                        name={{
                          ios: "clock.arrow.circlepath",
                          android: "history",
                          web: "history",
                        }}
                        size={18}
                        tintColor="#7654B5"
                      />
                      <Text style={styles.historyText}>Amallar tarixi</Text>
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
                    name={{ ios: "map", android: "map", web: "map" }}
                    tintColor="#9AA6B5"
                    size={42}
                  />
                  <Text style={styles.emptyTitle}>Hudud topilmadi</Text>
                  <Text style={styles.emptyText}>
                    {search.trim()
                      ? "Boshqa nom bilan qidiring."
                      : canManage
                        ? "“Yangi hudud” tugmasi orqali birinchi hududni qo'shing."
                        : "Avvalgi amallarni “Tarix” bo'limida ko'rishingiz mumkin."}
                  </Text>
                </View>
              ) : null
            }
          />
        )}
      </KeyboardAvoidingView>
    </FullScreenLoading>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#F6F8FB" },
  header: {
    paddingHorizontal: 18,
    paddingBottom: 18,
    backgroundColor: "#FFFFFF",
    borderBottomWidth: 1,
    borderBottomColor: "#E8EDF4",
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    marginBottom: 10,
  },
  headerActions: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 8,
    flexShrink: 1,
    justifyContent: "flex-end",
  },
  historyButton: {
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 10,
    borderRadius: 11,
    backgroundColor: "#F0EAFC",
  },
  historyText: { color: "#7654B5", fontSize: 13, fontWeight: "700" },
  regionHistory: {
    width: "100%",
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    borderRadius: 10,
    backgroundColor: "#F5F0FD",
  },
  back: { minHeight: 44, justifyContent: "center", alignSelf: "flex-start" },
  link: { color: "#1677D2", fontSize: 14, fontWeight: "700" },
  addButton: {
    flexDirection: "row",
    gap: 6,
    alignItems: "center",
    justifyContent: "center",
    minHeight: 44,
    paddingHorizontal: 13,
    backgroundColor: "#1677D2",
    borderRadius: 11,
  },
  addText: { color: "#FFFFFF", fontSize: 14, fontWeight: "700" },
  title: { color: "#172536", fontSize: 26, fontWeight: "800" },
  subtitle: { color: "#627184", fontSize: 14, lineHeight: 21, marginTop: 7 },
  content: { padding: 18, maxWidth: 640, width: "100%", alignSelf: "center" },
  listHeader: { gap: 14, marginBottom: 16 },
  search: {
    minHeight: 48,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: "#DDE5EE",
    borderRadius: 12,
    backgroundColor: "#FFFFFF",
    color: "#172536",
    fontSize: 15,
  },
  muted: { color: "#627184", fontSize: 13 },
  separator: { height: 12 },
  card: {
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#E4EAF1",
    borderRadius: 16,
    padding: 16,
    gap: 12,
  },
  cardTop: { flexDirection: "row", alignItems: "center", gap: 12 },
  regionIcon: {
    width: 44,
    height: 44,
    borderRadius: 13,
    backgroundColor: "#E3F5EE",
    justifyContent: "center",
    alignItems: "center",
  },
  regionName: {
    flex: 1,
    color: "#172536",
    fontSize: 17,
    lineHeight: 24,
    fontWeight: "700",
  },
  regionDescription: { color: "#627184", fontSize: 14, lineHeight: 22 },
  actions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
    borderTopWidth: 1,
    borderTopColor: "#EDF1F5",
    paddingTop: 12,
  },
  editButton: {
    flex: 1,
    minWidth: 118,
    minHeight: 44,
    flexDirection: "row",
    gap: 7,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: "#E9F3FF",
    borderRadius: 10,
  },
  deleteButton: {
    flex: 1,
    minWidth: 118,
    minHeight: 44,
    flexDirection: "row",
    gap: 7,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: "#FFF2F2",
    borderRadius: 10,
  },
  deleteText: { color: "#C3333D", fontSize: 14, fontWeight: "700" },
  formCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    padding: 18,
    borderWidth: 1,
    borderColor: "#E4EAF1",
    gap: 12,
  },
  label: { color: "#172536", fontSize: 14, fontWeight: "700", marginTop: 6 },
  input: {
    minHeight: 48,
    borderWidth: 1,
    borderColor: "#DDE5EE",
    borderRadius: 11,
    paddingHorizontal: 13,
    paddingVertical: 12,
    fontSize: 15,
    color: "#172536",
  },
  descriptionInput: { minHeight: 120 },
  counter: { alignSelf: "flex-end", color: "#8B99AA", fontSize: 12 },
  saveButton: {
    minHeight: 48,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: "#1677D2",
    borderRadius: 11,
    marginTop: 4,
  },
  cancelButton: {
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  empty: { alignItems: "center", paddingVertical: 40, gap: 14 },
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
});
