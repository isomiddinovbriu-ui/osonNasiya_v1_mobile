import { router, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import {
    FlatList,
    Modal,
    Pressable,
    StyleSheet,
    Text,
    TextInput,
    View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ApiError, apiRequest, getAuthSession } from "./api";
import { formatMoney } from "./customers";
import { tashkentToday } from "./dailyPlans";
import DateFilterField, { formatUzDate } from "./DateFilterField";
import LoadingMark from "./LoadingMark";
import { formatMoneyWithUnits } from "./money";
import { PullRefreshControl } from "./PullRefresh";
import SellerPieChart from "./SellerPieChart";
import {
    getSellersStatistics,
    type SellerMetric,
    type SellerPeriod,
    type SellerStatisticsRow,
    type SellerTotals,
    type SellersStatistics,
    type SellersStatisticsFilters,
} from "./sellersStatistics";
import { deleteStoredToken, getStoredToken } from "./session";

const metrics: { id: SellerMetric; label: string }[] = [
  { id: "soldAmount", label: "Summa" },
  { id: "count", label: "Savdo soni" },
  { id: "downPaymentAmount", label: "Boshlang'ich" },
];
const periods: { id: SellerPeriod; label: string }[] = [
  { id: "selected", label: "Tanlangan davr" },
  { id: "today", label: "Bugun" },
  { id: "yesterday", label: "Kecha" },
];
function initialFilters(): SellersStatisticsFilters {
  const today = tashkentToday();
  return { period: "today", date: today, from: today, to: today, sellerId: "" };
}

function PeriodRow({
  label,
  value,
  active,
}: {
  label: string;
  value: SellerTotals;
  active: boolean;
}) {
  return (
    <View style={[styles.periodRow, active && styles.activePeriod]}>
      <View style={styles.periodHeading}>
        <Text style={styles.periodLabel}>{label}</Text>
        <Text style={styles.countBadge}>{value.count} ta</Text>
      </View>
      <Text style={styles.rowMoney}>{formatMoney(value.soldAmount)}</Text>
      <Text style={styles.hint}>
        {formatMoneyWithUnits(value.soldAmount, true)}
      </Text>
      <Text style={styles.hint}>
        Boshlang'ich: {formatMoneyWithUnits(value.downPaymentAmount, true)}
      </Text>
    </View>
  );
}

export default function SellersStatisticsPage() {
  const insets = useSafeAreaInsets();
  const [filters, setFilters] = useState(initialFilters);
  const [period, setPeriod] = useState<SellerPeriod>("selected");
  const [metric, setMetric] = useState<SellerMetric>("soldAmount");
  const [controlsOpen, setControlsOpen] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [expandedSellerId, setExpandedSellerId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [options, setOptions] = useState<{ id: string; name: string }[]>([]);
  const [organizationNames, setOrganizationNames] = useState<
    Record<string, string>
  >({});
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{
    filters: SellersStatisticsFilters;
    data: SellersStatistics | null;
    error: string;
  } | null>(null);
  const invalidRange = filters.period === "range" && filters.from > filters.to;
  const tooLong =
    filters.period === "range" &&
    (Date.parse(filters.to) - Date.parse(filters.from)) / 86400000 > 3660;

  useFocusEffect(
    useCallback(() => {
      void attempt;
      if (invalidRange || tooLong) return;
      let active = true;
      setResult(null);
      void (async () => {
        try {
          const token = await getStoredToken();
          if (!active) return;
          if (!token) {
            router.replace("/");
            return;
          }
          const data = await getSellersStatistics(token, filters);
          if (!active) return;
          setResult({ filters, data, error: "" });
          if (!filters.sellerId)
            setOptions(
              data.sellers.map((seller) => ({
                id: seller.sellerId,
                name: seller.sellerName || "Ismsiz sotuvchi",
              })),
            );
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
                  : "Statistika yuklanmadi.",
            });
        }
      })();
      return () => {
        active = false;
      };
    }, [filters, attempt, invalidRange, tooLong]),
  );

  const current =
    !invalidRange && !tooLong && result?.filters === filters ? result : null;
  const data = current?.data;
  const totals = data?.meta[period];
  const sellers = [...(data?.sellers ?? [])].sort(
    (a, b) =>
      b[period][metric] - a[period][metric] ||
      a.sellerId.localeCompare(b.sellerId),
  );
  const organizationIds = [
    ...new Set(
      sellers
        .map((item) => item.organizationId)
        .filter((id): id is string => !!id),
    ),
  ];
  const organizationIdsKey = organizationIds.join("|");
  useEffect(() => {
    const ids = organizationIdsKey ? organizationIdsKey.split("|") : [];
    if (!ids.length) return;
    let active = true;
    void (async () => {
      try {
        const token = await getStoredToken();
        if (!token || !active) return;
        const headers = { Authorization: `Bearer ${token}` };
        const session = await getAuthSession({ headers });
        let names: Record<string, string> = {};
        if (session.user.role === "super_admin") {
          const result = await apiRequest<{
            organizations: { id: string; name: string }[];
          }>("/organizations", { headers });
          names = Object.fromEntries(
            result.organizations.map((item) => [item.id, item.name]),
          );
        } else {
          const result = await apiRequest<{
            organization: { id?: string; name: string };
          }>("/organizations/me", { headers });
          if (result.organization.id)
            names[result.organization.id] = result.organization.name;
          for (const id of ids)
            names[id] = names[id] || result.organization.name;
        }
        if (active) setOrganizationNames((value) => ({ ...value, ...names }));
      } catch {
        if (active) setOrganizationNames((value) => value);
      }
    })();
    return () => {
      active = false;
    };
  }, [organizationIdsKey]);
  const selectedName =
    options.find((option) => option.id === filters.sellerId)?.name ??
    (filters.sellerId ? "Tanlangan sotuvchi" : "Barcha sotuvchilar");
  const selectedLabel =
    filters.period === "today"
      ? "Bugun"
      : filters.period === "date"
        ? formatUzDate(filters.date)
        : `${formatUzDate(filters.from)} — ${formatUzDate(filters.to)}`;
  const chartDate = data
    ? period === "today"
      ? formatUzDate(data.todayDate)
      : period === "yesterday"
        ? formatUzDate(data.yesterdayDate)
        : data.from === data.to && data.from
          ? formatUzDate(data.from)
          : selectedLabel
    : selectedLabel;
  function change(patch: Partial<SellersStatisticsFilters>) {
    setFilters((value) => ({ ...value, ...patch }));
    setPeriod("selected");
  }
  function chooseSeller(id: string) {
    change({ sellerId: id });
    setPickerOpen(false);
    setSearch("");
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
          accessibilityLabel="Orqaga qaytish"
        >
          <Text style={styles.link}>‹ Orqaga</Text>
        </Pressable>
        <Text style={styles.title}>Sotuvchilar statistikasi</Text>
        <Text style={styles.hint}>Natijalarni bir joyda solishtiring</Text>
      </View>
      <FlatList<SellerStatisticsRow>
        data={sellers}
        keyExtractor={(item) => item.sellerId}
        keyboardShouldPersistTaps="handled"
        alwaysBounceVertical
        refreshControl={
          <PullRefreshControl
            refreshing={!current && !invalidRange && !tooLong}
            onRefresh={() => setAttempt((value) => value + 1)}
          />
        }
        contentContainerStyle={[
          styles.content,
          { paddingBottom: insets.bottom + 24 },
        ]}
        ListHeaderComponent={
          <View style={styles.section}>
            <Pressable
              style={styles.filterToggle}
              onPress={() => setControlsOpen((value) => !value)}
              accessibilityRole="button"
              accessibilityLabel="Sotuvchilar statistika filtrlarini ochish"
              accessibilityState={{ expanded: controlsOpen }}
            >
              <View style={styles.flex}>
                <Text style={styles.filterTitle}>{selectedLabel}</Text>
                <Text style={styles.hint}>{selectedName}</Text>
              </View>
              <Text style={styles.link}>{controlsOpen ? "⌃" : "⌄"}</Text>
            </Pressable>
            {controlsOpen && (
              <View style={styles.card}>
                <View style={styles.tabs}>
                  {(
                    [
                      { id: "today", label: "Bugun" },
                      { id: "date", label: "Sana" },
                      { id: "range", label: "Oraliq" },
                    ] as const
                  ).map((item) => (
                    <Pressable
                      key={item.id}
                      style={[
                        styles.tab,
                        filters.period === item.id && styles.selectedTab,
                      ]}
                      onPress={() => change({ period: item.id })}
                      accessibilityRole="button"
                      accessibilityState={{
                        selected: filters.period === item.id,
                      }}
                    >
                      <Text
                        style={
                          filters.period === item.id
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
                <Pressable
                  style={styles.filterToggle}
                  onPress={() => {
                    setPickerOpen(true);
                    setSearch("");
                  }}
                  accessibilityRole="button"
                  accessibilityLabel="Sotuvchini tanlash"
                >
                  <Text style={[styles.flex, styles.filterTitle]}>
                    {selectedName}
                  </Text>
                  <Text style={styles.link}>Tanlash</Text>
                </Pressable>
                <Pressable
                  style={styles.button}
                  onPress={() => {
                    setFilters(initialFilters());
                    setPeriod("selected");
                  }}
                  accessibilityRole="button"
                >
                  <Text style={styles.link}>Tozalash</Text>
                </Pressable>
              </View>
            )}
            {invalidRange && (
              <Text style={styles.error} accessibilityRole="alert">
                Boshlanish sanasi tugash sanasidan keyin bo'lmasligi kerak.
              </Text>
            )}
            {tooLong && (
              <Text style={styles.error} accessibilityRole="alert">
                Sana oralig'i 3660 kundan oshmasligi kerak.
              </Text>
            )}
            {!!current?.error && (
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
            )}
            {!current && !invalidRange && !tooLong && (
              <View style={styles.loading}>
                <LoadingMark size={48} />
                <Text style={styles.hint}>Statistika yuklanmoqda...</Text>
              </View>
            )}
            {data && (
              <>
                <View style={styles.tabs}>
                  {periods.map((item) => (
                    <Pressable
                      key={item.id}
                      style={[
                        styles.tab,
                        period === item.id && styles.selectedTab,
                      ]}
                      onPress={() => setPeriod(item.id)}
                      accessibilityRole="button"
                      accessibilityState={{ selected: period === item.id }}
                    >
                      <Text
                        style={
                          period === item.id ? styles.selectedText : styles.link
                        }
                      >
                        {item.label}
                      </Text>
                    </Pressable>
                  ))}
                </View>
                <Text style={styles.dateText}>{chartDate}</Text>
                <View style={styles.summary}>
                  <View style={[styles.summaryCard, styles.purple]}>
                    <Text style={styles.hint}>Savdolar</Text>
                    <Text style={styles.count}>{totals?.count} ta</Text>
                    <Text style={styles.hint}>
                      {data.meta.sellerCount} sotuvchi
                    </Text>
                  </View>
                  <View style={[styles.summaryCard, styles.blue]}>
                    <Text style={styles.hint}>Sotilgan summa</Text>
                    <Text style={styles.money}>
                      {formatMoney(totals!.soldAmount)}
                    </Text>
                    <Text style={styles.hint}>
                      {formatMoneyWithUnits(totals!.soldAmount, true)}
                    </Text>
                  </View>
                </View>
                <View style={[styles.card, styles.green]}>
                  <Text style={styles.hint}>Boshlang'ich to'lovlar</Text>
                  <Text style={styles.money}>
                    {formatMoney(totals!.downPaymentAmount)}
                  </Text>
                  <Text style={styles.hint}>
                    {formatMoneyWithUnits(totals!.downPaymentAmount, true)}
                  </Text>
                </View>
                <View style={styles.card}>
                  <Text style={styles.sectionTitle}>Sotuvchilar ulushi</Text>
                  <View style={styles.tabs}>
                    {metrics.map((item) => (
                      <Pressable
                        key={item.id}
                        style={[
                          styles.metricTab,
                          metric === item.id && styles.selectedTab,
                        ]}
                        onPress={() => setMetric(item.id)}
                        accessibilityRole="button"
                        accessibilityState={{ selected: metric === item.id }}
                      >
                        <Text
                          style={
                            metric === item.id
                              ? styles.selectedText
                              : styles.link
                          }
                        >
                          {item.label}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                  <SellerPieChart
                    sellers={data.sellers}
                    period={period}
                    metric={metric}
                  />
                </View>
                <Text style={styles.hint}>
                  Savdo summasi — shartnomalar jami. Boshlang'ich — savdo
                  yaratilgan paytdagi to'lov.
                </Text>
                <View style={styles.listHeading}>
                  <Text style={styles.sectionTitle}>
                    Sotuvchilar natijalari
                  </Text>
                  <Text style={styles.hint}>{sellers.length} sotuvchi</Text>
                </View>
              </>
            )}
          </View>
        }
        renderItem={({ item, index }) => {
          const expanded = expandedSellerId === item.sellerId;
          const activeValue = item[period];
          return (
            <Pressable
              style={[
                styles.card,
                styles.sellerCard,
                expanded && styles.expandedSellerCard,
              ]}
              onPress={() =>
                setExpandedSellerId(expanded ? null : item.sellerId)
              }
              accessibilityRole="button"
              accessibilityLabel={`${item.sellerName || "Ismsiz sotuvchi"} sotuvchisining to'liq statistikasi`}
              accessibilityState={{ expanded }}
            >
              <View style={styles.sellerHeading}>
                <View style={styles.rank}>
                  <Text style={styles.rankText}>{index + 1}</Text>
                </View>
                <View style={styles.flex}>
                  <Text style={styles.sectionTitle}>
                    {item.sellerName || "Ismsiz sotuvchi"}
                  </Text>
                  <Text style={styles.hint}>
                    {activeValue.count} ta savdo ·{" "}
                    {formatMoney(activeValue.soldAmount)}
                  </Text>
                </View>
                <Text style={[styles.chevron, expanded && styles.chevronOpen]}>
                  {expanded ? "⌃" : "⌄"}
                </Text>
              </View>
              {expanded && (
                <View style={styles.sellerDetails}>
                  {periods.map((option) => (
                    <PeriodRow
                      key={option.id}
                      label={option.label}
                      value={item[option.id]}
                      active={period === option.id}
                    />
                  ))}
                  {(item.organizationName ||
                    (item.organizationId &&
                      organizationNames[item.organizationId])) && (
                    <Text style={styles.hint}>
                      Tashkilot:{" "}
                      {item.organizationName ||
                        organizationNames[item.organizationId!]}
                    </Text>
                  )}
                  {(item.mijoz_id ?? item.customerMijozId) != null && (
                    <Text style={styles.hint}>
                      Mijoz ID: #{item.mijoz_id ?? item.customerMijozId}
                    </Text>
                  )}
                  {item.customerId && (
                    <Text style={styles.hint}>
                      Mijoz raqami: {item.customerId}
                    </Text>
                  )}
                </View>
              )}
            </Pressable>
          );
        }}
        ListEmptyComponent={
          data && !sellers.length ? (
            <View style={styles.card}>
              <Text style={styles.sectionTitle}>Sotuvchi topilmadi</Text>
              <Text style={styles.hint}>
                Sotuvchi filtrini tozalab ko'ring.
              </Text>
            </View>
          ) : null
        }
      />
      <Modal
        visible={pickerOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setPickerOpen(false)}
      >
        <View
          style={[
            styles.overlay,
            { paddingTop: insets.top + 24, paddingBottom: insets.bottom + 16 },
          ]}
        >
          <View style={styles.pickerCard} accessibilityViewIsModal>
            <View style={styles.listHeading}>
              <Text style={styles.sectionTitle}>Sotuvchini tanlang</Text>
              <Pressable
                style={styles.button}
                onPress={() => setPickerOpen(false)}
                accessibilityRole="button"
              >
                <Text style={styles.link}>Yopish</Text>
              </Pressable>
            </View>
            <TextInput
              style={styles.input}
              value={search}
              onChangeText={setSearch}
              placeholder="Sotuvchi ismi"
              accessibilityLabel="Sotuvchini qidirish"
              maxLength={100}
            />
            <FlatList
              data={options.filter((option) =>
                option.name
                  .toLocaleLowerCase()
                  .includes(search.trim().toLocaleLowerCase()),
              )}
              keyExtractor={(item) => item.id}
              keyboardShouldPersistTaps="handled"
              ListHeaderComponent={
                <Pressable
                  style={styles.pickerOption}
                  onPress={() => chooseSeller("")}
                  accessibilityRole="button"
                >
                  <Text style={styles.link}>Barcha sotuvchilar</Text>
                </Pressable>
              }
              renderItem={({ item }) => (
                <Pressable
                  style={styles.pickerOption}
                  onPress={() => chooseSeller(item.id)}
                  accessibilityRole="button"
                  accessibilityState={{
                    selected: filters.sellerId === item.id,
                  }}
                >
                  <Text style={styles.filterTitle}>{item.name}</Text>
                </Pressable>
              )}
              ListEmptyComponent={
                <Text style={styles.hint}>Sotuvchi topilmadi.</Text>
              }
            />
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#F5F7FB" },
  header: { paddingHorizontal: 16, paddingBottom: 16 },
  title: { color: "#172536", fontSize: 24, fontWeight: "800" },
  content: {
    width: "100%",
    maxWidth: 760,
    alignSelf: "center",
    paddingHorizontal: 16,
  },
  section: { gap: 12, marginBottom: 12 },
  card: {
    padding: 16,
    borderRadius: 18,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#E2E8F0",
    gap: 10,
  },
  flex: { flex: 1 },
  filterToggle: {
    minHeight: 58,
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    backgroundColor: "#FFFFFF",
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  filterTitle: { color: "#172536", fontSize: 14, fontWeight: "700" },
  hint: { color: "#627184", fontSize: 12, lineHeight: 18 },
  link: { color: "#7654B5", fontSize: 13, fontWeight: "700" },
  button: { minHeight: 44, justifyContent: "center", paddingHorizontal: 4 },
  tabs: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  tab: {
    minHeight: 44,
    paddingHorizontal: 12,
    justifyContent: "center",
    backgroundColor: "#EBEFF5",
    borderRadius: 10,
  },
  metricTab: {
    minHeight: 44,
    paddingHorizontal: 10,
    justifyContent: "center",
    backgroundColor: "#F0F2F7",
    borderRadius: 10,
  },
  selectedTab: { backgroundColor: "#7654B5" },
  selectedText: { color: "#FFFFFF", fontSize: 13, fontWeight: "700" },
  error: { color: "#B42318", fontSize: 14, lineHeight: 20 },
  loading: { alignItems: "center", paddingVertical: 30, gap: 10 },
  dateText: { color: "#45586E", fontSize: 13, fontWeight: "600" },
  summary: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  summaryCard: {
    flex: 1,
    minWidth: 130,
    padding: 16,
    borderRadius: 16,
    gap: 8,
  },
  purple: { backgroundColor: "#F0EAFC" },
  blue: { backgroundColor: "#EAF4FF" },
  green: { backgroundColor: "#E8F5EE", borderColor: "#D8EDE1" },
  count: { color: "#172536", fontSize: 30, fontWeight: "800" },
  money: { color: "#172536", fontSize: 19, fontWeight: "800" },
  sectionTitle: { color: "#172536", fontSize: 17, fontWeight: "800" },
  listHeading: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  sellerCard: { marginBottom: 12 },
  expandedSellerCard: { borderColor: "#C6B8E8" },
  sellerHeading: { flexDirection: "row", alignItems: "center", gap: 10 },
  chevron: { color: "#7654B5", fontSize: 20, fontWeight: "800" },
  chevronOpen: { marginTop: 4 },
  sellerDetails: { gap: 8 },
  rank: {
    width: 34,
    height: 34,
    borderRadius: 11,
    backgroundColor: "#F0EAFC",
    alignItems: "center",
    justifyContent: "center",
  },
  rankText: { color: "#7654B5", fontWeight: "800" },
  periodRow: {
    borderRadius: 10,
    padding: 10,
    backgroundColor: "#F7F9FC",
    gap: 3,
  },
  activePeriod: { backgroundColor: "#F0EAFC" },
  periodHeading: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  periodLabel: { color: "#45586E", fontSize: 12, fontWeight: "600" },
  countBadge: { color: "#7654B5", fontSize: 13, fontWeight: "800" },
  rowMoney: { color: "#172536", fontSize: 15, fontWeight: "700" },
  overlay: {
    flex: 1,
    backgroundColor: "#17253688",
    paddingHorizontal: 16,
    justifyContent: "center",
  },
  pickerCard: {
    maxHeight: "85%",
    backgroundColor: "#FFFFFF",
    borderRadius: 20,
    padding: 16,
    gap: 12,
  },
  input: {
    minHeight: 48,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#D7DFE8",
    paddingHorizontal: 12,
    color: "#172536",
  },
  pickerOption: {
    minHeight: 48,
    justifyContent: "center",
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: "#EDF1F5",
  },
});
