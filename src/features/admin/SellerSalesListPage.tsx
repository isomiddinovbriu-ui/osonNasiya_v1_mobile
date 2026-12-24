import { router, useFocusEffect } from "expo-router";
import { SymbolView } from "expo-symbols";
import { useCallback, useRef, useState } from "react";
import {
    FlatList,
    Pressable,
    StyleSheet,
    Text,
    TextInput,
    View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ApiError } from "./api";
import { formatMoney } from "./customers";
import { tashkentToday } from "./dailyPlans";
import DateFilterField, { formatUzDate } from "./DateFilterField";
import ListPagination from "./ListPagination";
import LoadingMark from "./LoadingMark";
import { formatMoneyWithUnits } from "./money";
import { PullRefreshControl } from "./PullRefresh";
import {
    getSellerSalesList,
    type SellerSalesList,
    type SellerSalesListFilters,
} from "./sellerSalesList";
import { deleteStoredToken, getStoredToken } from "./session";

function initialFilters(): SellerSalesListFilters {
  const today = tashkentToday();
  return {
    period: "all",
    search: "",
    date: today,
    from: today,
    to: today,
    page: 1,
  };
}

export default function SellerSalesListPage() {
  const insets = useSafeAreaInsets();
  const listRef = useRef<FlatList<SellerSalesList["sales"][number]>>(null);
  const [filters, setFilters] = useState(initialFilters);
  const [attempt, setAttempt] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const [result, setResult] = useState<{
    filters: SellerSalesListFilters;
    data: SellerSalesList | null;
    error: string;
  } | null>(null);
  const invalidRange = filters.period === "range" && filters.from > filters.to;

  useFocusEffect(
    useCallback(() => {
      void attempt;
      if (invalidRange) {
        setRefreshing(false);
        return;
      }
      let active = true;
      setResult(null);
      const timer = setTimeout(
        () => {
          void (async () => {
            try {
              const token = await getStoredToken();
              if (!active) return;
              if (!token) {
                router.replace("/");
                return;
              }
              const data = await getSellerSalesList(token, filters);
              if (active) setResult({ filters, data, error: "" });
            } catch (cause) {
              if (!active) return;
              if (cause instanceof ApiError && cause.status === 401) {
                await deleteStoredToken();
                if (active) router.replace("/");
              } else
                setResult({
                  filters,
                  data: null,
                  error:
                    cause instanceof Error
                      ? cause.message
                      : "Ro'yxat yuklanmadi.",
                });
            } finally {
              if (active) setRefreshing(false);
            }
          })();
        },
        filters.search.trim() ? 300 : 0,
      );
      return () => {
        active = false;
        clearTimeout(timer);
      };
    }, [filters, attempt, invalidRange]),
  );

  const current = !invalidRange && result?.filters === filters ? result : null;
  const data = current?.data;
  const today = tashkentToday();
  const datePresets = [
    { label: "Bugun", days: 0 },
    { label: "Kecha", days: 1 },
    { label: "3 kun oldin", days: 3 },
    { label: "1 hafta oldin", days: 7 },
  ].map((item) => {
    const date = new Date(`${today}T00:00:00Z`);
    date.setUTCDate(date.getUTCDate() - item.days);
    return { ...item, date: date.toISOString().slice(0, 10) };
  });
  function change(patch: Partial<SellerSalesListFilters>) {
    setFilters((value) => ({ ...value, ...patch, page: patch.page ?? 1 }));
    if (patch.page)
      listRef.current?.scrollToOffset({ offset: 0, animated: true });
  }
  function refresh() {
    if (refreshing || invalidRange) return;
    setRefreshing(true);
    setAttempt((value) => value + 1);
  }

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <Pressable
          style={styles.button}
          onPress={() =>
            router.canGoBack() ? router.back() : router.replace("/")
          }
          accessibilityRole="button"
          accessibilityLabel="Bosh sahifaga qaytish"
        >
          <Text style={styles.link}>‹ Orqaga</Text>
        </Pressable>
        <Text style={styles.title}>Mening mijozlarim</Text>
        <Text style={styles.hint}>Siz yaratgan savdolar</Text>
      </View>
      <FlatList
        ref={listRef}
        data={data?.sales ?? []}
        keyExtractor={(item) => item.customerId}
        keyboardShouldPersistTaps="handled"
        alwaysBounceVertical
        refreshControl={
          <PullRefreshControl refreshing={refreshing} onRefresh={refresh} />
        }
        contentContainerStyle={[
          styles.content,
          { paddingBottom: insets.bottom + 24 },
        ]}
        ListHeaderComponent={
          <View style={styles.filters}>
            <TextInput
              style={styles.input}
              value={filters.search}
              onChangeText={(search) => change({ search })}
              placeholder="Mijoz yoki mahsulot nomi"
              accessibilityLabel="Mijoz yoki mahsulot nomidan qidirish"
              autoCapitalize="none"
              autoCorrect={false}
              maxLength={100}
              returnKeyType="search"
            />
            <View style={styles.tabs}>
              {(
                [
                  { period: "all", label: "Barcha davr" },
                  { period: "date", label: "Sana" },
                  { period: "range", label: "Sana oralig'i" },
                ] as const
              ).map((item) => (
                <Pressable
                  key={item.period}
                  style={[
                    styles.tab,
                    filters.period === item.period && styles.selected,
                  ]}
                  onPress={() => change({ period: item.period })}
                  accessibilityRole="button"
                  accessibilityState={{
                    selected: filters.period === item.period,
                  }}
                >
                  <Text
                    style={
                      filters.period === item.period
                        ? styles.selectedText
                        : styles.link
                    }
                  >
                    {item.label}
                  </Text>
                </Pressable>
              ))}
            </View>
            {filters.period === "date" && (
              <View style={styles.presetRow}>
                {datePresets.map((item) => (
                  <Pressable
                    key={item.label}
                    style={[
                      styles.tab,
                      styles.presetTab,
                      filters.date === item.date && styles.selected,
                    ]}
                    onPress={() => change({ date: item.date })}
                    accessibilityRole="button"
                    accessibilityLabel={`${item.label}, ${formatUzDate(item.date)}`}
                    accessibilityState={{
                      selected: filters.date === item.date,
                    }}
                  >
                    <Text
                      style={[
                        styles.link,
                        styles.presetText,
                        filters.date === item.date && styles.selectedText,
                      ]}
                    >
                      {item.label}
                    </Text>
                  </Pressable>
                ))}
              </View>
            )}
            {filters.period === "date" && (
              <DateFilterField
                label="Sana"
                value={filters.date}
                onChange={(date) => change({ date })}
                todayKey={tashkentToday()}
                modal
                longFormat
              />
            )}
            {filters.period === "range" && (
              <>
                <DateFilterField
                  label="Boshlanish sanasi"
                  value={filters.from}
                  onChange={(from) => change({ from })}
                  todayKey={tashkentToday()}
                  modal
                />
                <DateFilterField
                  label="Tugash sanasi"
                  value={filters.to}
                  onChange={(to) => change({ to })}
                  todayKey={tashkentToday()}
                  modal
                />
              </>
            )}
            {invalidRange && (
              <Text style={styles.error} accessibilityRole="alert">
                Boshlanish sanasi tugash sanasidan keyin bo'lmasligi kerak.
              </Text>
            )}
            <View style={styles.actions}>
              <Pressable
                style={styles.button}
                onPress={() => setFilters(initialFilters())}
                accessibilityRole="button"
              >
                <Text style={styles.link}>Tozalash</Text>
              </Pressable>
              <Pressable
                style={styles.button}
                onPress={refresh}
                accessibilityRole="button"
              >
                <Text style={styles.link}>Yangilash</Text>
              </Pressable>
            </View>
            {data && (
              <Text style={styles.hint}>Jami {data.meta.total} ta savdo</Text>
            )}
          </View>
        }
        renderItem={({ item }) => (
          <Pressable
            style={styles.card}
            onPress={() =>
              router.push({
                pathname: "/customers/detail",
                params: { mijoz_id: String(item.mijoz_id) },
              })
            }
            accessibilityRole="button"
            accessibilityLabel={`${item.customerName}, mijoz ID ${item.mijoz_id}, tafsilotlarini ko'rish`}
          >
            <View style={styles.cardHeading}>
              <Text style={styles.name}>{item.customerName}</Text>
              <SymbolView
                name={{ ios: "eye", android: "visibility", web: "visibility" }}
                size={20}
                tintColor="#7654B5"
              />
            </View>
            <Text style={styles.hint}>Mijoz ID: {item.mijoz_id}</Text>
            <Text style={styles.value}>
              {item.productName ?? "Mahsulot nomi ko'rsatilmagan"}
            </Text>
            <Text style={styles.amount}>
              Shartnoma: {formatMoney(item.totalPrice)}
            </Text>
            <Text style={styles.hint}>
              {formatMoneyWithUnits(item.totalPrice, true)}
            </Text>
            <Text style={styles.value}>
              Boshlang'ich to'lov: {formatMoney(item.downPayment)}
            </Text>
            <Text style={styles.hint}>
              {formatMoneyWithUnits(item.downPayment, true)}
            </Text>
            <Text style={styles.hint}>
              Sotilgan: {formatUzDate(item.saleDate)}
            </Text>
          </Pressable>
        )}
        ListEmptyComponent={
          invalidRange ? null : !current ? (
            <View style={styles.center}>
              <LoadingMark size={48} />
              <Text style={styles.hint}>Yuklanmoqda...</Text>
            </View>
          ) : current.error ? (
            <View style={styles.card}>
              <Text style={styles.error} accessibilityRole="alert">
                {current.error}
              </Text>
              <Pressable
                style={styles.button}
                onPress={() => setAttempt((value) => value + 1)}
                accessibilityRole="button"
              >
                <Text style={styles.link}>Qayta urinish</Text>
              </Pressable>
            </View>
          ) : (
            <View style={styles.card}>
              <Text style={styles.name}>Savdo topilmadi</Text>
              <Text style={styles.hint}>Qidiruv yoki sanani o'zgartiring.</Text>
            </View>
          )
        }
        ListFooterComponent={
          data ? (
            <ListPagination
              page={data.meta.page}
              limit={data.meta.limit}
              total={data.meta.total}
              onPageChange={(page) => change({ page })}
            />
          ) : null
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#F5F7FB" },
  header: { paddingHorizontal: 16, paddingBottom: 12 },
  title: { color: "#172536", fontSize: 23, fontWeight: "800" },
  content: { paddingHorizontal: 16 },
  filters: { gap: 10, marginBottom: 16 },
  input: {
    minHeight: 48,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: "#D7DFE8",
    borderRadius: 12,
    backgroundColor: "#FFFFFF",
    color: "#172536",
  },
  tabs: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  presetRow: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  tab: {
    minHeight: 44,
    paddingHorizontal: 12,
    justifyContent: "center",
    borderRadius: 10,
    backgroundColor: "#FFFFFF",
  },
  presetTab: { backgroundColor: "#FFFFFF" },
  presetText: { fontSize: 12 },
  selected: { backgroundColor: "#7654B5" },
  selectedText: { color: "#FFFFFF", fontSize: 13, fontWeight: "700" },
  actions: { flexDirection: "row", justifyContent: "space-between" },
  button: { minHeight: 44, justifyContent: "center", paddingHorizontal: 4 },
  link: { color: "#7654B5", fontSize: 13, fontWeight: "700" },
  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    gap: 8,
    marginBottom: 12,
  },
  cardHeading: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  name: { flex: 1, color: "#172536", fontSize: 17, fontWeight: "700" },
  amount: { color: "#172536", fontSize: 16, fontWeight: "700" },
  value: { color: "#172536", fontSize: 14 },
  hint: { color: "#627184", fontSize: 12, lineHeight: 18 },
  error: { color: "#B42318", lineHeight: 20 },
  center: { alignItems: "center", gap: 10, paddingVertical: 24 },
});
