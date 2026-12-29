import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ApiError, getAuthSession, type User } from "./api";
import DashboardStats from "./DashboardStats";
import LoadingMark from "./LoadingMark";
import { PullRefreshControl, PullRefreshFeedback } from "./PullRefresh";
import { deleteStoredToken, getStoredToken } from "./session";

export default function CollectedMoneyPage() {
  const insets = useSafeAreaInsets();
  const [user, setUser] = useState<User | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [refreshKey, setRefreshKey] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const onRefreshComplete = useCallback(() => setRefreshing(false), []);

  function refresh() {
    if (refreshing || !user) return;
    setRefreshing(true);
    setRefreshKey(value => value + 1);
  }

  useFocusEffect(useCallback(() => {
    void attempt;
    let active = true;
    setRefreshing(false);
    setUser(null);
    setError("");
    void (async () => {
      try {
        const token = await getStoredToken();
        if (!active) return;
        if (!token) { router.replace("/"); return; }
        const session = await getAuthSession({ headers: { Authorization: `Bearer ${token}` } });
        if (!active) return;
        if (session.user.role !== "yiguvchi") { router.replace("/"); return; }
        setUser(session.user);
      } catch (cause) {
        if (!active) return;
        if (cause instanceof ApiError && cause.status === 401) {
          await deleteStoredToken();
          if (active) router.replace("/");
        } else setError(cause instanceof Error ? cause.message : "Hisobotlar yuklanmadi.");
      }
    })();
    return () => { active = false; };
  }, [attempt]));

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <Pressable
        style={styles.back}
        onPress={() => router.canGoBack() ? router.back() : router.replace("/")}
        accessibilityRole="button"
        accessibilityLabel="Bosh sahifaga qaytish"
      >
        <Text style={styles.backText}>‹ Bosh sahifa</Text>
      </Pressable>
      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 24 }]}
        keyboardShouldPersistTaps="handled"
        alwaysBounceVertical
        refreshControl={<PullRefreshControl refreshing={refreshing} onRefresh={refresh} />}
      >
        <PullRefreshFeedback active={refreshing} />
        {user ? (
          <DashboardStats
            key={user.id}
            user={user}
            refreshKey={refreshKey}
            collectionView="history"
            onRefreshComplete={onRefreshComplete}
          />
        ) : error ? (
          <View style={styles.errorCard}>
            <Text style={styles.error} accessibilityRole="alert">{error}</Text>
            <Pressable style={styles.retry} onPress={() => setAttempt(value => value + 1)} accessibilityRole="button">
              <Text style={styles.backText}>Qayta urinish</Text>
            </Pressable>
          </View>
        ) : (
          <View style={styles.loading}>
            <LoadingMark size={48} />
            <Text style={styles.hint}>Hisobotlar yuklanmoqda...</Text>
          </View>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#F5F7FB" },
  back: { minHeight: 48, justifyContent: "center", paddingHorizontal: 16 },
  backText: { color: "#1677D2", fontSize: 15, fontWeight: "700" },
  content: { flexGrow: 1, paddingHorizontal: 16, paddingTop: 12 },
  loading: { alignItems: "center", paddingVertical: 32, gap: 12 },
  hint: { color: "#627184", fontSize: 14 },
  errorCard: { padding: 16, backgroundColor: "#FFF1F2", borderRadius: 12 },
  error: { color: "#C3333D", fontSize: 14, lineHeight: 20 },
  retry: { minHeight: 44, justifyContent: "center", marginTop: 8 },
});
