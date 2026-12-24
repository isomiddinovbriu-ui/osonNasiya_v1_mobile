import { router } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { ApiError, apiRequest, getAuthSession, type User } from "./api";
import FullScreenLoading, {
    type DeleteConfirmation,
} from "./FullScreenLoading";
import LoadingMark from "./LoadingMark";
import { PullRefreshControl } from "./PullRefresh";
import { deleteStoredToken, getStoredToken } from "./session";
import StaffManagement from "./StaffManagement";

export default function StaffPage() {
  const [token, setToken] = useState<string | null>(null);
  const [viewerRole, setViewerRole] = useState<User["role"] | null>(null);
  const [allStaff, setAllStaff] = useState<User[]>([]);
  const [checking, setChecking] = useState(true);
  const [error, setError] = useState("");
  const [mutationBusy, setMutationBusy] = useState(false);
  const [deleteConfirmation, setDeleteConfirmation] =
    useState<DeleteConfirmation | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshRequest, setRefreshRequest] = useState(0);
  const [createRequest, setCreateRequest] = useState(0);
  const [sessionRequest, setSessionRequest] = useState(0);
  const [successToast, setSuccessToast] = useState<{
    id: number;
    message: string;
  } | null>(null);
  const successSequence = useRef(0);
  const showSuccess = useCallback((message: string) => {
    setSuccessToast({ id: ++successSequence.current, message });
  }, []);
  const dismissSuccess = useCallback((id: number) => {
    setSuccessToast((current) => (current?.id === id ? null : current));
  }, []);
  const onRefreshComplete = useCallback(() => setRefreshing(false), []);

  useEffect(() => {
    let active = true;
    async function checkSession() {
      try {
        const stored = await getStoredToken();
        if (!stored) {
          router.replace("/");
          return;
        }
        const result = await getAuthSession({
          headers: { Authorization: `Bearer ${stored}` },
        });
        if (
          result.user.role !== "org_admin" &&
          result.user.role !== "super_admin"
        ) {
          router.replace("/");
          return;
        }
        const staff =
          result.user.role === "super_admin"
            ? await apiRequest<{ users: User[] }>("/users", {
                headers: { Authorization: `Bearer ${stored}` },
              })
            : null;
        if (active) {
          setToken(stored);
          setViewerRole(result.user.role);
          if (staff) setAllStaff(staff.users);
        }
      } catch (cause) {
        if (cause instanceof ApiError && cause.status === 401) {
          await deleteStoredToken();
          router.replace("/");
        } else if (active) {
          setError(
            cause instanceof Error
              ? cause.message
              : "Xodimlar sahifasini ochib bo'lmadi.",
          );
        }
      } finally {
        if (active) setChecking(false);
      }
    }
    void checkSession();
    return () => {
      active = false;
    };
  }, [sessionRequest]);

  const handleSessionExpired = useCallback(async () => {
    await deleteStoredToken();
    router.replace("/");
  }, []);

  return (
    <FullScreenLoading
      active={mutationBusy}
      message="Xodim amali bajarilmoqda..."
      successToast={successToast}
      onSuccessDismiss={dismissSuccess}
      confirmation={
        deleteConfirmation && {
          ...deleteConfirmation,
          onConfirm: () => {
            setDeleteConfirmation(null);
            deleteConfirmation.onConfirm();
          },
        }
      }
      onCancelConfirmation={() => setDeleteConfirmation(null)}
    >
      <ScrollView
        style={styles.screen}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <PullRefreshControl
            refreshing={refreshing || checking}
            onRefresh={() => {
              if (mutationBusy || refreshing || checking) return;
              setError("");
              if (token && viewerRole === "org_admin") {
                setRefreshing(true);
                setRefreshRequest((value) => value + 1);
              } else {
                setChecking(true);
                setSessionRequest((value) => value + 1);
              }
            }}
          />
        }
      >
        <View style={styles.headerActions}>
          <Pressable
            style={styles.back}
            onPress={() => router.back()}
            accessibilityRole="button"
          >
            <Text style={styles.backText}>‹ Orqaga</Text>
          </Pressable>
          {!!token && viewerRole === "org_admin" && !checking && !error && (
            <Pressable
              style={[styles.addButton, mutationBusy && styles.disabledButton]}
              onPress={() => setCreateRequest((value) => value + 1)}
              disabled={mutationBusy}
              accessibilityRole="button"
              accessibilityLabel="Yangi xodim qo'shish"
            >
              <Text style={styles.addIcon}>+</Text>
              <Text style={styles.addText}>Yangi xodim</Text>
            </Pressable>
          )}
        </View>
        <Text style={styles.eyebrow}>XODIMLAR</Text>
        <Text style={styles.title}>Xodimlar</Text>
        <Text style={styles.subtitle}>
          {viewerRole === "super_admin"
            ? "Barcha tashkilotlardagi xodimlar ro'yxati."
            : "Xodimlarni qidiring va hisoblarini boshqaring."}
        </Text>
        {checking ? (
          <View style={styles.center}>
            <LoadingMark size={72} />
          </View>
        ) : error ? (
          <Text style={styles.error} accessibilityRole="alert">
            {error}
          </Text>
        ) : token && viewerRole === "super_admin" ? (
          <View>
            {allStaff.length === 0 ? (
              <Text style={styles.subtitle}>Xodim topilmadi.</Text>
            ) : (
              allStaff.map((item) => (
                <View style={styles.staffCard} key={item.id}>
                  <Text style={styles.staffName}>
                    {item.name || item.login}
                  </Text>
                  <Text style={styles.staffMeta}>
                    {item.login} ·{" "}
                    {item.role === "yiguvchi"
                      ? "Yig'uvchi"
                      : item.role === "sotuvchi"
                        ? "Sotuvchi"
                        : "Mahsulot menejeri"}
                  </Text>
                </View>
              ))
            )}
          </View>
        ) : token ? (
          <StaffManagement
            token={token}
            onSessionExpired={handleSessionExpired}
            onBusyChange={setMutationBusy}
            onSuccess={showSuccess}
            onRequestDelete={setDeleteConfirmation}
            refreshRequest={refreshRequest}
            onRefreshComplete={onRefreshComplete}
            createRequest={createRequest}
          />
        ) : null}
      </ScrollView>
    </FullScreenLoading>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#F6F8FB" },
  content: { paddingHorizontal: 20, paddingTop: 56, paddingBottom: 40 },
  headerActions: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 18,
  },
  back: { alignSelf: "flex-start", paddingVertical: 10, paddingRight: 12 },
  backText: { color: "#1677D2", fontSize: 16, fontWeight: "700" },
  addButton: {
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 12,
    borderRadius: 11,
    backgroundColor: "#1677D2",
  },
  disabledButton: { opacity: 0.5 },
  addIcon: { color: "#FFFFFF", fontSize: 22, fontWeight: "600" },
  addText: { color: "#FFFFFF", fontSize: 13, fontWeight: "700" },
  eyebrow: {
    color: "#1677D2",
    fontSize: 12,
    fontWeight: "800",
    letterSpacing: 1.5,
    marginBottom: 8,
  },
  title: { color: "#172536", fontSize: 30, fontWeight: "800" },
  subtitle: {
    color: "#627184",
    fontSize: 15,
    lineHeight: 22,
    marginTop: 8,
    marginBottom: 24,
  },
  center: { alignItems: "center", paddingVertical: 48 },
  error: { color: "#C3333D", fontSize: 14 },
  staffCard: {
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#E3E9F0",
    borderRadius: 12,
    padding: 16,
    marginBottom: 10,
  },
  staffName: { color: "#172536", fontSize: 16, fontWeight: "700" },
  staffMeta: { color: "#627184", fontSize: 14, marginTop: 5 },
});
