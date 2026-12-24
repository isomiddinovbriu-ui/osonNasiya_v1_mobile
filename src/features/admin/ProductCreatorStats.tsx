import { router, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { ApiError, apiRequest } from "./api";
import { formatDate } from "./customers";
import { tashkentToday } from "./dailyPlans";
import DateFilterField, { formatUzDate } from "./DateFilterField";
import LoadingMark from "./LoadingMark";
import {
    getProductStatistics,
    type ProductStatistics,
    type ProductStatisticsFilters,
} from "./productStatistics";
import { getStoredToken } from "./session";

type Option = { id: string; name: string; universalId?: string };

function initialFilters(): ProductStatisticsFilters {
  const today = tashkentToday();
  return {
    period: "today",
    date: today,
    from: today,
    to: today,
    categoryId: "",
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

export default function ProductCreatorStats({
  refreshKey,
  onSessionExpired,
}: {
  refreshKey: number;
  onSessionExpired: () => Promise<void>;
}) {
  const [filters, setFilters] = useState(initialFilters);
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{
    filters: ProductStatisticsFilters;
    data: ProductStatistics | null;
    error: string;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const invalidRange = filters.period === "range" && filters.from > filters.to;
  const tooLong =
    filters.period === "range" &&
    (Date.parse(filters.to) - Date.parse(filters.from)) / 86400000 > 3660;
  useFocusEffect(
    useCallback(() => {
      void refreshKey;
      void attempt;
      if (invalidRange || tooLong) return;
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
          const data = await getProductStatistics(token, filters);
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
                cause instanceof Error
                  ? cause.message
                  : "Statistika yuklanmadi.",
            });
        } finally {
          if (active) setLoading(false);
        }
      })();
      return () => {
        active = false;
      };
    }, [filters, refreshKey, attempt, invalidRange, tooLong, onSessionExpired]),
  );

  function change(patch: Partial<ProductStatisticsFilters>) {
    setFilters((current) => ({ ...current, ...patch, page: 1 }));
  }
  const current = result?.filters === filters ? result : null;
  const data = !invalidRange && !tooLong ? current?.data : null;
  const today = tashkentToday();
  const periodLabel =
    filters.period === "today"
      ? "Bugungi statistika"
      : filters.period === "date"
        ? formatUzDate(filters.date)
        : `${formatUzDate(filters.from)} — ${formatUzDate(filters.to)}`;
  const pages = data
    ? Math.max(1, Math.ceil(data.meta.total / data.meta.limit))
    : 1;
  return (
    <View style={styles.container}>
      <Text style={styles.title}>Men yaratgan mahsulotlar</Text>
      <Text style={styles.hint}>
        Yaratilgan sana bo'yicha statistika va ro'yxat
      </Text>
      <View style={styles.card}>
        <View style={styles.tabs}>
          {(
            [
              { period: "today", label: "Bugun" },
              { period: "date", label: "Sana" },
              { period: "range", label: "Sana oralig'i" },
            ] as const
          ).map((item) => (
            <Pressable
              key={item.period}
              style={[
                styles.tab,
                filters.period === item.period && styles.selectedTab,
              ]}
              onPress={() => change({ period: item.period })}
              accessibilityRole="button"
              accessibilityState={{ selected: filters.period === item.period }}
            >
              <Text
                style={[
                  styles.tabText,
                  filters.period === item.period && styles.selectedText,
                ]}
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
            todayKey={today}
            modal
            quickPresets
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
            Boshlanish sanasi tugash sanasidan keyin bo'lmasligi kerak.
          </Text>
        )}
        {tooLong && (
          <Text style={styles.error} accessibilityRole="alert">
            Sana oralig'i 3660 kundan oshmasligi kerak.
          </Text>
        )}
        <CatalogPicker
          label="Guruh"
          path="/product-categories"
          value={filters.categoryId}
          onChange={(categoryId) => change({ categoryId, productId: "" })}
          refreshKey={refreshKey}
          onSessionExpired={onSessionExpired}
        />
        <CatalogPicker
          label="Mahsulot"
          path={
            filters.categoryId
              ? `/products?categoryId=${encodeURIComponent(filters.categoryId)}`
              : "/products"
          }
          value={filters.productId}
          onChange={(productId) => change({ productId })}
          refreshKey={refreshKey}
          onSessionExpired={onSessionExpired}
        />
        <Pressable
          style={styles.option}
          onPress={() => setFilters(initialFilters())}
          accessibilityRole="button"
        >
          <Text style={styles.link}>Filtrlarni tozalash</Text>
        </Pressable>
      </View>
      <Text style={styles.period}>{periodLabel}</Text>
      <View style={styles.summary}>
        <View style={[styles.stat, styles.todayStat]}>
          <Text style={styles.label}>Bugun yaratilgan</Text>
          <Text style={styles.count}>{data ? data.meta.todayTotal : "—"}</Text>
          <Text style={styles.hint}>Bugungi jami mahsulotlar</Text>
        </View>
        <View style={styles.stat}>
          <Text style={styles.label}>Filtr bo'yicha jami</Text>
          <Text style={styles.count}>{data ? data.meta.total : "—"}</Text>
          <Text style={styles.hint}>Barcha sahifalar bo'yicha</Text>
        </View>
      </View>
      {loading && !invalidRange && !tooLong && (
        <View style={styles.center}>
          <LoadingMark size={48} />
          <Text style={styles.hint}>Mahsulotlar yuklanmoqda…</Text>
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
      {data?.products.map((product) => (
        <Pressable
          key={product.id}
          style={styles.card}
          onPress={() =>
            router.push({
              pathname: "/catalog/product-detail",
              params: {
                productId: product.id,
                productName: product.name,
                universalId: product.universalId,
              },
            })
          }
          accessibilityRole="button"
          accessibilityLabel={`${product.name}, mahsulot tafsiloti`}
        >
          <Text style={styles.link}>{product.universalId}</Text>
          <Text style={styles.productName}>{product.name}</Text>
          {!!product.title && <Text style={styles.value}>{product.title}</Text>}
          {!!product.createdAt && (
            <Text style={styles.hint}>
              Yaratilgan: {formatDate(product.createdAt)}
            </Text>
          )}
          <Text style={styles.link}>Tafsilotlar ›</Text>
        </Pressable>
      ))}
      {data && !data.products.length && (
        <View style={styles.card}>
          <Text style={styles.productName}>Mahsulot topilmadi</Text>
          <Text style={styles.hint}>
            Tanlangan sana va filtrlarga mos yaratgan mahsulotlaringiz yo'q.
          </Text>
        </View>
      )}
      {data && pages > 1 && (
        <View style={styles.pagination}>
          <Pressable
            style={[styles.pageButton, filters.page <= 1 && styles.disabled]}
            disabled={filters.page <= 1}
            onPress={() =>
              setFilters((current) => ({ ...current, page: current.page - 1 }))
            }
            accessibilityRole="button"
            accessibilityLabel="Oldingi sahifa"
          >
            <Text style={styles.link}>‹ Oldingi</Text>
          </Pressable>
          <Text style={styles.hint}>
            {data.meta.page} / {pages}
          </Text>
          <Pressable
            style={[
              styles.pageButton,
              filters.page >= pages && styles.disabled,
            ]}
            disabled={filters.page >= pages}
            onPress={() =>
              setFilters((current) => ({ ...current, page: current.page + 1 }))
            }
            accessibilityRole="button"
            accessibilityLabel="Keyingi sahifa"
          >
            <Text style={styles.link}>Keyingi ›</Text>
          </Pressable>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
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
  tabs: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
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
  count: { fontSize: 30, fontWeight: "800", color: "#172536" },
  center: { alignItems: "center", padding: 24, gap: 10 },
  productName: { color: "#172536", fontSize: 17, fontWeight: "700" },
  pagination: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  pageButton: {
    padding: 12,
    minHeight: 44,
    backgroundColor: "#FFFFFF",
    borderRadius: 10,
  },
  disabled: { opacity: 0.4 },
});
