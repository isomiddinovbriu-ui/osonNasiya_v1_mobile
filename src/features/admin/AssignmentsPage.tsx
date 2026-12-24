import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { SymbolView } from "expo-symbols";
import { useCallback, useState } from "react";
import {
    Keyboard,
    Pressable,
    ScrollView,
    StyleSheet,
    Text,
    TextInput,
    View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { apiRequest, getAuthSession, type User } from "./api";
import { type Assignment, assignmentLabels } from "./assignments";
import ContactDatePicker from "./ContactDatePicker";
import { formatDate, formatMoney } from "./customers";
import { tashkentToday, validPlanDate } from "./dailyPlans";
import DateFilterField, { formatUzDate } from "./DateFilterField";
import FullScreenLoading from "./FullScreenLoading";
import { getStoredToken } from "./session";

type Event = {
  id: string;
  type: string;
  actorName: string | null;
  actorRole: string;
  createdAt: string;
  data: Record<string, unknown>;
};
export default function AssignmentsPage() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const insets = useSafeAreaInsets();
  const [token, setToken] = useState("");
  const [user, setUser] = useState<User | null>(null);
  const [items, setItems] = useState<Assignment[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [detail, setDetail] = useState<Assignment | null>(null);
  const [events, setEvents] = useState<Event[]>([]);
  const [eventPage, setEventPage] = useState(1);
  const [eventTotal, setEventTotal] = useState(0);
  const [regions, setRegions] = useState<{ id: string; name: string }[]>([]);
  const [staff, setStaff] = useState<User[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [form, setForm] = useState(false);
  const [editing, setEditing] = useState(false);
  const [customerNumber, setCustomerNumber] = useState("");
  const [confirmClose, setConfirmClose] = useState(false);
  const [region, setRegion] = useState("");
  const [employees, setEmployees] = useState<string[]>([]);
  const [title, setTitle] = useState("");
  const [note, setNote] = useState("");
  const [date, setDate] = useState(tashkentToday);
  const [dates, setDates] = useState<string[]>([]);
  const [range, setRange] = useState(false);
  const [end, setEnd] = useState(tashkentToday);
  const [weekdays, setWeekdays] = useState<number[]>([]);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [filterEmployee, setFilterEmployee] = useState("");
  const [filterRegion, setFilterRegion] = useState("");
  const [appliedDates, setAppliedDates] = useState({ from: "", to: "" });
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [draftRegion, setDraftRegion] = useState("");
  const [draftEmployee, setDraftEmployee] = useState("");
  const admin = user?.role === "org_admin";
  const load = useCallback(async () => {
    setError("");
    setBusy(true);
    try {
      const access = await getStoredToken();
      if (!access) {
        router.replace("/");
        return;
      }
      setToken(access);
      const headers = { Authorization: `Bearer ${access}` };
      const session = await getAuthSession({ headers });
      setUser(session.user);
      const regionResult = await apiRequest<{
        regions: { id: string; name: string }[];
      }>("/regions", { headers });
      setRegions(regionResult.regions);
      if (["org_admin", "super_admin"].includes(session.user.role)) {
        const people = await apiRequest<{ users: User[] }>("/users", {
          headers,
        });
        setStaff(
          people.users.filter(
            (p) => !["org_admin", "super_admin"].includes(p.role),
          ),
        );
      }
      if (id) {
        const result = await apiRequest<{ assignment: Assignment }>(
          `/assignments/${encodeURIComponent(id)}`,
          { headers },
        );
        setDetail(result.assignment);
        const history = await apiRequest<{ events: Event[]; total: number }>(
          `/assignments/${encodeURIComponent(id)}/events?page=${eventPage}&limit=20`,
          { headers },
        );
        setEvents(history.events);
        setEventTotal(history.total);
      } else {
        setDetail(null);
        const q = new URLSearchParams({ page: String(page), limit: "20" });
        if (
          (appliedDates.from && !validPlanDate(appliedDates.from)) ||
          (appliedDates.to && !validPlanDate(appliedDates.to))
        )
          throw new Error("Sanani YYYY-MM-DD shaklida kiriting.");
        if (appliedDates.from) q.set("from", appliedDates.from);
        if (appliedDates.to) q.set("to", appliedDates.to);
        if (filterRegion) q.set("regionId", filterRegion);
        if (
          filterEmployee &&
          ["org_admin", "super_admin"].includes(session.user.role)
        )
          q.set("employeeId", filterEmployee);
        const result = await apiRequest<{
          assignments: Assignment[];
          total: number;
        }>(`/assignments?${q}`, { headers });
        setItems(result.assignments);
        setTotal(result.total);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Rejalar yuklanmadi.");
    } finally {
      setBusy(false);
    }
  }, [id, page, eventPage, appliedDates, filterRegion, filterEmployee]);
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );
  async function mutate(path: string, method: string, body: unknown) {
    if (busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await apiRequest(path, {
        method,
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify(body),
      });
      setForm(false);
      setConfirmClose(false);
      setNotice("Saqlandi.");
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Amal bajarilmadi.");
    } finally {
      setBusy(false);
    }
  }
  function openForm(edit: boolean) {
    setEditing(edit);
    setRegion(edit ? detail!.regionId : "");
    setEmployees([]);
    setTitle(edit ? detail!.title : "");
    setNote(edit ? detail!.note : "");
    setDate(edit ? detail!.date : tashkentToday());
    setDates([]);
    setRange(false);
    setWeekdays([]);
    setForm(true);
  }
  function save() {
    const chosen = dates.length ? dates : [date];
    if (!region || (!editing && !employees.length)) {
      setError("Hudud va xodimlarni tanlang.");
      return;
    }
    if (
      !editing &&
      (range
        ? !validPlanDate(date) ||
          !validPlanDate(end) ||
          date < tashkentToday() ||
          end < date ||
          (Date.parse(end) - Date.parse(date)) / 86400000 >= 366
        : chosen.some((d) => !validPlanDate(d) || d < tashkentToday()) ||
          chosen.length > 366)
    ) {
      setError("Bugun yoki kelajakdagi 366 kungacha sanalarni tanlang.");
      return;
    }
    if (employees.length > 100) {
      setError("100 tagacha xodim tanlang.");
      return;
    }
    if (editing) {
      const body: Record<string, unknown> = { title, note };
      if (!detail!.participants.some((p) => p.startedAt)) {
        if (date !== detail!.date) body.date = date;
        if (region !== detail!.regionId) body.regionId = region;
      }
      if (employees.length) body.addEmployeeIds = employees;
      void mutate(`/assignments/${id}`, "PATCH", body);
    } else
      void mutate("/assignments", "POST", {
        regionId: region,
        employeeIds: employees,
        ...(range
          ? {
              startDate: date,
              endDate: end,
              ...(weekdays.length ? { weekdays } : {}),
            }
          : { dates: chosen }),
        ...(title.trim() ? { title: title.trim() } : {}),
        note,
      });
  }
  const name = (value: string) =>
    staff.find((p) => p.id === value)?.name ||
    (value === user?.id ? user.name : value);
  const regionName = (value: string) =>
    regions.find((p) => p.id === value)?.name || value;
  const me = detail?.participants.find((p) => p.employeeId === user?.id);
  const filterCount =
    Number(!!appliedDates.from || !!appliedDates.to) +
    Number(!!filterRegion) +
    Number(!!filterEmployee);
  function clearFilters() {
    setPage(1);
    setFrom("");
    setTo("");
    setAppliedDates({ from: "", to: "" });
    setFilterRegion("");
    setFilterEmployee("");
    setDraftRegion("");
    setDraftEmployee("");
  }
  const button = (label: string, action: () => void) => (
    <Pressable
      accessibilityRole="button"
      disabled={busy}
      style={styles.button}
      onPress={action}
    >
      <Text style={styles.buttonText}>{label}</Text>
    </Pressable>
  );
  const chips = (
    values: { id: string; name: string }[],
    selected: string[],
    pick: (id: string) => void,
  ) => (
    <View style={styles.chips}>
      {values.map((v) => (
        <Pressable
          accessibilityRole="checkbox"
          accessibilityState={{ checked: selected.includes(v.id) }}
          key={v.id}
          onPress={() => pick(v.id)}
          style={[styles.chip, selected.includes(v.id) && styles.selected]}
        >
          <Text>{v.name}</Text>
        </Pressable>
      ))}
    </View>
  );
  return (
    <FullScreenLoading active={busy} message="Yuklanmoqda...">
      <ScrollView
        style={styles.screen}
        contentContainerStyle={{
          padding: 20,
          paddingTop: insets.top + 16,
          paddingBottom: insets.bottom + 30,
          gap: 14,
        }}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.topRow}>
          <Pressable
            accessibilityRole="button"
            style={styles.backButton}
            onPress={() => {
              Keyboard.dismiss();
              setForm(false);
              if (id) router.setParams({ id: "" });
              else router.back();
            }}
          >
            <Text style={styles.link}>‹ Orqaga</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Rejalarni yangilash"
            style={styles.refreshButton}
            onPress={() => {
              Keyboard.dismiss();
              void load();
            }}
            disabled={busy}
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
        <View style={styles.pageIntro}>
          <Text style={styles.eyebrow}>ISH JADVALI</Text>
          <Text style={styles.pageTitle}>Boshliq belgilagan rejalar</Text>
          <Text style={styles.subtitle}>
            Hududlar, xodimlar va bajariladigan ishlar bir joyda.
          </Text>
        </View>
        {!!error && (
          <Text style={styles.error} accessibilityRole="alert">
            {error}
          </Text>
        )}
        {!!notice && <Text>{notice}</Text>}
        {form ? (
          <View style={styles.card}>
            <Text style={styles.title}>
              {editing ? "Rejani tahrirlash" : "Reja belgilash"}
            </Text>
            <Text>Reja nomi</Text>
            <TextInput
              style={styles.input}
              value={title}
              onChangeText={setTitle}
              maxLength={150}
              placeholder="Hudud nomi ishlatiladi"
            />
            <Text>Izoh</Text>
            <TextInput
              style={styles.input}
              value={note}
              onChangeText={setNote}
              maxLength={1000}
              multiline
            />
            {(!editing || !detail?.participants.some((p) => p.startedAt)) && (
              <>
                <Text>Hudud</Text>
                {chips(regions, [region], setRegion)}
                {!editing &&
                  button(
                    range
                      ? "Alohida sanalar tanlash"
                      : "Sana oralig'ini tanlash",
                    () => setRange(!range),
                  )}
                <ContactDatePicker
                  label="Reja sanasi"
                  value={date}
                  onChange={setDate}
                  getToday={tashkentToday}
                />
                {!editing &&
                  (range ? (
                    <>
                      <ContactDatePicker
                        label="Oxirgi sana"
                        value={end}
                        onChange={setEnd}
                        getToday={tashkentToday}
                      />
                      {chips(
                        ["Du", "Se", "Ch", "Pa", "Ju", "Sh", "Ya"].map(
                          (n, i) => ({ id: String(i + 1), name: n }),
                        ),
                        weekdays.map(String),
                        (v) =>
                          setWeekdays((a) =>
                            a.includes(Number(v))
                              ? a.filter((x) => x !== Number(v))
                              : [...a, Number(v)],
                          ),
                      )}
                      <Text>Hafta kuni tanlanmasa, barcha kunlar olinadi.</Text>
                    </>
                  ) : (
                    <>
                      {button("Sanani qo'shish", () =>
                        setDates((a) => [...new Set([...a, date])]),
                      )}
                      {chips(
                        dates.map((d) => ({ id: d, name: d })),
                        dates,
                        (v) => setDates((a) => a.filter((d) => d !== v)),
                      )}
                    </>
                  ))}
              </>
            )}
            <Text>{editing ? "Yordamchi xodimlar qo'shish" : "Xodimlar"}</Text>
            {chips(
              staff.filter(
                (p) =>
                  !editing ||
                  !detail?.participants.some((x) => x.employeeId === p.id),
              ),
              employees,
              (v) =>
                setEmployees((a) =>
                  a.includes(v) ? a.filter((x) => x !== v) : [...a, v],
                ),
            )}
            {button("Saqlash", save)}
            {button("Bekor qilish", () => setForm(false))}
          </View>
        ) : detail ? (
          <>
            <View style={styles.card}>
              <Text style={styles.title}>{detail.title}</Text>
              <Text>
                {detail.date} · {regionName(detail.regionId)}
              </Text>
              <Text>{assignmentLabels[detail.status]}</Text>
              <Text>{detail.note}</Text>
              <Text>
                {formatMoney(detail.totalAmount)} · {detail.paymentCount} ta
                to'lov
              </Text>
              {detail.participants.map((p) => (
                <View key={p.employeeId} style={styles.card}>
                  <Text>
                    {name(p.employeeId)} ·{" "}
                    {assignmentLabels[p.status] || p.status}
                  </Text>
                  <Text>
                    {formatMoney(p.amount)} · {p.paymentCount} ta to'lov
                  </Text>
                  {!!p.startedAt && (
                    <Text>Boshlagan: {formatDate(p.startedAt)}</Text>
                  )}
                  {!!p.finishedAt && (
                    <Text>Yakunlagan: {formatDate(p.finishedAt)}</Text>
                  )}
                </View>
              ))}
              {detail.status === "scheduled" && (
                <>
                  {admin && (
                    <>
                      {button("Tahrirlash / yordamchi qo'shish", () =>
                        openForm(true),
                      )}
                      {button("Rejani yopish", () => setConfirmClose(true))}
                    </>
                  )}
                  {me && detail.date === tashkentToday() && (
                    <>
                      {!me.startedAt
                        ? button(
                            "Ishni boshlash",
                            () =>
                              void mutate(
                                `/assignments/${id}/start`,
                                "POST",
                                {},
                              ),
                          )
                        : !me.finishedAt &&
                          button(
                            "Ishni yakunlash",
                            () =>
                              void mutate(
                                `/assignments/${id}/finish`,
                                "POST",
                                {},
                              ),
                          )}
                    </>
                  )}
                </>
              )}
              {confirmClose && (
                <View style={styles.card}>
                  <Text>
                    Reja yopilgandan keyin qayta ochilmaydi. Keyingi pullar bu
                    rejaga kirmaydi.
                  </Text>
                  {button(
                    "Ha, rejani yopish",
                    () => void mutate(`/assignments/${id}/close`, "POST", {}),
                  )}
                  {button("Bekor qilish", () => setConfirmClose(false))}
                </View>
              )}
              {!!me?.finishedAt && (
                <Text>
                  Yakunlash belgisi reja yopilguncha to'lovlarni biriktirishni
                  to'xtatmaydi.
                </Text>
              )}
              {user?.role !== "super_admin" && (
                <>
                  <TextInput
                    style={styles.input}
                    value={customerNumber}
                    onChangeText={setCustomerNumber}
                    keyboardType="number-pad"
                    placeholder="Mijoz raqami"
                  />
                  {button("Mijozdan to'lov olish", () => {
                    if (
                      !/^[1-9]\d*$/.test(customerNumber) ||
                      !Number.isSafeInteger(Number(customerNumber))
                    ) {
                      setError("Mijoz raqamini kiriting.");
                      return;
                    }
                    router.push({
                      pathname: "/customers/payments",
                      params: {
                        mijoz_id: customerNumber,
                        assignmentId: detail.id,
                      },
                    });
                  })}
                  <Text>
                    Yopiq rejadan olingan to'lov oddiy tushum sifatida
                    saqlanadi.
                  </Text>
                </>
              )}
            </View>
            <Text style={styles.title}>Amallar tarixi</Text>
            {events.map((e) => (
              <View key={e.id} style={styles.card}>
                <Text>{assignmentLabels[e.type] || e.type}</Text>
                <Text>
                  {e.actorName || "Tizim"} · {e.actorRole}
                </Text>
                <Text>{formatDate(e.createdAt)}</Text>
                {typeof e.data.amount === "number" && (
                  <Text>{formatMoney(e.data.amount)}</Text>
                )}
                {typeof e.data.message === "string" && (
                  <Text>{e.data.message}</Text>
                )}
                {typeof e.data.date === "string" && (
                  <Text>Yangi sana: {e.data.date}</Text>
                )}
              </View>
            ))}
            <View style={styles.chips}>
              {eventPage > 1 &&
                button("‹ Oldingi", () => setEventPage((p) => p - 1))}
              {eventPage * 20 < eventTotal &&
                button("Keyingi ›", () => setEventPage((p) => p + 1))}
            </View>
          </>
        ) : (
          <>
            {admin && (
              <Pressable
                accessibilityRole="button"
                style={styles.createCard}
                onPress={() => {
                  Keyboard.dismiss();
                  openForm(false);
                }}
              >
                <View style={styles.createIcon}>
                  <SymbolView
                    name={{ ios: "plus", android: "add", web: "add" }}
                    size={24}
                    tintColor="#FFFFFF"
                  />
                </View>
                <View style={styles.flexCopy}>
                  <Text style={styles.createTitle}>Yangi reja belgilash</Text>
                  <Text style={styles.createHint}>
                    Xodim, hudud va sanalarni tanlang
                  </Text>
                </View>
                <SymbolView
                  name={{
                    ios: "chevron.right",
                    android: "chevron_right",
                    web: "chevron_right",
                  }}
                  size={22}
                  tintColor="#FFFFFF"
                />
              </Pressable>
            )}
            <View style={styles.filterCard}>
              <Pressable
                style={styles.filterHeader}
                accessibilityRole="button"
                accessibilityState={{ expanded: filtersOpen }}
                onPress={() => {
                  setFiltersOpen((v) => !v);
                  setFrom(appliedDates.from);
                  setTo(appliedDates.to);
                  setDraftRegion(filterRegion);
                  setDraftEmployee(filterEmployee);
                }}
              >
                <View style={styles.filterIcon}>
                  <SymbolView
                    name={{
                      ios: "slider.horizontal.3",
                      android: "tune",
                      web: "tune",
                    }}
                    size={21}
                    tintColor="#526B87"
                  />
                </View>
                <View style={styles.flexCopy}>
                  <Text style={styles.filterTitle}>
                    Filtrlash {filterCount ? `· ${filterCount}` : ""}
                  </Text>
                  <Text style={styles.smallMuted}>
                    {filterCount
                      ? "Tanlangan shartlar bo'yicha"
                      : "Sana, hudud va xodim bo'yicha"}
                  </Text>
                </View>
                <SymbolView
                  name={{
                    ios: filtersOpen ? "chevron.up" : "chevron.down",
                    android: filtersOpen ? "expand_less" : "expand_more",
                    web: filtersOpen ? "expand_less" : "expand_more",
                  }}
                  size={20}
                  tintColor="#8090A4"
                />
              </Pressable>
              {filtersOpen && (
                <View style={styles.filterBody}>
                  <Text style={styles.fieldHeading}>Sana oralig'i</Text>
                  <View style={styles.dateRow}>
                    <View style={styles.dateColumn}>
                      <DateFilterField
                        label="Boshlanish"
                        value={from}
                        onChange={setFrom}
                        todayKey={tashkentToday()}
                        modal
                        allowFuture
                      />
                    </View>
                    <View style={styles.dateColumn}>
                      <DateFilterField
                        label="Tugash"
                        value={to}
                        onChange={setTo}
                        todayKey={tashkentToday()}
                        modal
                        allowFuture
                      />
                    </View>
                  </View>
                  <Text style={styles.fieldHeading}>Hudud</Text>
                  <View style={styles.chips}>
                    {[{ id: "", name: "Barchasi" }, ...regions].map((r) => (
                      <Pressable
                        key={r.id}
                        style={[
                          styles.filterChip,
                          draftRegion === r.id && styles.filterChipSelected,
                        ]}
                        accessibilityRole="radio"
                        accessibilityState={{ selected: draftRegion === r.id }}
                        onPress={() => setDraftRegion(r.id)}
                      >
                        <Text
                          style={[
                            styles.filterChipText,
                            draftRegion === r.id &&
                              styles.filterChipTextSelected,
                          ]}
                        >
                          {r.name}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                  {(admin || user?.role === "super_admin") && (
                    <>
                      <Text style={styles.fieldHeading}>Xodim</Text>
                      <View style={styles.chips}>
                        {[{ id: "", name: "Barchasi" }, ...staff].map((p) => (
                          <Pressable
                            key={p.id}
                            style={[
                              styles.filterChip,
                              draftEmployee === p.id &&
                                styles.filterChipSelected,
                            ]}
                            accessibilityRole="radio"
                            accessibilityState={{
                              selected: draftEmployee === p.id,
                            }}
                            onPress={() => setDraftEmployee(p.id)}
                          >
                            <Text
                              style={[
                                styles.filterChipText,
                                draftEmployee === p.id &&
                                  styles.filterChipTextSelected,
                              ]}
                            >
                              {p.name}
                            </Text>
                          </Pressable>
                        ))}
                      </View>
                    </>
                  )}
                  <View style={styles.filterActions}>
                    <Pressable
                      style={styles.resetButton}
                      accessibilityRole="button"
                      onPress={clearFilters}
                    >
                      <Text style={styles.resetText}>Tozalash</Text>
                    </Pressable>
                    <Pressable
                      style={[styles.button, styles.applyButton]}
                      accessibilityRole="button"
                      onPress={() => {
                        if (from && to && from > to) {
                          setError(
                            "Boshlanish sanasi tugash sanasidan keyin bo'lmasligi kerak.",
                          );
                          return;
                        }
                        Keyboard.dismiss();
                        setPage(1);
                        setAppliedDates({ from, to });
                        setFilterRegion(draftRegion);
                        setFilterEmployee(draftEmployee);
                        setFiltersOpen(false);
                      }}
                    >
                      <Text style={styles.buttonText}>
                        Natijalarni ko'rsatish
                      </Text>
                    </Pressable>
                  </View>
                </View>
              )}
            </View>
            <View style={styles.resultsHeading}>
              <Text style={styles.sectionHeading}>Rejalar</Text>
              <Text style={styles.resultCount}>{total} ta</Text>
              {!!filterCount && (
                <Pressable accessibilityRole="button" onPress={clearFilters}>
                  <Text style={styles.clearLink}>Tozalash</Text>
                </Pressable>
              )}
            </View>
            {!!filterCount && (
              <Text style={styles.smallMuted}>
                {[
                  appliedDates.from && `${formatUzDate(appliedDates.from)} dan`,
                  appliedDates.to && `${formatUzDate(appliedDates.to)} gacha`,
                  filterRegion && regionName(filterRegion),
                  filterEmployee && name(filterEmployee),
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </Text>
            )}
            {items.map((a) => (
              <Pressable
                key={a.id}
                style={styles.planCard}
                accessibilityRole="button"
                onPress={() => {
                  setEventPage(1);
                  router.setParams({ id: a.id });
                }}
              >
                <View style={styles.planCardHeader}>
                  <Text style={[styles.title, styles.flexCopy]}>{a.title}</Text>
                  <Text
                    style={[
                      styles.statusBadge,
                      a.status !== "scheduled" && styles.closedBadge,
                    ]}
                  >
                    {assignmentLabels[a.status]}
                  </Text>
                </View>
                <Text style={styles.planDate}>{formatUzDate(a.date)}</Text>
                <Text style={styles.smallMuted}>
                  {regionName(a.regionId)} · {a.participants.length} xodim
                </Text>
                <View style={styles.planFooter}>
                  <View>
                    <Text style={styles.smallMuted}>Yig'ilgan summa</Text>
                    <Text style={styles.planAmount}>
                      {formatMoney(a.totalAmount)}
                    </Text>
                  </View>
                  <Text style={styles.smallMuted}>
                    {a.paymentCount} ta to'lov ›
                  </Text>
                </View>
              </Pressable>
            ))}
            {!items.length && !busy && !error && (
              <View style={styles.emptyCard}>
                <View style={styles.emptyIcon}>
                  <SymbolView
                    name={{
                      ios: "calendar",
                      android: "event_note",
                      web: "event_note",
                    }}
                    size={32}
                    tintColor="#8A9BB0"
                  />
                </View>
                <Text style={styles.emptyTitle}>
                  {filterCount ? "Mos reja topilmadi" : "Hozircha rejalar yo'q"}
                </Text>
                <Text style={styles.emptyHint}>
                  {filterCount
                    ? "Boshqa sana yoki hududni tanlab ko'ring."
                    : admin
                      ? "Xodimlarga birinchi rejani belgilashdan boshlang."
                      : "Sizga biriktirilgan rejalar shu yerda ko'rinadi."}
                </Text>
                {!!filterCount && (
                  <Pressable accessibilityRole="button" onPress={clearFilters}>
                    <Text style={styles.clearLink}>Filtrlarni tozalash</Text>
                  </Pressable>
                )}
              </View>
            )}
            <View style={styles.chips}>
              {page > 1 && button("‹ Oldingi", () => setPage((p) => p - 1))}
              {page * 20 < total &&
                button("Keyingi ›", () => setPage((p) => p + 1))}
            </View>
          </>
        )}
      </ScrollView>
    </FullScreenLoading>
  );
}
const styles = StyleSheet.create({
  topRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  backButton: { minHeight: 44, justifyContent: "center" },
  refreshButton: {
    width: 42,
    height: 42,
    borderRadius: 13,
    backgroundColor: "#EAF3FF",
    alignItems: "center",
    justifyContent: "center",
  },
  pageIntro: { gap: 7, marginBottom: 6 },
  eyebrow: {
    color: "#1677D2",
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 1.6,
  },
  pageTitle: {
    fontSize: 25,
    lineHeight: 32,
    fontWeight: "800",
    color: "#172536",
  },
  subtitle: { color: "#7A899C", fontSize: 13, lineHeight: 20 },
  createCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: "#1677D2",
    padding: 16,
    borderRadius: 17,
    minHeight: 85,
  },
  createIcon: {
    width: 42,
    height: 42,
    borderRadius: 13,
    backgroundColor: "rgba(255,255,255,0.16)",
    alignItems: "center",
    justifyContent: "center",
  },
  flexCopy: { flex: 1 },
  createTitle: { color: "white", fontSize: 16, fontWeight: "700" },
  createHint: { color: "#D6E9FC", fontSize: 12, lineHeight: 18, marginTop: 5 },
  filterCard: {
    borderRadius: 16,
    backgroundColor: "white",
    borderWidth: 1,
    borderColor: "#E3EAF2",
    overflow: "hidden",
  },
  filterHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 11,
    padding: 14,
    minHeight: 76,
  },
  filterIcon: {
    width: 38,
    height: 38,
    borderRadius: 11,
    backgroundColor: "#F0F4F9",
    alignItems: "center",
    justifyContent: "center",
  },
  filterTitle: {
    color: "#26394E",
    fontWeight: "700",
    fontSize: 15,
    marginBottom: 4,
  },
  smallMuted: { color: "#7A899C", fontSize: 12, lineHeight: 18 },
  filterBody: {
    padding: 14,
    paddingTop: 4,
    gap: 12,
    borderTopWidth: 1,
    borderTopColor: "#EEF2F7",
  },
  fieldHeading: {
    color: "#44576F",
    fontSize: 13,
    fontWeight: "700",
    marginTop: 8,
  },
  dateRow: { flexDirection: "row", gap: 10 },
  dateColumn: { flex: 1, minWidth: 0 },
  filterChip: {
    minHeight: 42,
    paddingHorizontal: 13,
    paddingVertical: 10,
    borderRadius: 11,
    backgroundColor: "#F4F7FB",
    borderWidth: 1,
    borderColor: "#F4F7FB",
    justifyContent: "center",
  },
  filterChipSelected: { backgroundColor: "#EAF4FF", borderColor: "#A7CEF5" },
  filterChipText: { color: "#617289", fontSize: 13, fontWeight: "500" },
  filterChipTextSelected: { color: "#1677D2", fontWeight: "700" },
  filterActions: { flexDirection: "row", gap: 10, marginTop: 6 },
  resetButton: {
    paddingHorizontal: 12,
    minHeight: 48,
    justifyContent: "center",
  },
  resetText: { color: "#7A899C", fontSize: 13, fontWeight: "600" },
  applyButton: { flex: 1, justifyContent: "center" },
  resultsHeading: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: 9,
  },
  sectionHeading: { color: "#26394E", fontSize: 18, fontWeight: "700" },
  resultCount: {
    overflow: "hidden",
    color: "#73859B",
    fontSize: 12,
    fontWeight: "700",
    paddingVertical: 3,
    paddingHorizontal: 8,
    backgroundColor: "#EAF0F7",
    borderRadius: 8,
    marginRight: "auto",
  },
  clearLink: {
    color: "#1677D2",
    fontSize: 13,
    fontWeight: "600",
    paddingVertical: 10,
  },
  planCard: {
    backgroundColor: "white",
    padding: 17,
    borderRadius: 17,
    borderWidth: 1,
    borderColor: "#E3EAF2",
    gap: 8,
  },
  planCardHeader: { flexDirection: "row", alignItems: "flex-start", gap: 10 },
  statusBadge: {
    overflow: "hidden",
    backgroundColor: "#EAF6EF",
    color: "#27805A",
    fontSize: 10,
    fontWeight: "700",
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 7,
  },
  closedBadge: { backgroundColor: "#F0F3F7", color: "#8490A0" },
  planDate: { color: "#50657F", fontSize: 13, fontWeight: "600" },
  planFooter: {
    borderTopWidth: 1,
    borderTopColor: "#EEF2F7",
    paddingTop: 12,
    marginTop: 4,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  planAmount: {
    color: "#26394E",
    fontSize: 17,
    fontWeight: "800",
    marginTop: 3,
  },
  emptyCard: {
    paddingHorizontal: 26,
    paddingVertical: 36,
    alignItems: "center",
    backgroundColor: "white",
    borderRadius: 17,
    borderWidth: 1,
    borderColor: "#E8EDF4",
    gap: 10,
  },
  emptyIcon: {
    width: 66,
    height: 66,
    backgroundColor: "#F2F6FA",
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 6,
  },
  emptyTitle: { color: "#44576F", fontSize: 17, fontWeight: "700" },
  emptyHint: {
    color: "#8A99AC",
    fontSize: 13,
    lineHeight: 21,
    textAlign: "center",
  },
  screen: { flex: 1, backgroundColor: "#F6F8FB" },
  card: {
    padding: 16,
    borderRadius: 16,
    backgroundColor: "white",
    gap: 12,
    borderWidth: 1,
    borderColor: "#E4EAF1",
  },
  title: { fontSize: 19, fontWeight: "700", color: "#172536" },
  link: { color: "#1677D2", paddingVertical: 12 },
  error: { color: "#C3333D" },
  input: {
    borderWidth: 1,
    borderColor: "#D7DFE8",
    borderRadius: 10,
    padding: 12,
  },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: {
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#D7DFE8",
  },
  selected: { backgroundColor: "#EAF4FF", borderColor: "#1677D2" },
  button: {
    padding: 14,
    backgroundColor: "#1677D2",
    borderRadius: 12,
    alignItems: "center",
  },
  buttonText: { color: "white", fontWeight: "700" },
});
