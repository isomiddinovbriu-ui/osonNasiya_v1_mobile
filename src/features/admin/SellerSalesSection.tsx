import { router, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { ApiError, apiRequest } from "./api";
import { formatMoney } from "./customers";
import { tashkentToday } from "./dailyPlans";
import DateFilterField, { formatUzDate } from "./DateFilterField";
import LoadingMark from "./LoadingMark";
import { formatMoneyWithUnits } from "./money";
import {
  getSellerSales,
  type SellerSalesFilters,
  type SellerSalesReport,
} from "./sellerSales";
import { getStoredToken } from "./session";

type Option = { id: string; name: string; universalId?: string };

function initialFilters(reports = false): SellerSalesFilters {
  const today = tashkentToday();
  return {
    period: reports ? "all" : "today",
    date: today,
    from: today,
    to: today,
    groupId: "",
    productId: "",
    page: 1,
  };
}

function CatalogPicker({
  label,
  path,
  value,
  onChange,
  refreshKey,
  onSessionExpired,
}: {
  label: string;
  path: string;
  value: string;
  onChange: (id: string) => void;
  refreshKey: number;
  onSessionExpired: () => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{
    path: string;
    options: Option[];
    error: string;
  } | null>(null);
  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const token = await getStoredToken();
        if (!token) {
          if (active) await onSessionExpired();
          return;
        }
        const response = await apiRequest<{
          categories?: Option[];
          products?: Option[];
        }>(path, { headers: { Authorization: `Bearer ${token}` } });
        if (active)
          setResult({
            path,
            options: response.categories ?? response.products ?? [],
            error: "",
          });
      } catch (cause) {
        if (!active) return;
        if (cause instanceof ApiError && cause.status === 401)
          await onSessionExpired();
        else
          setResult({
            path,
            options: [],
            error:
              cause instanceof Error ? cause.message : "Ro'yxat yuklanmadi.",
          });
      }
    })();
    return () => {
      active = false;
    };
  }, [path, refreshKey, attempt, onSessionExpired]);
  const current = result?.path === path ? result : null;
  const options = current?.options ?? [];
  const selected = options.find((item) => item.id === value);
  const matches = options.filter((item) =>
    `${item.name} ${item.universalId ?? ""}`
      .toLocaleLowerCase()
      .includes(search.trim().toLocaleLowerCase()),
  );
  function choose(id: string) {
    onChange(id);
    setOpen(false);
    setSearch("");
  }
  return (
    <View style={styles.picker}>
      <Text style={styles.label}>{label}</Text>
      <Pressable
        style={styles.trigger}
        onPress={() => setOpen((current) => !current)}
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${selected?.name ?? "Barchasi"}`}
        accessibilityState={{ expanded: open }}
      >
        <Text style={styles.value}>
          {selected?.name ?? (value ? "Tanlangan mahsulot" : "Barchasi")}
        </Text>
        <Text style={styles.link}>{open ? "−" : "+"}</Text>
      </Pressable>
      {open && (
        <View style={styles.options}>
          <TextInput
            style={styles.search}
            value={search}
            onChangeText={setSearch}
            placeholder={`${label}ni qidiring`}
            accessibilityLabel={`${label}ni qidiring`}
            maxLength={100}
          />
          <Pressable
            style={styles.option}
            onPress={() => choose("")}
            accessibilityRole="button"
          >
            <Text style={styles.link}>Barchasi</Text>
          </Pressable>
          {!current && <Text style={styles.hint}>Yuklanmoqda…</Text>}
          {!!current?.error && (
            <>
              <Text style={styles.error} accessibilityRole="alert">
                {current.error}
              </Text>
              <Pressable
                style={styles.option}
                onPress={() => setAttempt((value) => value + 1)}
                accessibilityRole="button"
              >
                <Text style={styles.link}>Qayta urinish</Text>
              </Pressable>
            </>
          )}
          {matches.slice(0, 8).map((item) => (
            <Pressable
              key={item.id}
              style={styles.option}
              onPress={() => choose(item.id)}
              accessibilityRole="button"
              accessibilityState={{ selected: item.id === value }}
            >
              <Text style={styles.value}>{item.name}</Text>
              {!!item.universalId && (
                <Text style={styles.hint}>{item.universalId}</Text>
              )}
            </Pressable>
          ))}
          {current && !current.error && !matches.length && (
            <Text style={styles.hint}>Topilmadi.</Text>
          )}
          {matches.length > 8 && (
            <Text style={styles.hint}>
              Yana {matches.length - 8} ta natija. Qidiruvni aniqlashtiring.
            </Text>
          )}
        </View>
      )}
    </View>
  );
}

export default function SellerSales({
  refreshKey,
  onSessionExpired,
  reports = false,
  onRefreshComplete,
}: {
  refreshKey: number;
  onSessionExpired: () => Promise<void>;
  reports?: boolean;
  onRefreshComplete?: () => void;
}) {
  const [filters, setFilters] = useState(() => initialFilters(reports));
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{
    filters: SellerSalesFilters;
    data: SellerSalesReport | null;
    error: string;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [customDate, setCustomDate] = useState(false);
  const invalidRange = filters.period === "range" && filters.from > filters.to;
  useFocusEffect(
    useCallback(() => {
      void refreshKey;
      void attempt;
      if (invalidRange) {
        onRefreshComplete?.();
        return;
      }
      let active = true;
      setLoading(true);
      setResult(null);
      void (async () => {
        try {
          const token = await getStoredToken();
          if (!token) {
            if (active) await onSessionExpired();
            return;
          }
          const data = await getSellerSales(token, filters);
          if (active) setResult({ filters, data, error: "" });
        } catch (cause) {
          if (!active) return;
          if (cause instanceof ApiError && cause.status === 401)
            await onSessionExpired();
          else
            setResult({
              filters,
              data: null,
              error:
                cause instanceof Error ? cause.message : "Savdolar yuklanmadi.",
            });
        } finally {
          if (active) {
            setLoading(false);
            onRefreshComplete?.();
          }
        }
      })();
      return () => {
        active = false;
      };
    }, [filters, refreshKey, attempt, invalidRange, onSessionExpired, onRefreshComplete]),
  );

  function change(patch: Partial<SellerSalesFilters>) {
    setFilters((current) => ({ ...current, ...patch, page: 1 }));
  }
  const current = result?.filters === filters ? result : null;
  const data = !invalidRange ? current?.data : null;
  const today = tashkentToday();
  const presets = [
    { label: "Bugun", days: 0 },
    { label: "Kecha", days: 1 },
    { label: "3 kun oldin", days: 3 },
    { label: "1 hafta oldin", days: 7 },
  ].map((item) => {
    const date = new Date(`${today}T00:00:00Z`);
    date.setUTCDate(date.getUTCDate() - item.days);
    return { ...item, date: date.toISOString().slice(0, 10) };
  });
  const selectedPreset = customDate
    ? undefined
    : filters.period === "today"
      ? presets[0]
      : filters.period === "date"
        ? presets.find((item) => item.date === filters.date)
        : undefined;
  const periodLabel =
    filters.period === "all"
      ? "Barcha davr"
      : filters.period === "today"
        ? "Bugungi sotuvlar"
        : filters.period === "date"
          ? formatUzDate(filters.date)
          : `${formatUzDate(filters.from)} — ${formatUzDate(filters.to)}`;
  const yesterdaySelected = !reports && filters.period === "yesterday";
  const dayLabel = yesterdaySelected ? "Kechagi" : "Bugungi";
  const selectedDate = yesterdaySelected ? presets[1].date : today;
  const useFilteredTotals = reports || yesterdaySelected;
  const total = useFilteredTotals ? data?.meta.total : data?.meta.todayTotal;
  const soldAmount = useFilteredTotals ? data?.meta.soldAmount : data?.meta.todaySoldAmount;
  const downPaymentAmount = useFilteredTotals
    ? data?.meta.downPaymentAmount
    : data?.meta.todayDownPaymentAmount;
  return (
    <View style={styles.container}>
      <Text style={styles.title}>
        {reports ? "Savdo hisobotlari" : `${dayLabel} savdolarim`}
      </Text>
      {!reports && (
        <View style={styles.tabs}>
          {([
            { period: "today", label: "Bugungi savdolar" },
            { period: "yesterday", label: "Kechagi savdolar" },
          ] as const).map((item) => {
            const selected = filters.period === item.period;
            return (
              <Pressable
                key={item.period}
                style={[styles.tab, styles.dayTab, selected && styles.selectedTab]}
                onPress={() => {
                  if (!selected) change({ period: item.period });
                }}
                accessibilityRole="button"
                accessibilityLabel={item.label}
                accessibilityState={{ selected }}
              >
                <Text style={[styles.tabText, selected && styles.selectedText]}>
                  {item.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      )}
      {!reports && (
        <Pressable
          style={[styles.listButton, styles.allSalesButton]}
          onPress={() => router.push("/seller-reports")}
          accessibilityRole="button"
          accessibilityLabel="Barcha savdolarim"
        >
          <Text style={[styles.listButtonText, styles.allSalesButtonText]}>
            Barcha savdolarim ›
          </Text>
        </Pressable>
      )}
      <Text style={styles.hint}>
        {reports
          ? "Barcha savdolaringiz, shartnoma summalari va boshlang'ich to'lovlar"
          : `${dayLabel} savdolar va boshlang'ich to'lovlar · Toshkent vaqti`}
      </Text>
      {reports && (
        <Pressable
          style={styles.filterToggle}
          onPress={() => setFiltersOpen((current) => !current)}
          accessibilityRole="button"
          accessibilityLabel="Sotuv filtrlarini ochish yoki yopish"
          accessibilityState={{ expanded: filtersOpen }}
        >
          <View style={styles.filterHeading}>
            <Text style={styles.period}>{periodLabel}</Text>
            <Text style={styles.hint}>
              {filtersOpen ? "Filtrlarni yopish" : "Sana va filtrlarni tanlash"}
              {filters.groupId || filters.productId ? " · Filtr faol" : ""}
            </Text>
          </View>
          <Text style={styles.link}>{filtersOpen ? "⌃" : "⌄"}</Text>
        </Pressable>
      )}
      {reports && filtersOpen && (
        <View style={styles.card}>
          <View style={styles.presetRow}>
            {presets.map((item) => (
              <Pressable
                key={item.label}
                style={[
                  styles.tab,
                  styles.presetTab,
                  selectedPreset?.days === item.days && styles.selectedTab,
                ]}
                onPress={() => {
                  setCustomDate(false);
                  change({
                    period: item.days === 0 ? "today" : "date",
                    date: item.date,
                  });
                }}
                accessibilityRole="button"
                accessibilityState={{
                  selected: selectedPreset?.days === item.days,
                }}
              >
                <Text
                  style={[
                    styles.tabText,
                    styles.presetText,
                    selectedPreset?.days === item.days && styles.selectedText,
                  ]}
                >
                  {item.label}
                </Text>
              </Pressable>
            ))}
          </View>
          <View style={styles.tabs}>
            {(
              [
                { period: "all", label: "Barcha davr" },
                { period: "date", label: "Boshqa sana" },
                { period: "range", label: "Sana oralig'i" },
              ] as const
            ).map((item) => {
              const selected =
                filters.period === item.period &&
                (item.period !== "date" || customDate);
              return (
                <Pressable
                  key={item.period}
                  style={[styles.tab, selected && styles.selectedTab]}
                  onPress={() => {
                    setCustomDate(item.period === "date");
                    change({ period: item.period });
                  }}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                >
                  <Text
                    style={[styles.tabText, selected && styles.selectedText]}
                  >
                    {item.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          {filters.period === "date" && customDate && (
            <DateFilterField
              label="Sana"
              value={filters.date}
              onChange={(date) => change({ date })}
              todayKey={today}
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
                todayKey={today}
                modal
              />
              <DateFilterField
                label="Tugash sanasi"
                value={filters.to}
                onChange={(to) => change({ to })}
                todayKey={today}
                modal
              />
            </>
          )}
          {invalidRange && (
            <Text style={styles.error} accessibilityRole="alert">
              Boshlanish sanasi tugash sanasidan keyin bo&apos;lmasligi kerak.
            </Text>
          )}
          <CatalogPicker
            label="Guruh"
            path="/product-categories"
            value={filters.groupId}
            onChange={(groupId) => change({ groupId, productId: "" })}
            refreshKey={refreshKey}
            onSessionExpired={onSessionExpired}
          />
          <CatalogPicker
            label="Mahsulot"
            path={
              filters.groupId
                ? `/products?categoryId=${encodeURIComponent(filters.groupId)}`
                : "/products"
            }
            value={filters.productId}
            onChange={(productId) => change({ productId })}
            refreshKey={refreshKey}
            onSessionExpired={onSessionExpired}
          />
          <Pressable
            style={styles.option}
            onPress={() => {
              setCustomDate(false);
              setFilters(initialFilters(reports));
            }}
            accessibilityRole="button"
          >
            <Text style={styles.link}>Tozalash</Text>
          </Pressable>
        </View>
      )}
      <View style={styles.summary}>
        <View style={[styles.stat, !reports && styles.todayStat]}>
          <Text style={styles.label}>
            {!reports
              ? `${dayLabel} jami savdolar`
              : filters.period === "all" ? "Jami savdolar" : "Filtr bo'yicha jami"}
          </Text>
          <Text style={styles.count}>
            {data ? `${total} ta` : "—"}
          </Text>
          <Text style={styles.amount}>
            {soldAmount !== undefined ? formatMoney(soldAmount) : "—"}
          </Text>
          {data && (
            <Text style={styles.hint}>
              {formatMoneyWithUnits(soldAmount ?? 0, true)}
            </Text>
          )}
          <Text style={styles.hint}>
            {reports ? "Barcha sahifalar bo'yicha" : formatUzDate(selectedDate)}
          </Text>
        </View>
      </View>
      <View style={styles.summary}>
        <View style={[
          styles.stat,
          { backgroundColor: reports ? "#FFF3E3" : "#E8F5EE" },
        ]}>
          <Text style={styles.label}>
            {!reports
              ? `${dayLabel} boshlang'ich to'lovlar`
              : filters.period === "all"
                ? "Jami boshlang'ich to'lovlar"
                : "Filtr bo'yicha boshlang'ich to'lovlar"}
          </Text>
          <Text style={styles.amount}>
            {downPaymentAmount !== undefined ? formatMoney(downPaymentAmount) : "—"}
          </Text>
          {data && (
            <Text style={styles.hint}>
              {formatMoneyWithUnits(downPaymentAmount ?? 0, true)}
            </Text>
          )}
          <Text style={styles.hint}>
            {reports ? "Barcha sahifalar bo'yicha" : formatUzDate(selectedDate)}
          </Text>
        </View>
      </View>
      <Text style={styles.hint}>
        Savdo summasi — shartnomalar jami. Boshlang&apos;ich to&apos;lov — savdo
        yaratilgan paytdagi summa.
      </Text>
      {loading && !invalidRange && (
        <View style={styles.center}>
          <LoadingMark size={48} />
          <Text style={styles.hint}>Savdolar yuklanmoqda…</Text>
        </View>
      )}
      {!!current?.error && (
        <View style={styles.card}>
          <Text style={styles.error} accessibilityRole="alert">
            {current.error}
          </Text>
          <Pressable
            style={styles.option}
            onPress={() => setAttempt((value) => value + 1)}
            accessibilityRole="button"
          >
            <Text style={styles.link}>Qayta urinish</Text>
          </Pressable>
        </View>
      )}
      {reports && (
        <Pressable
          style={styles.listButton}
          onPress={() => router.push("/my-sales")}
          accessibilityRole="button"
          accessibilityLabel="Mijozlar ro'yxatini ochish"
        >
          <Text style={styles.listButtonText}>
            O&apos;zimning Mijozlarim ro&apos;yxatini ko&apos;rish ›
          </Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  listButton: {
    minHeight: 52,
    padding: 16,
    backgroundColor: "#7654B5",
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  listButtonText: { color: "#FFFFFF", fontSize: 15, fontWeight: "700" },
  allSalesButton: {
    backgroundColor: "#E8F2FF",
    borderWidth: 1,
    borderColor: "#C9DFFD",
  },
  allSalesButtonText: { color: "#1967B3" },
  container: { gap: 12, marginTop: 20 },
  title: { fontSize: 21, fontWeight: "800", color: "#172536" },
  hint: { fontSize: 12, color: "#627184", lineHeight: 18 },
  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    padding: 16,
    gap: 8,
    borderWidth: 1,
    borderColor: "#E2E8F0",
  },
  filterToggle: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 64,
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: "#E2E8F0",
  },
  filterHeading: { flex: 1, gap: 4 },
  tabs: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  dayTab: { flex: 1, alignItems: "center", paddingHorizontal: 8 },
  presetRow: { flexDirection: "row", gap: 4 },
  presetTab: { flex: 1, paddingHorizontal: 4, alignItems: "center" },
  presetText: { fontSize: 11, textAlign: "center" },
  tab: {
    paddingHorizontal: 14,
    minHeight: 44,
    justifyContent: "center",
    borderRadius: 10,
    backgroundColor: "#F2F5F8",
  },
  selectedTab: { backgroundColor: "#7654B5" },
  tabText: { color: "#45586E", fontSize: 13, fontWeight: "700" },
  selectedText: { color: "#FFFFFF" },
  picker: { gap: 6, marginTop: 8 },
  label: { color: "#45586E", fontSize: 13, fontWeight: "600" },
  trigger: {
    minHeight: 48,
    borderWidth: 1,
    borderColor: "#D7DFE8",
    borderRadius: 10,
    padding: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  value: { color: "#172536", fontSize: 14, flexShrink: 1 },
  options: {
    gap: 4,
    padding: 10,
    backgroundColor: "#F6F8FB",
    borderRadius: 10,
  },
  search: {
    backgroundColor: "#FFFFFF",
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#D7DFE8",
    padding: 12,
    minHeight: 44,
    color: "#172536",
  },
  option: { minHeight: 44, justifyContent: "center", paddingVertical: 8 },
  link: { color: "#7654B5", fontSize: 13, fontWeight: "700" },
  error: { color: "#B42318", lineHeight: 20 },
  period: { color: "#172536", fontSize: 15, fontWeight: "700" },
  summary: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  stat: {
    flex: 1,
    minWidth: 135,
    backgroundColor: "#EAF4FF",
    borderRadius: 14,
    padding: 14,
    gap: 8,
  },
  todayStat: { backgroundColor: "#F0EAFC" },
  amount: { color: "#172536", fontSize: 17, fontWeight: "700" },
  count: { fontSize: 30, fontWeight: "800", color: "#172536" },
  center: { alignItems: "center", padding: 24, gap: 10 },
});
