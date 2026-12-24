import {
    router,
    useFocusEffect,
    useLocalSearchParams,
    type Href,
} from "expo-router";
import { SymbolView } from "expo-symbols";
import { useCallback, useState } from "react";
import { FlatList, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ApiError, apiRequest, getAuthSession, type UserRole } from "./api";
import { formatDate } from "./customers";
import FullScreenLoading from "./FullScreenLoading";
import LoadingMark from "./LoadingMark";
import { PullRefreshControl } from "./PullRefresh";
import {
    canViewRegionHistory,
    getRegionAudit,
    regionAuditChanges,
    type RegionAuditAction,
    type RegionAuditEntry,
    type RegionAuditResponse,
} from "./regionAudit";
import { deleteStoredToken, getStoredToken } from "./session";

const actions: { value: RegionAuditAction | "all"; label: string }[] = [
  { value: "all", label: "Barchasi" },
  { value: "region.created", label: "Yaratilgan" },
  { value: "region.updated", label: "Tahrirlangan" },
  { value: "region.deleted", label: "O'chirilgan" },
];
const actionNames: Record<RegionAuditAction, string> = {
  "region.created": "Hudud yaratildi",
  "region.updated": "Hudud tahrirlandi",
  "region.deleted": "Hudud o'chirildi",
};
const roles: Record<UserRole, string> = {
  org_admin: "Boshliq",
  super_admin: "Super admin",
  employee: "Xodim",
  sotuvchi: "Sotuvchi",
  yiguvchi: "Yig'uvchi",
  product_creator: "Mahsulot yaratuvchi",
};

export default function RegionAuditPage() {
  const params = useLocalSearchParams<{
    regionId?: string;
    regionName?: string;
  }>();
  const regionId = typeof params.regionId === "string" ? params.regionId : "";
  const regionName =
    typeof params.regionName === "string" ? params.regionName : "";
  const insets = useSafeAreaInsets();
  const [action, setAction] = useState<RegionAuditAction | "all">("all");
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<RegionAuditResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [error, setError] = useState("");
  const [expanded, setExpanded] = useState<string | null>(null);
  const [superAdmin, setSuperAdmin] = useState(false);
  const [organizations, setOrganizations] = useState<Record<string, string>>(
    {},
  );

  useFocusEffect(
    useCallback(() => {
      void refreshKey;
      let active = true;
      setLoading(true);
      setError("");
      setExpanded(null);
      void (async () => {
        try {
          if (regionId && !/^[a-f\d]{24}$/i.test(regionId))
            throw new Error("Hudud ID noto'g'ri.");
          const token = await getStoredToken();
          if (!token) {
            router.replace("/");
            return;
          }
          const headers = { Authorization: `Bearer ${token}` };
          const { user } = await getAuthSession({ headers });
          if (!canViewRegionHistory(user.accountRole)) {
            if (active) setResult(null);
            router.replace("/");
            return;
          }
          const isSuper = user.accountRole === "super_admin";
          const [history, orgs] = await Promise.allSettled([
            getRegionAudit(token, {
              regionId: regionId || undefined,
              page,
              limit: 20,
              action: action === "all" ? undefined : action,
            }),
            isSuper
              ? apiRequest<{ organizations: { id: string; name: string }[] }>(
                  "/organizations",
                  { headers },
                )
              : Promise.resolve(null),
          ]);
          if (!active) return;
          if (history.status === "rejected") throw history.reason;
          setSuperAdmin(isSuper);
          setOrganizations(
            orgs.status === "fulfilled" && orgs.value
              ? Object.fromEntries(
                  orgs.value.organizations.map((org) => [org.id, org.name]),
                )
              : {},
          );
          const data = history.value;
          const lastPage = Math.max(1, Math.ceil(data.total / data.limit));
          if (page > lastPage) {
            setPage(lastPage);
            return;
          }
          setResult(data);
        } catch (cause) {
          if (!active) return;
          if (cause instanceof ApiError && cause.status === 401) {
            await deleteStoredToken();
            router.replace("/");
          } else {
            setError(
              cause instanceof ApiError && cause.status === 403
                ? "Hududlar tarixini ko'rishga ruxsat yo'q."
                : cause instanceof Error
                  ? cause.message
                  : "Tarixni yuklab bo'lmadi.",
            );
          }
        } finally {
          if (active) {
            setLoading(false);
            setRefreshing(false);
          }
        }
      })();
      return () => {
        active = false;
      };
    }, [regionId, action, page, refreshKey]),
  );

  const totalPages = result
    ? Math.max(1, Math.ceil(result.total / result.limit))
    : 1;
  function refresh() {
    if (loading || refreshing) return;
    setRefreshing(true);
    setRefreshKey((current) => current + 1);
  }

  function renderEntry(item: RegionAuditEntry) {
    const name = item.after?.name || item.before?.name || "Nomsiz hudud";
    const isExpanded = expanded === item.id;
    const tone =
      item.action === "region.created"
        ? styles.created
        : item.action === "region.deleted"
          ? styles.deleted
          : styles.updated;
    return (
      <View style={styles.card}>
        <View style={styles.cardTop}>
          <Text style={[styles.action, tone]}>{actionNames[item.action]}</Text>
          <Text style={styles.date}>{formatDate(item.createdAt)}</Text>
        </View>
        <Text style={styles.regionName}>{name}</Text>
        {superAdmin && (
          <Text style={styles.organization}>
            {organizations[item.organizationId] ||
              `Tashkilot ID: ${item.organizationId}`}
          </Text>
        )}
        <View style={styles.actorRow}>
          <View style={styles.actorIcon}>
            <SymbolView
              name={{ ios: "person.fill", android: "person", web: "person" }}
              size={18}
              tintColor="#627184"
            />
          </View>
          <View style={styles.actorCopy}>
            <Text style={styles.actorName}>
              {item.actorName?.trim() || `Foydalanuvchi: ${item.actorId}`}
            </Text>
            <Text style={styles.muted}>
              {roles[item.actorRole] || item.actorRole}
            </Text>
          </View>
        </View>
        <Pressable
          onPress={() => setExpanded(isExpanded ? null : item.id)}
          style={styles.expand}
          accessibilityRole="button"
          accessibilityState={{ expanded: isExpanded }}
        >
          <Text style={styles.link}>
            {isExpanded
              ? "Tafsilotlarni yashirish"
              : "Oldingi va yangi qiymatlar"}
          </Text>
          <SymbolView
            name={{
              ios: isExpanded ? "chevron.up" : "chevron.down",
              android: isExpanded ? "expand_less" : "expand_more",
              web: isExpanded ? "expand_less" : "expand_more",
            }}
            size={19}
            tintColor="#1677D2"
          />
        </Pressable>
        {isExpanded && <RegionChanges entry={item} />}
        {!regionId && (
          <Pressable
            onPress={() =>
              router.push({
                pathname: "/regions/history",
                params: { regionId: item.entityId, regionName: name },
              } as Href)
            }
            style={styles.regionLink}
            accessibilityRole="button"
          >
            <Text style={styles.link}>Shu hududning barcha tarixi ›</Text>
          </Pressable>
        )}
      </View>
    );
  }

  return (
    <FullScreenLoading active={refreshing} message="Yangilanmoqda…">
      <View style={styles.screen}>
        <View style={[styles.header, { paddingTop: insets.top + 6 }]}>
          <Pressable
            onPress={() =>
              router.canGoBack()
                ? router.back()
                : router.replace("/regions" as Href)
            }
            style={styles.back}
            accessibilityRole="button"
          >
            <Text style={styles.link}>‹ Orqaga</Text>
          </Pressable>
          <Text style={styles.title}>Hududlar tarixi</Text>
          <Text style={styles.subtitle}>
            {regionId
              ? regionName || "Tanlangan hudud"
              : superAdmin
                ? "Barcha tashkilotlarning hudud amallari"
                : "Tashkilotingiz hududlari bo'yicha amallar"}
          </Text>
        </View>
        <FlatList
          data={loading || error ? [] : (result?.audits ?? [])}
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
              {!!regionId && (
                <Pressable
                  onPress={() => router.replace("/regions/history" as Href)}
                  style={styles.back}
                  accessibilityRole="button"
                >
                  <Text style={styles.link}>
                    Barcha hududlar tarixini ko'rish
                  </Text>
                </Pressable>
              )}
              <View style={styles.filters}>
                {actions.map((option) => (
                  <Pressable
                    key={option.value}
                    onPress={() => {
                      setAction(option.value);
                      setPage(1);
                    }}
                    style={[
                      styles.filter,
                      action === option.value && styles.filterSelected,
                    ]}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: action === option.value }}
                  >
                    <Text
                      style={[
                        styles.filterText,
                        action === option.value && styles.filterTextSelected,
                      ]}
                    >
                      {option.label}
                    </Text>
                  </Pressable>
                ))}
              </View>
              {!loading && !error && (
                <Text style={styles.muted}>
                  Jami {result?.total ?? 0} ta amal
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
                    <Text style={styles.link}>Qayta urinish</Text>
                  </Pressable>
                </View>
              )}
            </View>
          }
          renderItem={({ item }) => renderEntry(item)}
          ListEmptyComponent={
            loading ? (
              <View style={styles.empty}>
                <LoadingMark size={72} />
                <Text style={styles.muted}>Yuklanmoqda…</Text>
              </View>
            ) : !error ? (
              <View style={styles.empty}>
                <SymbolView
                  name={{
                    ios: "clock.arrow.circlepath",
                    android: "history",
                    web: "history",
                  }}
                  size={42}
                  tintColor="#9AA6B5"
                />
                <Text style={styles.emptyTitle}>Tarix topilmadi</Text>
                <Text style={styles.emptyText}>
                  Yangi amallar shu yerda ko'rinadi. Avval bajarilgan amallar
                  uchun tarix qayta yaratilmaydi.
                </Text>
              </View>
            ) : null
          }
          ListFooterComponent={
            !loading && !error && totalPages > 1 ? (
              <View style={styles.pagination}>
                <Pressable
                  disabled={page <= 1}
                  onPress={() => setPage((current) => current - 1)}
                  style={styles.back}
                  accessibilityRole="button"
                >
                  <Text style={[styles.link, page <= 1 && styles.disabled]}>
                    ‹ Oldingi
                  </Text>
                </Pressable>
                <Text style={styles.muted}>
                  {page} / {totalPages}
                </Text>
                <Pressable
                  disabled={page >= totalPages}
                  onPress={() => setPage((current) => current + 1)}
                  style={styles.back}
                  accessibilityRole="button"
                >
                  <Text
                    style={[styles.link, page >= totalPages && styles.disabled]}
                  >
                    Keyingi ›
                  </Text>
                </Pressable>
              </View>
            ) : null
          }
        />
      </View>
    </FullScreenLoading>
  );
}

function RegionChanges({ entry }: { entry: RegionAuditEntry }) {
  const changes = regionAuditChanges(entry);
  return (
    <View style={styles.changes}>
      {changes.length === 0 && (
        <Text style={styles.muted}>Nom va izohda o'zgarish yo'q.</Text>
      )}
      {changes.map((change) => (
        <View key={change.key} style={styles.change}>
          <Text style={styles.changeLabel}>{change.label}</Text>
          {entry.before && (
            <View style={styles.oldValue}>
              <Text style={styles.valueLabel}>
                {entry.after ? "Oldingi" : "O'chirilgan qiymat"}
              </Text>
              <Text style={styles.value}>
                {change.before ||
                  (change.key === "description" ? "Izoh kiritilmagan" : "—")}
              </Text>
            </View>
          )}
          {entry.after && (
            <View style={styles.newValue}>
              <Text style={styles.valueLabel}>
                {entry.before ? "Yangi" : "Yaratilgan qiymat"}
              </Text>
              <Text style={styles.value}>
                {change.after ||
                  (change.key === "description" ? "Izoh kiritilmagan" : "—")}
              </Text>
            </View>
          )}
        </View>
      ))}
    </View>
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
  back: { minHeight: 44, justifyContent: "center", alignSelf: "flex-start" },
  link: { color: "#1677D2", fontSize: 14, fontWeight: "700", flexShrink: 1 },
  title: { color: "#172536", fontSize: 26, fontWeight: "800" },
  subtitle: { color: "#627184", fontSize: 14, lineHeight: 21, marginTop: 7 },
  content: { padding: 18, maxWidth: 640, width: "100%", alignSelf: "center" },
  listHeader: { gap: 14, marginBottom: 16 },
  filters: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  filter: {
    paddingHorizontal: 12,
    paddingVertical: 12,
    borderRadius: 11,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#DFE6EF",
  },
  filterSelected: { backgroundColor: "#1677D2", borderColor: "#1677D2" },
  filterText: { color: "#627184", fontSize: 13, fontWeight: "600" },
  filterTextSelected: { color: "#FFFFFF" },
  muted: { color: "#627184", fontSize: 13, lineHeight: 20 },
  separator: { height: 12 },
  card: {
    padding: 16,
    gap: 12,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#E4EAF1",
    borderRadius: 16,
  },
  cardTop: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 10,
    justifyContent: "space-between",
  },
  action: {
    fontSize: 12,
    fontWeight: "700",
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: 8,
    overflow: "hidden",
  },
  created: { color: "#187653", backgroundColor: "#E3F5EE" },
  updated: { color: "#1677D2", backgroundColor: "#E9F3FF" },
  deleted: { color: "#C3333D", backgroundColor: "#FFF0F0" },
  date: { color: "#7C899B", fontSize: 12 },
  regionName: {
    color: "#172536",
    fontSize: 19,
    lineHeight: 26,
    fontWeight: "700",
  },
  organization: { color: "#7654B5", fontSize: 12, fontWeight: "600" },
  actorRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  actorIcon: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: "#F1F4F8",
    alignItems: "center",
    justifyContent: "center",
  },
  actorCopy: { flex: 1, gap: 3 },
  actorName: { color: "#34445A", fontSize: 14, fontWeight: "600" },
  expand: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    minHeight: 44,
    borderTopWidth: 1,
    borderTopColor: "#EDF1F5",
    paddingTop: 10,
    gap: 10,
  },
  changes: { gap: 14 },
  change: { gap: 7 },
  changeLabel: { color: "#172536", fontSize: 13, fontWeight: "700" },
  oldValue: {
    backgroundColor: "#FFF3F3",
    padding: 11,
    borderRadius: 10,
    gap: 4,
  },
  newValue: {
    backgroundColor: "#ECF8F1",
    padding: 11,
    borderRadius: 10,
    gap: 4,
  },
  valueLabel: { color: "#627184", fontSize: 11, fontWeight: "600" },
  value: { color: "#172536", fontSize: 14, lineHeight: 22 },
  regionLink: { minHeight: 44, justifyContent: "center" },
  empty: { alignItems: "center", paddingVertical: 42, gap: 14 },
  emptyTitle: { color: "#172536", fontSize: 18, fontWeight: "700" },
  emptyText: {
    color: "#627184",
    fontSize: 14,
    lineHeight: 22,
    textAlign: "center",
    maxWidth: 300,
  },
  errorCard: { backgroundColor: "#FFF1F1", padding: 14, borderRadius: 12 },
  error: { color: "#C3333D", fontSize: 14, lineHeight: 22 },
  pagination: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 20,
  },
  disabled: { opacity: 0.5 },
});
