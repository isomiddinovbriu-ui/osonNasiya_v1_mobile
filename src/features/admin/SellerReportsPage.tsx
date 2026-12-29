import { router } from "expo-router";
import { useCallback, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { PullRefreshControl, PullRefreshFeedback } from "./PullRefresh";
import SellerSales from "./SellerSalesSection";
import { deleteStoredToken } from "./session";

export default function SellerReportsPage() {
  const insets = useSafeAreaInsets();
  const [refreshKey, setRefreshKey] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const onRefreshComplete = useCallback(() => setRefreshing(false), []);
  function refresh() {
    if (refreshing) return;
    setRefreshing(true);
    setRefreshKey((value) => value + 1);
  }
  const onSessionExpired = useCallback(async () => {
    await deleteStoredToken();
    router.replace("/");
  }, []);

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <Pressable
          style={styles.button}
          onPress={() => router.canGoBack() ? router.back() : router.replace("/")}
          accessibilityRole="button"
          accessibilityLabel="Bosh sahifaga qaytish"
        >
          <Text style={styles.link}>‹ Orqaga</Text>
        </Pressable>
        <Text style={styles.title}>Hisobotlar</Text>
        <Pressable
          style={styles.button}
          onPress={refresh}
          disabled={refreshing}
          accessibilityRole="button"
        >
          <Text style={styles.link}>Yangilash</Text>
        </Pressable>
      </View>
      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 24 }]}
        keyboardShouldPersistTaps="handled"
        alwaysBounceVertical
        refreshControl={
          <PullRefreshControl refreshing={refreshing} onRefresh={refresh} />
        }
      >
        <PullRefreshFeedback active={refreshing} />
        <SellerSales
          reports
          refreshKey={refreshKey}
          onSessionExpired={onSessionExpired}
          onRefreshComplete={onRefreshComplete}
        />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#F5F7FB" },
  header: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16 },
  button: { minHeight: 44, justifyContent: "center" },
  title: { flex: 1, fontSize: 23, fontWeight: "800", color: "#172536" },
  link: { color: "#7654B5", fontSize: 13, fontWeight: "700" },
  content: { flexGrow: 1, paddingHorizontal: 16 },
});
