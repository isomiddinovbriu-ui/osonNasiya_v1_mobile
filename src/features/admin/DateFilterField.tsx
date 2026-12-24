import { useState } from "react";
import {
    Modal,
    Pressable,
    ScrollView,
    StyleSheet,
    Text,
    View,
} from "react-native";

const months = [
  "Yanvar",
  "Fevral",
  "Mart",
  "Aprel",
  "May",
  "Iyun",
  "Iyul",
  "Avgust",
  "Sentabr",
  "Oktabr",
  "Noyabr",
  "Dekabr",
];
const weekdays = ["Du", "Se", "Cho", "Pa", "Ju", "Sha", "Ya"];

function parts(value: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  return {
    year: Number(match[1]),
    month: Number(match[2]) - 1,
    day: Number(match[3]),
  };
}

function dateValue(year: number, month: number, day: number) {
  return `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export function formatUzDate(value: string, daySeparator = "-") {
  const selected = parts(value);
  return selected
    ? `${selected.day}${daySeparator}${months[selected.month].toLocaleLowerCase("uz-UZ")} ${selected.year} yil`
    : "Sana tanlang";
}

function daysBefore(value: string, days: number) {
  const date = new Date(`${value}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() - days);
  return date.toISOString().slice(0, 10);
}

function monthsBefore(value: string, count: number) {
  const selected = parts(value)!;
  const target = new Date(Date.UTC(selected.year, selected.month - count, 1));
  const year = target.getUTCFullYear();
  const month = target.getUTCMonth();
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return dateValue(year, month, Math.min(selected.day, lastDay));
}

export default function DateFilterField({
  label,
  value,
  onChange,
  todayKey,
  modal = false,
  quickPresets = false,
  historicalPresets = false,
  longFormat = false,
  allowFuture = false,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  todayKey?: string;
  modal?: boolean;
  quickPresets?: boolean;
  historicalPresets?: boolean;
  longFormat?: boolean;
  allowFuture?: boolean;
}) {
  const now = new Date();
  const today =
    todayKey ?? dateValue(now.getFullYear(), now.getMonth(), now.getDate());
  const todayParts = parts(today)!;
  const currentMonth = new Date(todayParts.year, todayParts.month, 1);
  const [open, setOpen] = useState(false);
  const [visibleMonth, setVisibleMonth] = useState(() => {
    const selected = parts(value);
    return new Date(
      selected?.year ?? todayParts.year,
      selected?.month ?? todayParts.month,
      1,
    );
  });
  const selected = parts(value);
  const displayValue = longFormat
    ? formatUzDate(value, " ")
    : quickPresets
      ? formatUzDate(value)
      : selected
        ? `${String(selected.day).padStart(2, "0")}.${String(selected.month + 1).padStart(2, "0")}.${selected.year}`
        : "Sana tanlang";
  const year = visibleMonth.getFullYear();
  const month = visibleMonth.getMonth();
  const leadingDays = (new Date(year, month, 1).getDay() + 6) % 7;
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const nextMonthDisabled =
    !allowFuture && new Date(year, month + 1, 1) > currentMonth;
  const nextYearDisabled =
    !allowFuture && new Date(year + 1, month, 1) > currentMonth;
  const presets = [
    { label: "Kecha", date: daysBefore(today, 1) },
    { label: "1 hafta oldin", date: daysBefore(today, 7) },
    { label: "15 kun oldin", date: daysBefore(today, 15) },
  ];
  const historicalDates = historicalPresets
    ? [
        { label: "3 oy oldingi", date: monthsBefore(today, 3) },
        { label: "6 oy oldingi", date: monthsBefore(today, 6) },
        { label: "9 oy oldingi", date: monthsBefore(today, 9) },
        { label: "O'tgan yilgi", date: monthsBefore(today, 12) },
      ]
    : [];

  function shiftMonth(delta: number) {
    const target = new Date(year, month + delta, 1);
    if (allowFuture || target <= currentMonth) setVisibleMonth(target);
  }

  function chooseToday() {
    onChange(today);
    setVisibleMonth(currentMonth);
    setOpen(false);
  }

  const calendar = (
    <View style={[styles.calendar, modal && styles.modalCalendar]}>
      <View style={styles.monthHeader}>
        <Text style={styles.monthTitle}>
          {months[month]} {year}
        </Text>
        <View style={styles.navigation}>
          <Pressable
            style={styles.navButton}
            onPress={() => shiftMonth(-12)}
            accessibilityRole="button"
            accessibilityLabel="Oldingi yil"
          >
            <Text style={styles.navText}>«</Text>
          </Pressable>
          <Pressable
            style={styles.navButton}
            onPress={() => shiftMonth(-1)}
            accessibilityRole="button"
            accessibilityLabel="Oldingi oy"
          >
            <Text style={styles.navText}>‹</Text>
          </Pressable>
          <Pressable
            style={[styles.navButton, nextMonthDisabled && styles.disabled]}
            onPress={() => shiftMonth(1)}
            disabled={nextMonthDisabled}
            accessibilityRole="button"
            accessibilityLabel="Keyingi oy"
          >
            <Text style={styles.navText}>›</Text>
          </Pressable>
          <Pressable
            style={[styles.navButton, nextYearDisabled && styles.disabled]}
            onPress={() => shiftMonth(12)}
            disabled={nextYearDisabled}
            accessibilityRole="button"
            accessibilityLabel="Keyingi yil"
          >
            <Text style={styles.navText}>»</Text>
          </Pressable>
        </View>
      </View>
      <View style={styles.days}>
        {weekdays.map((day) => (
          <Text key={day} style={styles.weekday}>
            {day}
          </Text>
        ))}
      </View>
      <View style={styles.days}>
        {Array.from({ length: leadingDays }, (_, index) => (
          <View key={`empty-${index}`} style={styles.dayCell} />
        ))}
        {Array.from({ length: daysInMonth }, (_, index) => {
          const day = index + 1;
          const active =
            selected?.year === year &&
            selected.month === month &&
            selected.day === day;
          const future = !allowFuture && dateValue(year, month, day) > today;
          return (
            <View key={day} style={styles.dayCell}>
              <Pressable
                style={[styles.dayButton, active && styles.selectedDay]}
                onPress={() => {
                  onChange(dateValue(year, month, day));
                  setOpen(false);
                }}
                disabled={future}
                accessibilityRole="button"
                accessibilityLabel={`${day} ${months[month]} ${year}`}
                accessibilityState={{ selected: active, disabled: future }}
              >
                <Text
                  style={[
                    styles.dayText,
                    active && styles.selectedDayText,
                    future && styles.futureDayText,
                  ]}
                >
                  {day}
                </Text>
              </Pressable>
            </View>
          );
        })}
      </View>
      <View style={styles.footer}>
        <Pressable
          onPress={() => {
            onChange("");
            setOpen(false);
          }}
          accessibilityRole="button"
        >
          <Text style={styles.action}>Tozalash</Text>
        </Pressable>
        <Pressable onPress={chooseToday} accessibilityRole="button">
          <Text style={styles.action}>Bugun</Text>
        </Pressable>
      </View>
    </View>
  );

  return (
    <View>
      <Text style={styles.label}>{label}</Text>
      <Pressable
        style={[styles.field, open && styles.fieldOpen]}
        onPress={() => {
          if (!open) {
            const current = parts(value);
            if (current) {
              const selectedMonth = new Date(current.year, current.month, 1);
              setVisibleMonth(
                !allowFuture && selectedMonth > currentMonth
                  ? currentMonth
                  : selectedMonth,
              );
            }
          }
          setOpen(!open);
        }}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={`${label}, ${value ? displayValue : "sana tanlanmagan"}`}
      >
        <Text style={[styles.fieldText, !value && styles.placeholder]}>
          {displayValue}
        </Text>
        <Text style={styles.icon}>▦</Text>
      </Pressable>
      {quickPresets && (
        <View style={styles.presetRow}>
          {presets.map((preset) => (
            <Pressable
              key={preset.label}
              style={[
                styles.presetButton,
                value === preset.date && styles.presetSelected,
              ]}
              onPress={() => {
                onChange(preset.date);
                setOpen(false);
              }}
              accessibilityRole="button"
              accessibilityState={{ selected: value === preset.date }}
              accessibilityLabel={`${preset.label}, ${formatUzDate(preset.date)}`}
            >
              <Text
                style={[
                  styles.presetText,
                  value === preset.date && styles.presetTextSelected,
                ]}
              >
                {preset.label}
              </Text>
            </Pressable>
          ))}
        </View>
      )}
      {modal ? (
        <Modal
          visible={open}
          transparent
          animationType="fade"
          onRequestClose={() => setOpen(false)}
        >
          <View style={styles.modalRoot} accessibilityViewIsModal>
            <Pressable
              style={StyleSheet.absoluteFill}
              onPress={() => setOpen(false)}
              accessibilityRole="button"
              accessibilityLabel="Kalendarni yopish"
            />
            <View style={styles.modalCard}>
              <View style={styles.modalHeader}>
                <Text style={styles.modalTitle}>{label} sanasi</Text>
                <Pressable
                  style={styles.closeButton}
                  onPress={() => setOpen(false)}
                  accessibilityRole="button"
                  accessibilityLabel="Yopish"
                >
                  <Text style={styles.closeText}>×</Text>
                </Pressable>
              </View>
              <ScrollView
                style={styles.modalScroll}
                showsVerticalScrollIndicator={false}
              >
                {historicalPresets && (
                  <View style={styles.historicalSection}>
                    <Text style={styles.historicalTitle}>Tez tanlash</Text>
                    <View style={styles.historicalGrid}>
                      {historicalDates.map((preset) => (
                        <Pressable
                          key={preset.label}
                          style={[
                            styles.historicalButton,
                            value === preset.date &&
                              styles.historicalButtonSelected,
                          ]}
                          onPress={() => {
                            onChange(preset.date);
                            setOpen(false);
                          }}
                          accessibilityRole="button"
                          accessibilityState={{
                            selected: value === preset.date,
                          }}
                          accessibilityLabel={`${preset.label}, ${formatUzDate(preset.date, " ")}`}
                        >
                          <Text
                            style={[
                              styles.historicalLabel,
                              value === preset.date &&
                                styles.historicalLabelSelected,
                            ]}
                          >
                            {preset.label}
                          </Text>
                          <Text style={styles.historicalDate}>
                            {formatUzDate(preset.date, " ")}
                          </Text>
                        </Pressable>
                      ))}
                    </View>
                  </View>
                )}
                {calendar}
              </ScrollView>
            </View>
          </View>
        </Modal>
      ) : (
        open && calendar
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  label: {
    color: "#172536",
    fontSize: 14,
    fontWeight: "700",
    marginTop: 14,
    marginBottom: 7,
  },
  field: {
    minHeight: 48,
    borderWidth: 1,
    borderColor: "#D7DFE8",
    borderRadius: 11,
    paddingHorizontal: 13,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "#FFFFFF",
  },
  fieldOpen: { borderColor: "#1677D2" },
  fieldText: { color: "#172536", fontSize: 15 },
  placeholder: { color: "#8794A5" },
  icon: { color: "#1677D2", fontSize: 25 },
  presetRow: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 10 },
  presetButton: {
    minHeight: 36,
    borderWidth: 1,
    borderColor: "#D7E4F2",
    backgroundColor: "#F3F8FF",
    borderRadius: 18,
    paddingHorizontal: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  presetSelected: { borderColor: "#1677D2", backgroundColor: "#1677D2" },
  presetText: { color: "#1677D2", fontSize: 12, fontWeight: "700" },
  presetTextSelected: { color: "#FFFFFF" },
  calendar: {
    marginTop: 8,
    borderWidth: 1,
    borderColor: "#D7DFE8",
    borderRadius: 13,
    padding: 10,
    backgroundColor: "#FFFFFF",
  },
  modalRoot: {
    flex: 1,
    backgroundColor: "rgba(23, 37, 54, 0.42)",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 18,
  },
  modalCard: {
    width: "100%",
    maxWidth: 400,
    maxHeight: "88%",
    backgroundColor: "#FFFFFF",
    borderRadius: 20,
    padding: 16,
    shadowColor: "#172536",
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.16,
    shadowRadius: 24,
    elevation: 12,
  },
  modalScroll: { flexGrow: 0, flexShrink: 1 },
  modalHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 8,
  },
  modalTitle: { color: "#172536", fontSize: 17, fontWeight: "800" },
  historicalSection: { marginBottom: 16 },
  historicalTitle: {
    color: "#53647A",
    fontSize: 12,
    fontWeight: "700",
    marginBottom: 8,
  },
  historicalGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  historicalButton: {
    width: "48%",
    flexGrow: 1,
    minHeight: 58,
    borderWidth: 1,
    borderColor: "#D7E4F2",
    backgroundColor: "#F3F8FF",
    borderRadius: 11,
    paddingHorizontal: 10,
    paddingVertical: 8,
    justifyContent: "center",
  },
  historicalButtonSelected: {
    borderColor: "#1677D2",
    backgroundColor: "#EAF4FF",
  },
  historicalLabel: { color: "#1677D2", fontSize: 13, fontWeight: "700" },
  historicalLabelSelected: { color: "#145EAA" },
  historicalDate: { color: "#627184", fontSize: 11, marginTop: 2 },
  closeButton: {
    width: 40,
    height: 40,
    alignItems: "center",
    justifyContent: "center",
  },
  closeText: { color: "#627184", fontSize: 26, lineHeight: 30 },
  modalCalendar: { marginTop: 0, borderWidth: 0, padding: 0 },
  monthHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 8,
  },
  monthTitle: { color: "#172536", fontSize: 15, fontWeight: "800" },
  navigation: { flexDirection: "row", alignItems: "center" },
  navButton: {
    minWidth: 32,
    minHeight: 36,
    alignItems: "center",
    justifyContent: "center",
  },
  navText: { color: "#1677D2", fontSize: 24 },
  disabled: { opacity: 0.35 },
  days: { flexDirection: "row", flexWrap: "wrap" },
  weekday: {
    width: "14.2857%",
    textAlign: "center",
    color: "#627184",
    fontSize: 12,
    fontWeight: "700",
    paddingVertical: 7,
  },
  dayCell: {
    width: "14.2857%",
    height: 38,
    alignItems: "center",
    justifyContent: "center",
  },
  dayButton: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
  },
  selectedDay: { backgroundColor: "#1677D2" },
  dayText: { color: "#172536", fontSize: 14 },
  futureDayText: { color: "#AAB5C2" },
  selectedDayText: { color: "#FFFFFF", fontWeight: "800" },
  footer: {
    borderTopWidth: 1,
    borderTopColor: "#E8EDF3",
    marginTop: 8,
    paddingTop: 12,
    flexDirection: "row",
    justifyContent: "space-between",
    paddingHorizontal: 7,
  },
  action: { color: "#1677D2", fontSize: 14, fontWeight: "700" },
});
