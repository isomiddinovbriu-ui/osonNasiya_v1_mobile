import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { SymbolView } from "expo-symbols";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
    Animated,
    FlatList,
    KeyboardAvoidingView,
    Modal,
    Platform,
    Pressable,
    ScrollView,
    StyleSheet,
    Text,
    TextInput,
    View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ApiError, apiRequest, getAuthSession, type User } from "./api";
import ContactDatePicker from "./ContactDatePicker";
import { formatDate, formatMoney } from "./customers";
import {
    formatPlanDate,
    getDailyPlans,
    isObjectId,
    tashkentToday,
    validPlanDate,
    type DailyPlan,
    type PlanCustomer,
} from "./dailyPlans";
import DateFilterField from "./DateFilterField";
import { PullRefreshControl, PullRefreshFeedback } from "./PullRefresh";
import RegionSearchPicker from "./RegionSearchPicker";
import { deleteStoredToken, getStoredToken } from "./session";
import StaffFilterPicker from "./StaffFilterPicker";

type Region = { id: string; name: string };
const pageSize = 20;

export default function DailyPlansPage() {
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [regions, setRegions] = useState<Region[]>([]);
  const [regionId, setRegionId] = useState("");
  const [regionPickerOpen, setRegionPickerOpen] = useState(false);
  const [regionSearch, setRegionSearch] = useState("");
  const regionSearchRef = useRef<TextInput>(null);
  const [date, setDate] = useState(tashkentToday);
  const [dateMode, setDateMode] = useState<"today" | "custom">("today");
  const [filterDate, setFilterDate] = useState("");
  const [filterRegion, setFilterRegion] = useState("");
  const [filterOwner, setFilterOwner] = useState("");
  const [planQuery, setPlanQuery] = useState("");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [plans, setPlans] = useState<DailyPlan[]>([]);
  const [plan, setPlan] = useState<DailyPlan | null>(null);
  const [detailsPlanId, setDetailsPlanId] = useState<string | null>(null);
  const [customers, setCustomers] = useState<PlanCustomer[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [customerSearch, setCustomerSearch] = useState("");
  const [appliedCustomerSearch, setAppliedCustomerSearch] = useState("");
  const [customersLoading, setCustomersLoading] = useState(false);
  const customerRequestId = useRef(0);
  const [busy, setBusy] = useState(false);
  const [closePlanId, setClosePlanId] = useState<string | null>(null);
  const statusRequest = useRef(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const dismissError = useCallback(() => setError(""), []);
  const dismissNotice = useCallback(() => setNotice(""), []);

  const expire = useCallback(async () => {
    await deleteStoredToken();
    router.replace("/");
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const access = await getStoredToken();
      if (!access) {
        router.replace("/");
        return;
      }
      const headers = { Authorization: `Bearer ${access}` };
      const [session, regionResult, list] = await Promise.all([
        getAuthSession({ headers }),
        apiRequest<{ regions: Region[] }>("/regions", { headers }),
        getDailyPlans(access, planQuery),
      ]);
      if (
        !["yiguvchi", "org_admin", "super_admin"].includes(session.user.role)
      ) {
        router.replace("/");
        return;
      }
      setToken(access);
      setUser(session.user);
      setRegions(regionResult.regions);
      setPlans(list.plans);
      if (id && isObjectId(id)) {
        const detail = await apiRequest<{ plan: DailyPlan }>(
          `/daily-plans/${id}`,
          { headers },
        );
        setPlan(detail.plan);
      } else setPlan(null);
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 401) await expire();
      else
        setError(
          cause instanceof Error ? cause.message : "Rejalar yuklanmadi.",
        );
    } finally {
      setLoading(false);
    }
  }, [id, expire, planQuery]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  useEffect(() => {
    const timer = setTimeout(() => {
      setPage(1);
      setAppliedCustomerSearch(customerSearch.trim());
    }, 350);
    return () => clearTimeout(timer);
  }, [customerSearch]);

  function resetCustomerView() {
    customerRequestId.current += 1;
    setCustomerSearch("");
    setAppliedCustomerSearch("");
    setCustomers([]);
    setTotal(0);
    setPage(1);
    setCustomersLoading(false);
  }

  const activePlanId = plan?.id;
  const loadCustomers = useCallback(async () => {
    if (!token || !activePlanId || activePlanId !== id) return;
    const requestId = ++customerRequestId.current;
    setCustomersLoading(true);
    setCustomers([]);
    setTotal(0);
    try {
      const searchQuery = appliedCustomerSearch
        ? `&search=${encodeURIComponent(appliedCustomerSearch)}`
        : "";
      const result = await apiRequest<{
        customers: PlanCustomer[];
        total: number;
      }>(
        `/daily-plans/${activePlanId}/customers?page=${page}&limit=${pageSize}${searchQuery}`,
        { headers: { Authorization: `Bearer ${token}` } },
      );
      if (requestId === customerRequestId.current) {
        setCustomers(result.customers);
        setTotal(result.total);
      }
    } catch (cause) {
      if (requestId === customerRequestId.current) {
        if (cause instanceof ApiError && cause.status === 401) await expire();
        else
          setError(
            cause instanceof Error ? cause.message : "Mijozlar yuklanmadi.",
          );
      }
    } finally {
      if (requestId === customerRequestId.current) setCustomersLoading(false);
    }
  }, [token, activePlanId, id, page, appliedCustomerSearch, expire]);

  useFocusEffect(
    useCallback(() => {
      void loadCustomers();
    }, [loadCustomers]),
  );

  const refresh = useCallback(async () => {
    if (refreshing || loading || busy) return;
    setRefreshing(true);
    try {
      await Promise.all([load(), loadCustomers()]);
    } finally {
      setRefreshing(false);
    }
  }, [refreshing, loading, busy, load, loadCustomers]);

  async function createPlan() {
    if (!token || busy) return;
    const planDate = dateMode === "today" ? tashkentToday() : date;
    if (!isObjectId(regionId)) {
      setError("Hududni tanlang.");
      return;
    }
    if (!validPlanDate(planDate) || planDate < tashkentToday()) {
      setError("Bugungi yoki kelajak sanani tanlang.");
      return;
    }
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await apiRequest<{ plan: DailyPlan }>("/daily-plans", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ regionId, date: planDate }),
      });
      const reopened = plans.some(
        (item) => item.id === result.plan.id && item.status === "closed",
      );
      resetCustomerView();
      setPlan(result.plan);
      router.setParams({ id: result.plan.id });
      setPlans((current) =>
        current.some((item) => item.id === result.plan.id)
          ? current.map((item) =>
              item.id === result.plan.id ? result.plan : item,
            )
          : [result.plan, ...current],
      );
      setNotice(reopened ? "Mavjud reja qayta ochildi." : "Reja ochildi.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Reja ochilmadi.");
    } finally {
      setBusy(false);
    }
  }

  async function changeStatus(action: "close" | "reopen") {
    if (!token || !plan || busy || statusRequest.current) return;
    if (action === "close" && closePlanId !== plan.id) return;
    statusRequest.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await apiRequest(`/daily-plans/${plan.id}/${action}`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
      const result = await apiRequest<{ plan: DailyPlan }>(
        `/daily-plans/${plan.id}`,
        {
          headers: { Authorization: `Bearer ${token}` },
        },
      );
      setPlan(result.plan);
      setClosePlanId(null);
      setPlans((current) =>
        current.map((item) =>
          item.id === result.plan.id ? result.plan : item,
        ),
      );
      setNotice(action === "close" ? "Reja yopildi." : "Reja qayta ochildi.");
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Reja holati o'zgarmadi.",
      );
    } finally {
      statusRequest.current = false;
      setBusy(false);
    }
  }

  const today = tashkentToday();
  const employeeList = user?.role === "yiguvchi" && !plan;
  const sortedPlans = [...plans].sort((a, b) => {
    const priority = (item: DailyPlan) =>
      item.date === today && item.status === "open"
        ? 0
        : item.date === today
          ? 1
          : 2;
    return priority(a) - priority(b) || b.date.localeCompare(a.date);
  });
  const todayOpenPlan = sortedPlans.find(
    (item) =>
      item.date === today &&
      item.status === "open" &&
      item.ownerId === user?.id,
  );
  const canChange =
    plan &&
    user?.role === "yiguvchi" &&
    plan.ownerId === user.id &&
    plan.date === today;
  const canPay = user?.role === "yiguvchi" || user?.role === "org_admin";
  const searchPending = customerSearch.trim() !== appliedCustomerSearch;
  const regionName = (value: string) =>
    regions.find((item) => item.id === value)?.name || value;
  const selectedRegion = regions.find((item) => item.id === regionId);
  const visibleRegions = useMemo(() => {
    const query = regionSearch.trim().toLocaleLowerCase();
    return query
      ? regions.filter((item) => item.name.toLocaleLowerCase().includes(query))
      : regions;
  }, [regions, regionSearch]);

  return (
    <View style={styles.screen}>
      <View style={[styles.stickyHeader, { paddingTop: insets.top + 10 }]}>
        <View style={styles.headerContent}>
          <Pressable
            style={styles.backButton}
            onPress={() => {
              if (plan) {
                resetCustomerView();
                router.setParams({ id: "" });
              } else router.back();
            }}
            accessibilityRole="button"
          >
            <Text style={styles.link}>
              ‹ {plan ? "Rejalar" : "Bosh sahifa"}
            </Text>
          </Pressable>
          <Pressable
            style={styles.refreshButton}
            disabled={loading || refreshing || busy}
            onPress={() => void refresh()}
            accessibilityRole="button"
            accessibilityLabel="Rejalarni yangilash"
          >
            <SymbolView
              name={{
                ios: "arrow.clockwise",
                android: "refresh",
                web: "refresh",
              }}
              size={20}
              tintColor="#1677D2"
            />
          </Pressable>
        </View>
      </View>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[
          styles.content,
          employeeList && styles.compactContent,
          {
            paddingTop: employeeList ? 12 : 18,
            paddingBottom: insets.bottom + 40,
          },
        ]}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <PullRefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              void refresh();
            }}
          />
        }
      >
        <View style={styles.intro}>
          {!employeeList && !plan && (
            <Text style={styles.eyebrow}>ISH KUNI</Text>
          )}
          <Text style={[styles.title, employeeList && styles.compactTitle]}>
            {plan ? "Kunlik reja" : "Kunlik rejalar"}
          </Text>
          {!employeeList && (
            <Text style={styles.pageSummary}>
              {plan
                ? "Kunlik tushum va hududdagi mijozlar."
                : "Ish hududingizni belgilang va kunlik tushumlarni kuzating."}
            </Text>
          )}
        </View>
        <PullRefreshFeedback active={refreshing} />
        {loading && <Text style={styles.muted}>Yuklanmoqda...</Text>}
        {plan ? (
          <>
            <View style={styles.card}>
              <Text style={styles.heading}>{regionName(plan.regionId)}</Text>
              <View style={styles.planMetaRow}>
                <Text style={styles.muted}>{formatPlanDate(plan.date)}</Text>
                <Text
                  style={[
                    styles.planStatus,
                    plan.status === "open"
                      ? styles.planStatusOpen
                      : styles.planStatusClosed,
                  ]}
                >
                  {plan.status === "open" ? "Ochiq" : "Yopiq"}
                </Text>
              </View>
              <View style={styles.detailSummary}>
                <Text style={styles.detailSummaryLabel}>Jami tushum</Text>
                <Text style={styles.detailSummaryAmount}>
                  {formatMoney(plan.totalAmount)}
                </Text>
                <Text style={styles.detailSummaryCount}>
                  {plan.paymentCount} ta to'lov
                </Text>
              </View>
              <Pressable
                style={styles.historyLink}
                onPress={() =>
                  router.push({
                    pathname: "/daily-plans/payments",
                    params: { id: plan.id },
                  })
                }
                accessibilityRole="button"
              >
                <Text style={styles.historyLinkText}>To'lovlar tarixi</Text>
                <Text style={styles.historyLinkCount}>
                  {plan.payments.length} ta ›
                </Text>
              </Pressable>
              <Pressable
                style={styles.detailsToggle}
                onPress={() =>
                  setDetailsPlanId((current) =>
                    current === plan.id ? null : plan.id,
                  )
                }
                accessibilityRole="button"
                accessibilityState={{ expanded: detailsPlanId === plan.id }}
              >
                <Text style={styles.detailsToggleText}>
                  {detailsPlanId === plan.id ? "Batafsilni yopish" : "Batafsil"}
                </Text>
                <Text style={styles.detailsToggleText}>
                  {detailsPlanId === plan.id ? "⌃" : "⌄"}
                </Text>
              </Pressable>
              {detailsPlanId === plan.id && (
                <View style={styles.detailDates}>
                  <Text style={styles.customerDetail}>
                    Yaratilgan: {formatDate(plan.createdAt)}
                  </Text>
                  {!!plan.openedAt && (
                    <Text style={styles.customerDetail}>
                      Oxirgi ochilgan: {formatDate(plan.openedAt)}
                    </Text>
                  )}
                  {!!plan.closedAt && (
                    <Text style={styles.customerDetail}>
                      Yopilgan: {formatDate(plan.closedAt)}
                    </Text>
                  )}
                </View>
              )}
            </View>
            <Text style={styles.heading}>
              Hududdagi mijozlar ·{" "}
              {customersLoading || searchPending ? "..." : total}
            </Text>
            <View style={styles.customerSearchBox}>
              <TextInput
                style={styles.customerSearchInput}
                value={customerSearch}
                onChangeText={setCustomerSearch}
                placeholder="Ism, telefon yoki mijoz ID si"
                placeholderTextColor="#8996A6"
                autoCapitalize="none"
                autoCorrect={false}
                maxLength={100}
                returnKeyType="search"
                accessibilityLabel="Reja mijozlarini qidirish"
              />
              {!!customerSearch && (
                <Pressable
                  style={styles.customerSearchClear}
                  onPress={() => setCustomerSearch("")}
                  accessibilityRole="button"
                  accessibilityLabel="Qidiruvni tozalash"
                >
                  <Text style={styles.customerSearchClearText}>×</Text>
                </Pressable>
              )}
            </View>
            {(customersLoading || searchPending) && (
              <Text style={styles.muted}>Mijozlar qidirilmoqda...</Text>
            )}
            {!customersLoading &&
              !searchPending &&
              !error &&
              customers.length === 0 && (
                <Text style={styles.muted}>
                  {appliedCustomerSearch
                    ? "Qidiruv bo'yicha mijoz topilmadi."
                    : "Bu hududda mijoz yo'q."}
                </Text>
              )}
            {!customersLoading &&
              !searchPending &&
              customers.map((item) => (
                <Pressable
                  key={item.mijoz_id}
                  style={[styles.card, styles.customerCard]}
                  accessibilityRole="button"
                  onPress={() =>
                    router.push({
                      pathname: "/customers/payments",
                      params: {
                        mijoz_id: String(item.mijoz_id),
                        dailyPlanId: plan.id,
                      },
                    })
                  }
                >
                  <View style={styles.customerCardBody}>
                    <View style={styles.customerCardHeader}>
                      <Text style={styles.customerName}>{item.name}</Text>
                      <Text style={styles.customerIdBadge}>
                        #{item.mijoz_id}
                      </Text>
                    </View>
                    <Text style={styles.customerDetail}>
                      Telefon · {item.phoneNumber}
                    </Text>
                    {!!item.address && (
                      <Text style={styles.customerDetail} numberOfLines={2}>
                        Manzil · {item.address}
                      </Text>
                    )}
                    <View
                      style={[
                        styles.customerDebtPanel,
                        item.remainingBalance <= 0 &&
                          styles.customerDebtCleared,
                      ]}
                    >
                      <Text style={styles.customerDebtLabel}>Qolgan qarz</Text>
                      <Text
                        style={[
                          styles.customerDebtAmount,
                          item.remainingBalance <= 0 &&
                            styles.customerDebtAmountCleared,
                        ]}
                      >
                        {formatMoney(item.remainingBalance)}
                      </Text>
                    </View>
                  </View>
                  <View style={styles.customerCardFooter}>
                    <Text style={styles.customerAction}>
                      {canPay ? "To'lovga o'tish" : "To'lov tarixini ko'rish"}
                    </Text>
                    <Text style={styles.customerActionArrow}>›</Text>
                  </View>
                </Pressable>
              ))}
            {!customersLoading && !searchPending && total > pageSize && (
              <View style={styles.row}>
                <Pressable
                  disabled={page <= 1}
                  onPress={() => setPage(page - 1)}
                >
                  <Text style={styles.link}>‹ Oldingi</Text>
                </Pressable>
                <Text>
                  {page} / {Math.ceil(total / pageSize)}
                </Text>
                <Pressable
                  disabled={page >= Math.ceil(total / pageSize)}
                  onPress={() => setPage(page + 1)}
                >
                  <Text style={styles.link}>Keyingi ›</Text>
                </Pressable>
              </View>
            )}
            {!!canChange && (
              <View style={styles.management}>
                <Text style={styles.managementTitle}>Reja boshqaruvi</Text>
                <Text style={styles.managementHint}>
                  {plan.status === "open"
                    ? "Hududdagi ishni tugatganingizdan keyin rejani yoping."
                    : "Ishni davom ettirish uchun rejani qayta ochishingiz mumkin."}
                </Text>
                <Pressable
                  style={[
                    styles.manageButton,
                    plan.status === "open" && styles.closePlanButton,
                  ]}
                  disabled={busy}
                  accessibilityRole="button"
                  onPress={() => {
                    if (plan.status === "open") {
                      setError("");
                      setClosePlanId(plan.id);
                    } else void changeStatus("reopen");
                  }}
                >
                  <Text
                    style={
                      plan.status === "open"
                        ? styles.closePlanText
                        : styles.link
                    }
                  >
                    {busy
                      ? "Saqlanmoqda..."
                      : plan.status === "open"
                        ? "Rejani yopish"
                        : "Rejani qayta ochish"}
                  </Text>
                </Pressable>
              </View>
            )}
          </>
        ) : (
          <>
            {todayOpenPlan &&
              (employeeList ? (
                <Pressable
                  style={styles.compactTodayPlan}
                  onPress={() => {
                    resetCustomerView();
                    router.setParams({ id: todayOpenPlan.id });
                  }}
                  accessibilityRole="button"
                  accessibilityLabel="Bugungi ochiq rejangizga o'tish"
                >
                  <View style={styles.regionPickerCopy}>
                    <Text style={styles.todayPlanCaption}>
                      BUGUNGI OCHIQ REJA
                    </Text>
                    <Text style={styles.heading}>
                      {regionName(todayOpenPlan.regionId)}
                    </Text>
                    <Text style={styles.muted}>
                      {formatMoney(todayOpenPlan.totalAmount)} ·{" "}
                      {todayOpenPlan.paymentCount} ta to'lov
                    </Text>
                  </View>
                  <Text style={styles.link}>›</Text>
                </Pressable>
              ) : (
                <View style={styles.todayPlanCard}>
                  <View style={styles.planCardHeader}>
                    <Text style={[styles.heading, styles.planCardName]}>
                      Bugungi ochiq rejangiz
                    </Text>
                    <Text style={[styles.planStatus, styles.planStatusOpen]}>
                      Ochiq
                    </Text>
                  </View>
                  <Text style={styles.heading}>
                    {regionName(todayOpenPlan.regionId)}
                  </Text>
                  <Text style={styles.muted}>
                    {formatPlanDate(todayOpenPlan.date)} ·{" "}
                    {formatMoney(todayOpenPlan.totalAmount)}
                  </Text>
                  <Pressable
                    style={styles.button}
                    onPress={() => {
                      resetCustomerView();
                      router.setParams({ id: todayOpenPlan.id });
                    }}
                    accessibilityRole="button"
                  >
                    <Text style={styles.buttonText}>Rejani ochish</Text>
                  </Pressable>
                </View>
              ))}
            {!employeeList && (
              <Text style={styles.muted}>
                Bu yerda o'zingiz ochgan kunlik rejalar turadi. Boshliq
                biriktirgan ishlar “Boshliq rejalari” bo'limida.
              </Text>
            )}
            {user?.role === "yiguvchi" && (
              <View style={[styles.card, styles.compactCard]}>
                <View style={styles.compactCreateHeader}>
                  <View style={styles.compactCreateIcon}>
                    <SymbolView
                      name={{
                        ios: "calendar.badge.plus",
                        android: "event_available",
                        web: "event_available",
                      }}
                      size={20}
                      tintColor="#1677D2"
                    />
                  </View>
                  <Text style={styles.heading}>Yangi reja</Text>
                </View>
                <Text style={styles.fieldLabel}>Hudud</Text>
                <Pressable
                  style={[
                    styles.regionPicker,
                    styles.compactRegionPicker,
                    !!selectedRegion && styles.regionPickerSelected,
                  ]}
                  disabled={busy}
                  onPress={() => {
                    setRegionSearch("");
                    setRegionPickerOpen(true);
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={
                    selectedRegion
                      ? `Tanlangan hudud: ${selectedRegion.name}. O'zgartirish`
                      : "Hududni tanlash"
                  }
                >
                  <View style={styles.regionPickerCopy}>
                    <Text
                      style={[
                        styles.regionPickerName,
                        !selectedRegion && styles.regionPickerPlaceholder,
                      ]}
                      numberOfLines={1}
                    >
                      {selectedRegion?.name ?? "Hududni tanlang"}
                    </Text>
                  </View>
                  <Text style={styles.regionPickerChevron}>⌄</Text>
                </Pressable>
                <View style={styles.dateChoices}>
                  <Pressable
                    style={[
                      styles.dateChoice,
                      dateMode === "today" && styles.dateChoiceSelected,
                    ]}
                    disabled={busy}
                    onPress={() => {
                      setDateMode("today");
                      setError("");
                    }}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: dateMode === "today" }}
                    accessibilityLabel={`Bugun uchun reja: ${formatPlanDate(today)}`}
                  >
                    <Text
                      style={[
                        styles.dateChoiceText,
                        dateMode === "today" && styles.dateChoiceTextSelected,
                      ]}
                    >
                      Bugun uchun
                    </Text>
                    <Text style={styles.dateChoiceHint}>
                      {formatPlanDate(today)}
                    </Text>
                  </Pressable>
                  <Pressable
                    style={[
                      styles.dateChoice,
                      dateMode === "custom" && styles.dateChoiceSelected,
                    ]}
                    disabled={busy}
                    onPress={() => {
                      setDateMode("custom");
                      setError("");
                    }}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: dateMode === "custom" }}
                  >
                    <Text
                      style={[
                        styles.dateChoiceText,
                        dateMode === "custom" && styles.dateChoiceTextSelected,
                      ]}
                    >
                      Boshqa sana
                    </Text>
                    <Text style={styles.dateChoiceHint}>
                      Kalendardan tanlash
                    </Text>
                  </Pressable>
                </View>
                {dateMode === "custom" && (
                  <ContactDatePicker
                    label="Reja sanasi"
                    value={date}
                    onChange={(value) => {
                      setDate(value);
                      setError("");
                    }}
                    getToday={tashkentToday}
                  />
                )}
                <Pressable
                  style={[styles.button, busy && styles.disabled]}
                  disabled={busy}
                  onPress={() => void createPlan()}
                  accessibilityRole="button"
                >
                  <Text style={styles.buttonText}>
                    {busy
                      ? "Ochilmoqda..."
                      : dateMode === "today"
                        ? "Bugun uchun reja ochish"
                        : "Tanlangan sanaga reja ochish"}
                  </Text>
                </Pressable>
              </View>
            )}
            <View style={styles.filterCard}>
              <Pressable
                style={[
                  styles.filterTrigger,
                  employeeList && styles.compactFilterTrigger,
                ]}
                onPress={() => setFiltersOpen((v) => !v)}
                accessibilityRole="button"
                accessibilityState={{ expanded: filtersOpen }}
              >
                <View style={styles.filterIcon}>
                  <SymbolView
                    name={{
                      ios: "slider.horizontal.3",
                      android: "tune",
                      web: "tune",
                    }}
                    size={21}
                    tintColor="#60758D"
                  />
                </View>
                <View style={{ flex: 1, gap: 4 }}>
                  <Text style={styles.heading}>Rejalarni saralash</Text>
                  {(!employeeList || !!planQuery) && (
                    <Text style={styles.muted}>
                      {planQuery
                        ? "Tanlangan filtrlar faol"
                        : "Sana, hudud va xodim bo'yicha"}
                    </Text>
                  )}
                </View>
                <Text style={styles.filterArrow}>
                  {filtersOpen ? "⌃" : "⌄"}
                </Text>
              </Pressable>
              {filtersOpen && (
                <View style={styles.filterBody}>
                  <DateFilterField
                    label="Reja sanasi"
                    value={filterDate}
                    onChange={setFilterDate}
                    todayKey={tashkentToday()}
                    modal
                    allowFuture
                  />
                  <Text style={styles.fieldLabel}>Hudud</Text>
                  <RegionSearchPicker
                    regions={regions}
                    value={filterRegion}
                    onChange={setFilterRegion}
                  />
                  {user?.role !== "yiguvchi" && token && (
                    <StaffFilterPicker
                      token={token}
                      value={filterOwner}
                      onChange={setFilterOwner}
                      label="Reja egasi"
                      onSessionExpired={expire}
                    />
                  )}
                  <Pressable
                    style={styles.button}
                    accessibilityRole="button"
                    onPress={() => {
                      if (filterDate && !validPlanDate(filterDate)) {
                        setError("Sanani YYYY-MM-DD shaklida kiriting.");
                        return;
                      }
                      if (
                        (filterRegion && !isObjectId(filterRegion.trim())) ||
                        (filterOwner && !isObjectId(filterOwner.trim()))
                      ) {
                        setError("Hudud yoki xodim IDsi noto'g'ri.");
                        return;
                      }
                      const query = new URLSearchParams();
                      if (filterDate) query.set("date", filterDate);
                      if (filterRegion.trim())
                        query.set("regionId", filterRegion.trim());
                      if (user?.role !== "yiguvchi" && filterOwner.trim())
                        query.set("ownerId", filterOwner.trim());
                      setPlanQuery(query.size ? `?${query}` : "");
                      setFiltersOpen(false);
                    }}
                  >
                    <Text style={styles.buttonText}>
                      Natijalarni ko'rsatish
                    </Text>
                  </Pressable>
                  <Pressable
                    style={styles.resetFilters}
                    accessibilityRole="button"
                    onPress={() => {
                      setFilterDate("");
                      setFilterRegion("");
                      setFilterOwner("");
                      setPlanQuery("");
                      setFiltersOpen(false);
                    }}
                  >
                    <Text style={styles.buttonText}>Filtrlarni tozalash</Text>
                  </Pressable>
                </View>
              )}
            </View>
            <View style={styles.resultsHeader}>
              <Text style={styles.heading}>
                {user?.role === "yiguvchi" ? "Mening rejalarim" : "Rejalar"}
              </Text>
              <Text style={styles.resultCount}>{plans.length} ta</Text>
            </View>
            {sortedPlans.map((item) => (
              <Pressable
                key={item.id}
                style={[styles.card, employeeList && styles.compactCard]}
                onPress={() => {
                  resetCustomerView();
                  router.setParams({ id: item.id });
                }}
                accessibilityRole="button"
                accessibilityLabel={`${regionName(item.regionId)}, ${formatPlanDate(item.date)}. Reja tafsilotlari`}
              >
                <View style={styles.planCardHeader}>
                  <Text style={[styles.heading, styles.planCardName]}>
                    {regionName(item.regionId)}
                  </Text>
                  <Text
                    style={[
                      styles.planStatus,
                      item.status === "open"
                        ? styles.planStatusOpen
                        : styles.planStatusClosed,
                    ]}
                  >
                    {item.status === "open" ? "Ochiq" : "Yopiq"}
                  </Text>
                </View>
                <Text style={styles.muted}>
                  {item.date === today ? "Bugun · " : ""}
                  {formatPlanDate(item.date)}
                </Text>
                {user?.role !== "yiguvchi" && (
                  <Text style={styles.muted}>Reja egasi: {item.ownerId}</Text>
                )}
                <View
                  style={[
                    styles.planSummary,
                    employeeList && styles.compactPlanSummary,
                  ]}
                >
                  <View>
                    {!employeeList && (
                      <Text style={styles.smallLabel}>Jami tushum</Text>
                    )}
                    <Text style={styles.planAmount}>
                      {formatMoney(item.totalAmount)}
                    </Text>
                  </View>
                  <Text style={styles.muted}>
                    {item.paymentCount} ta to'lov{employeeList ? "  ›" : ""}
                  </Text>
                </View>
                {!employeeList && (
                  <View style={styles.planFooter}>
                    <Text style={styles.historyLinkText}>
                      Reja tafsilotlari
                    </Text>
                    <Text style={styles.link}>›</Text>
                  </View>
                )}
              </Pressable>
            ))}
            {!loading && plans.length === 0 && (
              <View style={styles.emptyState}>
                <View style={styles.emptyIcon}>
                  <SymbolView
                    name={{
                      ios: "calendar",
                      android: "event_note",
                      web: "event_note",
                    }}
                    size={30}
                    tintColor="#8C9DB1"
                  />
                </View>
                <Text style={styles.heading}>
                  {planQuery ? "Mos reja topilmadi" : "Hozircha reja yo'q"}
                </Text>
                <Text style={styles.emptyHint}>
                  {planQuery
                    ? "Boshqa sana yoki hududni tanlab ko'ring."
                    : user?.role === "yiguvchi"
                      ? "Ishni boshlash uchun hudud tanlab, yangi reja oching."
                      : "Xodimlar ochgan kunlik rejalar shu yerda ko'rinadi."}
                </Text>
              </View>
            )}
          </>
        )}
        <Modal
          visible={regionPickerOpen}
          transparent
          animationType="slide"
          onShow={() => regionSearchRef.current?.focus()}
          onRequestClose={() => setRegionPickerOpen(false)}
        >
          <KeyboardAvoidingView
            style={styles.modalOverlay}
            behavior={Platform.OS === "ios" ? "padding" : undefined}
          >
            <Pressable
              style={styles.modalBackdrop}
              onPress={() => setRegionPickerOpen(false)}
              accessibilityLabel="Hududlar ro'yxatini yopish"
            />
            <View
              style={[
                styles.modalSheet,
                { paddingBottom: Math.max(insets.bottom, 16) + 12 },
              ]}
            >
              <View style={styles.modalHandle} />
              <View style={styles.modalHeader}>
                <View>
                  <Text style={styles.modalTitle}>Hududni tanlang</Text>
                  <Text style={styles.muted}>
                    {regions.length} ta hudud mavjud
                  </Text>
                </View>
                <Pressable
                  style={styles.modalClose}
                  onPress={() => setRegionPickerOpen(false)}
                  accessibilityRole="button"
                  accessibilityLabel="Yopish"
                >
                  <Text style={styles.modalCloseText}>×</Text>
                </Pressable>
              </View>
              <TextInput
                ref={regionSearchRef}
                style={styles.regionSearch}
                value={regionSearch}
                onChangeText={setRegionSearch}
                placeholder="Hudud nomini qidiring"
                placeholderTextColor="#8996A6"
                autoCapitalize="none"
                autoCorrect={false}
                accessibilityLabel="Hudud qidirish"
              />
              <FlatList
                data={visibleRegions}
                keyExtractor={(item) => item.id}
                extraData={regionId}
                keyboardShouldPersistTaps="handled"
                contentContainerStyle={styles.regionList}
                ListEmptyComponent={
                  <Text style={styles.emptyRegions}>
                    Hudud topilmadi. Boshqa nom bilan qidiring.
                  </Text>
                }
                renderItem={({ item }) => {
                  const selected = item.id === regionId;
                  return (
                    <Pressable
                      style={[
                        styles.regionRow,
                        selected && styles.regionRowSelected,
                      ]}
                      onPress={() => {
                        setRegionId(item.id);
                        setRegionPickerOpen(false);
                        setRegionSearch("");
                        setError("");
                      }}
                      accessibilityRole="radio"
                      accessibilityState={{ selected }}
                    >
                      <Text
                        style={[
                          styles.regionRowName,
                          selected && styles.regionRowNameSelected,
                        ]}
                      >
                        {item.name}
                      </Text>
                      <View
                        style={[
                          styles.radioOuter,
                          selected && styles.radioOuterSelected,
                        ]}
                      >
                        {selected && <View style={styles.radioInner} />}
                      </View>
                    </Pressable>
                  );
                }}
              />
            </View>
          </KeyboardAvoidingView>
        </Modal>
      </ScrollView>
      <Modal
        visible={!!closePlanId && closePlanId === plan?.id}
        transparent
        animationType="fade"
        onRequestClose={() => {
          if (!busy) setClosePlanId(null);
        }}
      >
        <View style={styles.confirmOverlay}>
          <Pressable
            style={styles.confirmBackdrop}
            onPress={() => {
              if (!busy) setClosePlanId(null);
            }}
            accessibilityRole="button"
            accessibilityLabel="Tasdiqlash oynasini yopish"
          />
          <View style={styles.confirmCard}>
            <View style={styles.confirmIcon}>
              <SymbolView
                name={{
                  ios: "calendar.badge.checkmark",
                  android: "event_available",
                  web: "event_available",
                }}
                size={27}
                tintColor="#BA6438"
              />
            </View>
            <Text style={styles.confirmTitle}>
              Rostdan ham rejani yopmoqchimisiz?
            </Text>
            {!!plan && (
              <Text style={styles.confirmSubject}>
                {regionName(plan.regionId)} · {formatPlanDate(plan.date)}
              </Text>
            )}
            <Text style={styles.confirmHint}>
              Oldingi to'lovlar saqlanadi. Reja yopiq paytda olingan yangi
              pullar bu reja hisobiga kirmaydi.
            </Text>
            {!!error && (
              <Text style={styles.errorToastText} accessibilityRole="alert">
                {error}
              </Text>
            )}
            <View style={styles.confirmActions}>
              <Pressable
                style={styles.cancelClose}
                disabled={busy}
                onPress={() => setClosePlanId(null)}
                accessibilityRole="button"
              >
                <Text style={styles.cancelCloseText}>Bekor qilish</Text>
              </Pressable>
              <Pressable
                style={styles.confirmClose}
                disabled={busy}
                onPress={() => void changeStatus("close")}
                accessibilityRole="button"
              >
                <Text style={styles.buttonText}>
                  {busy ? "Yopilmoqda..." : "Ha, yopish"}
                </Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
      {!!error ? (
        <StatusToast
          message={error}
          kind="error"
          top={insets.top + 8}
          onDismiss={dismissError}
        />
      ) : (
        !!notice && (
          <StatusToast
            message={notice}
            kind="success"
            top={insets.top + 8}
            onDismiss={dismissNotice}
          />
        )
      )}
    </View>
  );
}

function StatusToast({
  message,
  kind,
  top,
  onDismiss,
}: {
  message: string;
  kind: "error" | "success";
  top: number;
  onDismiss: () => void;
}) {
  const [progress] = useState(() => new Animated.Value(0));

  useEffect(() => {
    progress.setValue(0);
    Animated.timing(progress, {
      toValue: 1,
      duration: 240,
      useNativeDriver: true,
    }).start();
    const timer = setTimeout(() => {
      Animated.timing(progress, {
        toValue: 0,
        duration: 200,
        useNativeDriver: true,
      }).start(({ finished }) => {
        if (finished) onDismiss();
      });
    }, 2800);
    return () => {
      clearTimeout(timer);
      progress.stopAnimation();
    };
  }, [message, kind, onDismiss, progress]);

  function dismiss() {
    Animated.timing(progress, {
      toValue: 0,
      duration: 180,
      useNativeDriver: true,
    }).start(({ finished }) => {
      if (finished) onDismiss();
    });
  }

  return (
    <Animated.View
      style={[
        styles.toast,
        kind === "success" ? styles.successToast : styles.errorToast,
        {
          top,
          opacity: progress,
          transform: [
            {
              translateY: progress.interpolate({
                inputRange: [0, 1],
                outputRange: [-80, 0],
              }),
            },
          ],
        },
      ]}
    >
      <Text
        style={[
          styles.toastText,
          kind === "success" ? styles.successToastText : styles.errorToastText,
        ]}
        accessibilityRole="alert"
      >
        {message}
      </Text>
      <Pressable
        style={styles.toastAction}
        onPress={dismiss}
        accessibilityRole="button"
        accessibilityLabel="Xabarni yopish"
      >
        <Text
          style={[
            styles.toastIcon,
            kind === "success"
              ? styles.successToastIcon
              : styles.errorToastIcon,
          ]}
        >
          {kind === "success" ? "✓" : "×"}
        </Text>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  pageSummary: { color: "#627184", fontSize: 14, lineHeight: 20 },
  detailSummary: {
    backgroundColor: "#F0F7FF",
    borderRadius: 12,
    padding: 14,
    gap: 5,
    marginVertical: 3,
  },
  detailSummaryLabel: { color: "#52677E", fontSize: 14, fontWeight: "600" },
  detailSummaryAmount: { color: "#1269BC", fontSize: 24, fontWeight: "800" },
  detailSummaryCount: { color: "#627184", fontSize: 14 },
  detailsToggle: {
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 2,
  },
  detailsToggleText: { color: "#627184", fontSize: 14, fontWeight: "600" },
  detailDates: {
    gap: 8,
    paddingTop: 9,
    borderTopWidth: 1,
    borderTopColor: "#EEF2F7",
  },
  compactContent: { gap: 10 },
  compactTitle: { fontSize: 23 },
  compactCard: { padding: 14, gap: 8 },
  compactCreateHeader: { flexDirection: "row", alignItems: "center", gap: 9 },
  compactCreateIcon: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: "#EAF4FF",
    alignItems: "center",
    justifyContent: "center",
  },
  compactRegionPicker: {
    minHeight: 48,
    borderRadius: 10,
    paddingHorizontal: 12,
  },
  dateChoices: { flexDirection: "row", gap: 8, marginVertical: 2 },
  dateChoice: {
    flex: 1,
    minHeight: 54,
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "#E2E8F0",
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 9,
    gap: 4,
  },
  dateChoiceSelected: { backgroundColor: "#EDF6FF", borderColor: "#81B9EE" },
  dateChoiceText: { color: "#627184", fontSize: 13, fontWeight: "700" },
  dateChoiceTextSelected: { color: "#1269BC" },
  dateChoiceHint: { color: "#708197", fontSize: 11 },
  compactFilterTrigger: { minHeight: 56, paddingVertical: 9 },
  compactPlanSummary: {
    backgroundColor: "transparent",
    padding: 0,
    paddingTop: 7,
    marginTop: 0,
    borderTopWidth: 1,
    borderTopColor: "#EEF2F7",
    flexWrap: "wrap",
  },
  compactTodayPlan: {
    flexDirection: "row",
    alignItems: "center",
    padding: 13,
    gap: 12,
    borderRadius: 13,
    borderWidth: 1,
    borderColor: "#BDDFCD",
    backgroundColor: "#EDF8F2",
  },
  todayPlanCaption: {
    color: "#167A4A",
    fontSize: 10,
    fontWeight: "800",
    marginBottom: 3,
  },
  disabled: { opacity: 0.5 },
  management: {
    marginTop: 22,
    paddingTop: 18,
    borderTopWidth: 1,
    borderTopColor: "#E0E7F0",
    gap: 10,
  },
  managementTitle: { color: "#718198", fontSize: 13, fontWeight: "700" },
  managementHint: { color: "#98A5B6", fontSize: 12, lineHeight: 19 },
  manageButton: {
    alignSelf: "flex-start",
    minHeight: 44,
    paddingHorizontal: 16,
    borderRadius: 11,
    justifyContent: "center",
    backgroundColor: "#EAF4FF",
  },
  closePlanButton: {
    backgroundColor: "#FFF0ED",
    borderWidth: 1,
    borderColor: "#F4D6CE",
  },
  closePlanText: { color: "#C05C48", fontSize: 13, fontWeight: "700" },
  confirmOverlay: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
  },
  confirmBackdrop: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: "rgba(23,37,54,0.45)",
  },
  confirmCard: {
    width: "100%",
    maxWidth: 380,
    padding: 22,
    borderRadius: 22,
    backgroundColor: "white",
    gap: 15,
  },
  confirmIcon: {
    width: 54,
    height: 54,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#FFF0E6",
  },
  confirmTitle: {
    color: "#26394E",
    fontSize: 20,
    lineHeight: 27,
    fontWeight: "800",
  },
  confirmSubject: { color: "#617289", fontSize: 13, fontWeight: "600" },
  confirmHint: { color: "#8492A5", fontSize: 13, lineHeight: 21 },
  confirmActions: { flexDirection: "row", gap: 10, marginTop: 4 },
  cancelClose: {
    flex: 1,
    minHeight: 46,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 12,
    backgroundColor: "#F0F4F8",
  },
  cancelCloseText: { color: "#718198", fontSize: 13, fontWeight: "700" },
  confirmClose: {
    flex: 1,
    minHeight: 46,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 12,
    backgroundColor: "#D33B45",
  },
  todayPlanCard: {
    padding: 16,
    gap: 12,
    backgroundColor: "#EDF8F2",
    borderColor: "#BDDFCD",
    borderWidth: 1,
    borderRadius: 16,
  },
  intro: { gap: 7, marginBottom: 4 },
  eyebrow: {
    color: "#1677D2",
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 1.6,
  },
  createHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginBottom: 8,
  },
  createIcon: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: "#EAF4FF",
    alignItems: "center",
    justifyContent: "center",
  },
  refreshButton: {
    width: 40,
    height: 40,
    borderRadius: 13,
    backgroundColor: "#EAF4FF",
    alignItems: "center",
    justifyContent: "center",
  },
  filterCard: {
    borderWidth: 1,
    borderColor: "#E2E8F0",
    borderRadius: 15,
    backgroundColor: "white",
    overflow: "hidden",
  },
  filterTrigger: {
    minHeight: 76,
    padding: 14,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  filterIcon: {
    width: 38,
    height: 38,
    borderRadius: 11,
    backgroundColor: "#F1F5F9",
    alignItems: "center",
    justifyContent: "center",
  },
  filterArrow: { color: "#8492A5", fontSize: 22 },
  filterBody: {
    borderTopWidth: 1,
    borderTopColor: "#EEF2F7",
    padding: 14,
    gap: 13,
  },
  resetFilters: {
    minHeight: 46,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: "#D33B45",
  },
  resultsHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 8,
  },
  resultCount: {
    overflow: "hidden",
    paddingVertical: 4,
    paddingHorizontal: 9,
    borderRadius: 8,
    backgroundColor: "#EAF0F7",
    color: "#75869B",
    fontSize: 12,
    fontWeight: "700",
  },
  planSummary: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "#F2F7FD",
    borderRadius: 12,
    padding: 13,
    gap: 10,
    marginTop: 4,
  },
  smallLabel: { color: "#8492A5", fontSize: 11, marginBottom: 5 },
  planAmount: { color: "#344D6A", fontSize: 18, fontWeight: "800" },
  planFooter: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderTopWidth: 1,
    borderTopColor: "#EEF2F7",
    paddingTop: 10,
    marginTop: 4,
  },
  emptyState: {
    borderWidth: 1,
    borderColor: "#E8EDF4",
    borderRadius: 16,
    padding: 28,
    backgroundColor: "white",
    alignItems: "center",
    gap: 12,
  },
  emptyIcon: {
    width: 62,
    height: 62,
    borderRadius: 20,
    backgroundColor: "#F1F5F9",
    alignItems: "center",
    justifyContent: "center",
  },
  emptyHint: {
    color: "#8492A5",
    fontSize: 13,
    lineHeight: 21,
    textAlign: "center",
  },
  screen: { flex: 1, backgroundColor: "#F6F8FB" },
  scroll: { flex: 1 },
  stickyHeader: {
    backgroundColor: "#F6F8FB",
    borderBottomWidth: 1,
    borderBottomColor: "#E5EBF2",
    paddingBottom: 12,
    paddingHorizontal: 20,
  },
  headerContent: {
    maxWidth: 620,
    width: "100%",
    alignSelf: "center",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  backButton: {
    minHeight: 32,
    alignSelf: "flex-start",
    justifyContent: "center",
  },
  content: {
    paddingHorizontal: 20,
    gap: 14,
    maxWidth: 620,
    width: "100%",
    alignSelf: "center",
  },
  title: { color: "#172536", fontSize: 26, fontWeight: "800" },
  heading: { color: "#172536", fontSize: 16, fontWeight: "700" },
  muted: { color: "#627184", fontSize: 13 },
  amount: { color: "#1677D2", fontSize: 15, fontWeight: "700" },
  link: { color: "#1677D2", fontSize: 14, fontWeight: "700" },
  toast: {
    position: "absolute",
    alignSelf: "center",
    width: "92%",
    maxWidth: 600,
    minHeight: 52,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingLeft: 16,
    paddingRight: 8,
    paddingVertical: 8,
    borderWidth: 1,
    borderRadius: 14,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.16,
    shadowRadius: 12,
    elevation: 18,
    zIndex: 30,
  },
  errorToast: {
    borderColor: "#F1B9BD",
    backgroundColor: "#FFF4F4",
    shadowColor: "#6D1F25",
  },
  successToast: {
    borderColor: "#A9DFC4",
    backgroundColor: "#F0FCF5",
    shadowColor: "#206345",
  },
  toastText: { flex: 1, fontSize: 13, fontWeight: "600", lineHeight: 19 },
  errorToastText: { color: "#B32D37" },
  successToastText: { color: "#167A4A" },
  toastAction: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  toastIcon: { fontSize: 26, fontWeight: "700", lineHeight: 30 },
  errorToastIcon: { color: "#C3333D" },
  successToastIcon: { color: "#16834E" },
  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: 14,
    padding: 16,
    gap: 9,
    borderWidth: 1,
    borderColor: "#E2E8F0",
  },
  historyLink: {
    minHeight: 46,
    borderRadius: 10,
    paddingHorizontal: 12,
    backgroundColor: "#EAF4FF",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  historyLinkText: {
    flex: 1,
    color: "#1269BC",
    fontSize: 14,
    fontWeight: "700",
  },
  historyLinkCount: { color: "#1269BC", fontSize: 13, fontWeight: "700" },
  planCardHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  planMetaRow: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 8,
  },
  planCardName: { flex: 1 },
  planStatus: {
    overflow: "hidden",
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 5,
    fontSize: 12,
    fontWeight: "700",
  },
  planStatusOpen: { color: "#167A4A", backgroundColor: "#E8F7EE" },
  planStatusClosed: { color: "#C3333D", backgroundColor: "#FDECEE" },
  customerSearchBox: {
    minHeight: 48,
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#D7E1EC",
    borderRadius: 12,
    backgroundColor: "#FFFFFF",
    paddingLeft: 14,
    paddingRight: 5,
  },
  customerSearchInput: {
    flex: 1,
    minHeight: 46,
    color: "#172536",
    fontSize: 14,
  },
  customerSearchClear: {
    width: 36,
    height: 36,
    alignItems: "center",
    justifyContent: "center",
  },
  customerSearchClearText: { color: "#627184", fontSize: 24, lineHeight: 28 },
  customerCard: { padding: 0, gap: 0, overflow: "hidden" },
  customerCardBody: { padding: 16, gap: 8 },
  customerCardHeader: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 10,
  },
  customerName: { flex: 1, color: "#172536", fontSize: 17, fontWeight: "800" },
  customerIdBadge: {
    overflow: "hidden",
    borderRadius: 8,
    paddingHorizontal: 9,
    paddingVertical: 4,
    backgroundColor: "#F0F3F7",
    color: "#53677D",
    fontSize: 12,
    fontWeight: "700",
  },
  customerDetail: { color: "#627184", fontSize: 14, lineHeight: 20 },
  customerDebtPanel: {
    backgroundColor: "#F0F7FF",
    borderRadius: 11,
    paddingHorizontal: 13,
    paddingVertical: 11,
    gap: 3,
    marginTop: 3,
  },
  customerDebtCleared: { backgroundColor: "#EAF8F0" },
  customerDebtLabel: { color: "#52677E", fontSize: 14, fontWeight: "600" },
  customerDebtAmount: { color: "#1269BC", fontSize: 18, fontWeight: "800" },
  customerDebtAmountCleared: { color: "#167A4A" },
  customerDebtWords: {
    color: "#16865A",
    fontSize: 12,
    fontWeight: "600",
    lineHeight: 17,
  },
  customerCardFooter: {
    minHeight: 47,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    borderTopWidth: 1,
    borderTopColor: "#E8EDF3",
  },
  customerAction: { color: "#1677D2", fontSize: 14, fontWeight: "700" },
  customerActionArrow: { color: "#1677D2", fontSize: 24, lineHeight: 27 },
  fieldLabel: {
    color: "#34465A",
    fontSize: 13,
    fontWeight: "700",
    marginTop: 5,
  },
  regionPicker: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 68,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: "#D7E1EC",
    borderRadius: 14,
    backgroundColor: "#F8FAFD",
  },
  regionPickerSelected: { backgroundColor: "#F0F7FF", borderColor: "#8CC3F2" },
  regionPickerIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: "#E5F2FF",
    alignItems: "center",
    justifyContent: "center",
  },
  regionPickerIconText: {
    color: "#1677D2",
    fontSize: 25,
    fontWeight: "600",
    marginTop: -3,
  },
  regionPickerCopy: { flex: 1, gap: 2 },
  regionPickerHint: { color: "#708197", fontSize: 11, fontWeight: "600" },
  regionPickerName: { color: "#172536", fontSize: 15, fontWeight: "700" },
  regionPickerPlaceholder: { color: "#627184", fontWeight: "500" },
  regionPickerChevron: { color: "#61758B", fontSize: 24, marginTop: -6 },
  modalOverlay: { flex: 1, justifyContent: "flex-end" },
  modalBackdrop: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: "rgba(15, 28, 44, 0.42)",
  },
  modalSheet: {
    backgroundColor: "#FFFFFF",
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 20,
    paddingTop: 10,
    maxHeight: "78%",
    minHeight: 340,
  },
  modalHandle: {
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: "#CFD8E3",
    alignSelf: "center",
    marginBottom: 20,
  },
  modalHeader: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    marginBottom: 16,
  },
  modalTitle: {
    color: "#172536",
    fontSize: 20,
    fontWeight: "800",
    marginBottom: 4,
  },
  modalClose: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: "#F0F3F7",
    alignItems: "center",
    justifyContent: "center",
  },
  modalCloseText: { color: "#53677D", fontSize: 23, lineHeight: 26 },
  regionSearch: {
    minHeight: 48,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#D7E1EC",
    backgroundColor: "#F8FAFD",
    paddingHorizontal: 14,
    color: "#172536",
    fontSize: 15,
    marginBottom: 10,
  },
  regionList: { paddingBottom: 12 },
  regionRow: {
    minHeight: 54,
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginBottom: 6,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#E5EBF2",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  regionRowSelected: { backgroundColor: "#EFF7FF", borderColor: "#8CC3F2" },
  regionRowName: { flex: 1, color: "#26384B", fontSize: 14, fontWeight: "500" },
  regionRowNameSelected: { color: "#1269BC", fontWeight: "700" },
  radioOuter: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: "#A7B6C6",
    alignItems: "center",
    justifyContent: "center",
  },
  radioOuterSelected: { borderColor: "#1677D2" },
  radioInner: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: "#1677D2",
  },
  emptyRegions: { color: "#627184", textAlign: "center", paddingVertical: 28 },
  button: {
    backgroundColor: "#1677D2",
    borderRadius: 10,
    minHeight: 46,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 12,
  },
  buttonText: { color: "#FFFFFF", fontWeight: "700" },
  row: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
});
