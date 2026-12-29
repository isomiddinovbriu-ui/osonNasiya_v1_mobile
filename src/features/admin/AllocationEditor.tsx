import { SymbolView } from "expo-symbols";
import { useCallback, useEffect, useState } from "react";
import {
  FlatList,
  Keyboard,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  formatContractDate,
  formatMoney,
  formatPaymentMonthLabel,
} from "./customers";
import MoneyInput from "./MoneyInput";
import ManualAllocationBalance from "./ManualAllocationBalance";
import {
  type AllocationDraft,
  type PaymentSchedule,
  getPaymentSchedule,
} from "./paymentAllocation";
import type usePaymentPreview from "./usePaymentPreview";
type PreviewState = ReturnType<typeof usePaymentPreview>;
export function usePaymentSchedule(
  token: string | null,
  id: number | undefined,
  revision: unknown,
  paymentId?: string,
) {
  const [schedule, setSchedule] = useState<PaymentSchedule | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [key, setKey] = useState(0);
  const reload = useCallback(() => setKey((k) => k + 1), []);
  useEffect(() => {
    if (!token || !id) return;
    let active = true;
    const timer = setTimeout(() => {
      if (!active) return;
      setLoading(true);
      setSchedule(null);
      setError("");
      getPaymentSchedule(token, id, paymentId)
        .then((result) => {
          if (active) setSchedule(result);
        })
        .catch((e) => {
          if (active)
            setError(e instanceof Error ? e.message : "Jadval yuklanmadi.");
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    }, 0);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [token, id, revision, paymentId, key]);
  return { schedule, error, loading, reload };
}
export function AllocationSummary({
  state,
}: {
  state: Pick<PreviewState, "preview" | "loading" | "error">;
}) {
  if (state.loading)
    return <Text style={styles.hint}>Taqsimot tekshirilmoqda...</Text>;
  if (state.error) return <Text style={styles.error}>{state.error}</Text>;
  if (!state.preview?.canSubmit || state.preview.requiresDirection)
    return <Text style={styles.error}>To'lov taqsimotini tekshiring.</Text>;
  return (
    <View style={styles.box}>
      <Text style={styles.title}>Qoplanadigan oylar</Text>
      {state.preview.allocations.map((a) => (
        <Text key={a.month} style={styles.hint}>
          {formatPaymentMonthLabel(a.month)} — {formatMoney(a.amount)}
        </Text>
      ))}
    </View>
  );
}
export default function AllocationEditor({
  state,
  draft,
  onChange,
  amount = 0,
  disabled = false,
  previewState,
}: {
  state: ReturnType<typeof usePaymentSchedule>;
  draft?: AllocationDraft;
  onChange?: (value: AllocationDraft) => void;
  amount?: number;
  disabled?: boolean;
  previewState?: PreviewState;
}) {
  const [expanded, setExpanded] = useState(false);
  const [monthPickerOpen, setMonthPickerOpen] = useState(false);
  const insets = useSafeAreaInsets();
  const selectedMonth = state.schedule?.months.find(
    (m) => m.month === draft?.month,
  );
  const preview = previewState?.preview;
  const showDirection = preview?.requiresDirection || !!draft?.direction;
  const issue = previewState?.error || "";
  const scheduleMonths = state.schedule?.months ?? [];
  const outstandingMonths = scheduleMonths.filter(
    (month) => month.remainingAmount > 0,
  );
  const monthlyAmounts = [
    ...new Set(outstandingMonths.map((month) => month.scheduledAmount)),
  ];
  const firstOutstandingMonth = outstandingMonths[0];
  const lastOutstandingMonth = outstandingMonths[outstandingMonths.length - 1];
  const totalRemaining = outstandingMonths.reduce(
    (total, month) => total + month.remainingAmount,
    0,
  );
  return (
    <View style={styles.box}>
      <View style={styles.header}>
        <Text style={[styles.title, { flex: 1 }]}>
          {draft ? "To'lov taqsimoti" : "Oyma-oy to'lov jadvali"}
        </Text>
        <Pressable
          onPress={() => {
            state.reload();
            previewState?.reload();
          }}
          disabled={disabled || state.loading}
          accessibilityRole="button"
          accessibilityLabel="Oylar jadvalini yangilash"
          style={styles.refresh}
        >
          <Text style={styles.refreshText}>↻</Text>
        </Pressable>
      </View>
      {state.loading && <Text style={styles.hint}>Oylar yuklanmoqda...</Text>}
      {!!state.error && <Text style={styles.error}>{state.error}</Text>}
      {!draft && state.schedule && !expanded && (
        <View style={styles.scheduleSummary}>
          {firstOutstandingMonth && lastOutstandingMonth ? (
            <>
              <Text style={styles.summaryPeriod}>
                {firstOutstandingMonth.month === lastOutstandingMonth.month
                  ? formatPaymentMonthLabel(firstOutstandingMonth.month)
                  : `${formatPaymentMonthLabel(firstOutstandingMonth.month)} — ${formatPaymentMonthLabel(lastOutstandingMonth.month)}`}
              </Text>
              <Text style={styles.hint}>
                {monthlyAmounts.length === 1
                  ? `Oyiga ${formatMoney(monthlyAmounts[0])} to'lashi kerak`
                  : `Oylik to'lov miqdori ${formatMoney(Math.min(...monthlyAmounts))} – ${formatMoney(Math.max(...monthlyAmounts))} oralig'ida`}
              </Text>
              <Text style={styles.summaryAmount}>
                Jami qolgan: {formatMoney(totalRemaining)}
              </Text>
            </>
          ) : (
            <Text style={styles.hint}>
              {scheduleMonths.length
                ? "Barcha oylar uchun to'lovlar yopilgan."
                : "To'lov jadvali mavjud emas."}
            </Text>
          )}
        </View>
      )}
      {draft && onChange && (
        <>
          {showDirection || draft.mode === "manual" ? (
            <View style={styles.modeOptions}>
              {(
                [
                  ["selected_month", "Pulni hammasini tanlangan oyga yozaman"],
                  ["manual", "Pulni har xil oylar orasida bo'laman"],
                ] as const
              ).map(([mode, title]) => (
                <Pressable
                  key={mode}
                  disabled={disabled}
                  onPress={() => onChange({ ...draft, mode, direction: null })}
                  style={[
                    styles.modeChoice,
                    draft.mode === mode && styles.modeChoiceSelected,
                    disabled && styles.disabled,
                  ]}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: draft.mode === mode }}
                >
                  <View
                    style={[
                      styles.radio,
                      draft.mode === mode && styles.radioSelected,
                    ]}
                  >
                    {draft.mode === mode && <View style={styles.radioDot} />}
                  </View>
                  <View style={styles.modeCopy}>
                    <Text style={styles.modeTitle}>{title}</Text>
                  </View>
                </Pressable>
              ))}
            </View>
          ) : (
            <Pressable
              disabled={disabled}
              onPress={() =>
                onChange({ ...draft, mode: "manual", direction: null })
              }
              accessibilityRole="button"
              accessibilityState={{ disabled }}
              style={[styles.manualAction, disabled && styles.disabled]}
            >
              <Text style={styles.manualActionText}>
                Oylar bo'yicha o'zim taqsimlayman
              </Text>
              <Text style={styles.manualActionIcon}>→</Text>
            </Pressable>
          )}
          {draft.mode === "selected_month" && (
            <>
              <Text style={styles.fieldLabel}>
                {showDirection
                  ? "Qaysi oydan boshlansin?"
                  : "To'lov yoziladigan oy"}
              </Text>
              <Pressable
                style={styles.monthTrigger}
                disabled={disabled || state.loading || !state.schedule}
                onPress={() => {
                  Keyboard.dismiss();
                  setMonthPickerOpen(true);
                }}
                accessibilityRole="button"
                accessibilityState={{ expanded: monthPickerOpen }}
              >
                <View style={{ flex: 1, gap: 4 }}>
                  <Text style={styles.monthName}>
                    {draft.month
                      ? formatPaymentMonthLabel(draft.month)
                      : "Oyni tanlang"}
                  </Text>
                  {selectedMonth && (
                    <Text style={styles.hint}>
                      Qoldiq: {formatMoney(selectedMonth.remainingAmount)}
                    </Text>
                  )}
                </View>
                <Text style={styles.chevron}>⌄</Text>
              </Pressable>
              {!!draft.month && !!state.schedule && !selectedMonth && (
                <Text style={styles.error}>
                  Bu oy shartnoma jadvalida yo'q. Ro'yxatdan shartnomadagi oyni
                  tanlang.
                </Text>
              )}
              {showDirection ? (
                <>
                  <Text style={styles.hint}>
                    Tanlangan oyga sig'magan pul qaysi tomondagi oylarga
                    yozilishini tanlang.
                    {preview?.excessAmount != null
                      ? ` Ortiqcha: ${formatMoney(preview.excessAmount)}`
                      : ""}
                  </Text>
                  <Text style={styles.fieldLabel}>
                    Ortiqcha summa yo'nalishi
                  </Text>
                  <View style={styles.row}>
                    {(
                      [
                        ["forward", "Keyingi oylarga to'lov"],
                        ["backward", "Oldingi oylarga to'lov"],
                      ] as const
                    ).map(([direction, label]) => {
                      const capacity = preview?.availableDirections?.find(
                        (item) => item.direction === direction,
                      );
                      const unavailable =
                        capacity?.canAllocateWholePayment === false;
                      return (
                        <Pressable
                          key={direction}
                          disabled={disabled || unavailable}
                          onPress={() => onChange({ ...draft, direction })}
                          style={[
                            styles.direction,
                            draft.direction === direction && styles.selected,
                            unavailable && { opacity: 0.5 },
                          ]}
                          accessibilityRole="radio"
                          accessibilityState={{
                            selected: draft.direction === direction,
                            disabled: disabled || unavailable,
                          }}
                        >
                          <Text style={styles.monthTitle}>{label}</Text>
                          {capacity && (
                            <Text style={styles.smallHint}>
                              {formatMoney(capacity.availableAmount)}
                              {unavailable ? " · Yetarli emas" : ""}
                            </Text>
                          )}
                        </Pressable>
                      );
                    })}
                  </View>
                  {!!draft.direction && (
                    <Pressable
                      disabled={disabled}
                      onPress={() => onChange({ ...draft, direction: null })}
                      accessibilityRole="button"
                    >
                      <Text style={styles.link}>Yo'nalishni qayta tanlash</Text>
                    </Pressable>
                  )}
                  <Text style={styles.smallHint}>
                    To'liq to'langan oylar o'tkazib yuboriladi.
                  </Text>
                </>
              ) : preview?.canSubmit ? (
                <Text style={styles.hint}>Summa tanlangan oyga yoziladi.</Text>
              ) : null}
            </>
          )}
          {draft.mode === "manual" && (
            <ManualAllocationBalance amount={amount} amounts={draft.amounts} />
          )}
        </>
      )}
      {(draft?.mode === "selected_month"
        ? []
        : draft || expanded
          ? scheduleMonths
          : []
      )?.map((m) => (
        <View
          key={m.month}
          style={[
            styles.month,
            draft?.mode === "manual" && styles.manualMonth,
          ]}
        >
          <Pressable
            disabled={!draft || draft.mode !== "selected_month" || disabled}
            onPress={() => draft && onChange?.({ ...draft, month: m.month })}
            accessibilityRole="button"
          >
            <View style={styles.monthCardHeader}>
              <View style={styles.monthHeading}>
                <Text style={styles.monthTitle}>
                  {formatPaymentMonthLabel(m.month)}
                </Text>
                <Text style={styles.smallHint}>
                  Muddat: {formatContractDate(m.dueDate)}
                </Text>
              </View>
              <View
                style={[
                  styles.monthStatus,
                  m.status === "partial" && !m.isOverdue && styles.partialBadge,
                  m.status === "unpaid" &&
                    !m.isOverdue &&
                    styles.unpaidBadge,
                ]}
              >
                {m.status === "partial" && !m.isOverdue && (
                  <SymbolView
                    name={{ ios: "circle.lefthalf.filled", android: "contrast", web: "contrast" }}
                    size={15}
                    tintColor="#A76508"
                    accessibilityElementsHidden
                    importantForAccessibility="no"
                  />
                )}
                {m.status === "paid" && !m.isOverdue && (
                  <Text
                    style={styles.paidIcon}
                    accessibilityElementsHidden
                    importantForAccessibility="no"
                  >
                    ✓
                  </Text>
                )}
                <Text
                  style={
                    m.isOverdue
                      ? styles.error
                      : m.status === "unpaid"
                        ? styles.unpaidBadgeText
                        : m.status === "partial"
                          ? styles.partialBadgeText
                          : styles.smallHint
                  }
                >
                  {m.isOverdue
                    ? "Kechikkan"
                    : {
                        paid: "To'langan",
                        partial: "Qisman",
                        unpaid: "To'lanmagan",
                      }[m.status]}
                </Text>
              </View>
            </View>
            <View style={styles.monthFacts}>
              <View style={[styles.monthFact, styles.scheduledFact]}>
                <Text
                  style={[styles.monthFactLabel, styles.scheduledFactLabel]}
                >
                  To'lashi kerak bo'lgan pul
                </Text>
                <Text
                  style={[styles.monthFactValue, styles.scheduledFactValue]}
                >
                  {formatMoney(m.scheduledAmount)}
                </Text>
              </View>
              <View style={[styles.monthFact, styles.paidFact]}>
                <Text style={[styles.monthFactLabel, styles.paidFactLabel]}>
                  To'langan
                </Text>
                <Text style={[styles.monthFactValue, styles.paidFactValue]}>
                  {formatMoney(m.paidAmount)}
                </Text>
              </View>
            </View>
            <View style={styles.remainingPanel}>
              <Text style={styles.remainingLabel}>Qolgan qarz</Text>
              <Text style={styles.remainingValue}>
                {formatMoney(m.remainingAmount)}
              </Text>
            </View>
          </Pressable>
          {draft?.mode === "manual" && m.remainingAmount > 0 && (
            <View style={styles.monthInput}>
              <Text style={styles.monthInputLabel}>
                Shu oy uchun to'lov summasi
              </Text>
              <MoneyInput
                value={draft.amounts[m.month] || ""}
                onChangeText={(value) =>
                  onChange?.({
                    ...draft,
                    amounts: { ...draft.amounts, [m.month]: value },
                  })
                }
                placeholder="Shu oyga summa"
                editable={!disabled}
              />
            </View>
          )}
        </View>
      ))}
      {!draft && scheduleMonths.length > 0 && (
        <Pressable
          onPress={() => setExpanded((v) => !v)}
          accessibilityRole="button"
          accessibilityState={{ expanded }}
        >
          <Text style={styles.link}>
            {expanded ? "Yig'ish" : "To'liq ko'rish"}
          </Text>
        </Pressable>
      )}
      {previewState?.loading && (
        <Text style={styles.hint}>Taqsimot tekshirilmoqda...</Text>
      )}
      {!!issue && (
        <View style={styles.warningBox} accessibilityRole="alert">
          <Text style={styles.warningTitle}>Taqsimotni tekshiring</Text>
          <Text style={styles.warningText}>{issue}</Text>
          <Pressable
            disabled={disabled || previewState?.loading}
            onPress={previewState?.reload}
            accessibilityRole="button"
          >
            <Text style={styles.link}>Qayta tekshirish</Text>
          </Pressable>
        </View>
      )}
      {preview?.canSubmit && preview.allocations.length > 0 && (
        <View style={styles.preview}>
          <Text style={styles.title}>Pul quyidagicha taqsimlanadi</Text>
          {preview.allocations.map((a) => (
            <View key={a.month} style={styles.previewRow}>
              <Text style={styles.hint}>
                {formatPaymentMonthLabel(a.month)}
              </Text>
              <Text style={styles.previewAmount}>{formatMoney(a.amount)}</Text>
            </View>
          ))}
        </View>
      )}
      <Modal
        visible={monthPickerOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setMonthPickerOpen(false)}
      >
        <View style={styles.overlay}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => setMonthPickerOpen(false)}
            accessibilityRole="button"
            accessibilityLabel="Oylar oynasini yopish"
          />
          <View
            style={[
              styles.sheet,
              {
                paddingBottom: Math.max(insets.bottom, 16),
                marginTop: insets.top + 20,
              },
            ]}
          >
            <View style={styles.handle} />
            <View style={styles.header}>
              <View style={{ flex: 1, gap: 5 }}>
                <Text style={styles.modalTitle}>Boshlang'ich oyni tanlang</Text>
                <Text style={styles.hint}>
                  Har bir oyning qarzi va to'lov holati
                </Text>
              </View>
              <Pressable
                style={styles.refresh}
                onPress={() => setMonthPickerOpen(false)}
                accessibilityRole="button"
                accessibilityLabel="Yopish"
              >
                <Text style={styles.chevron}>×</Text>
              </Pressable>
            </View>
            <FlatList
              data={state.schedule?.months ?? []}
              keyExtractor={(m) => m.month}
              extraData={draft?.month}
              contentContainerStyle={{ gap: 10, paddingBottom: 16 }}
              renderItem={({ item: m }) => (
                <Pressable
                  disabled={disabled}
                  style={[
                    styles.month,
                    m.month === draft?.month && styles.selected,
                  ]}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: m.month === draft?.month }}
                  onPress={() => {
                    if (draft)
                      onChange?.({ ...draft, month: m.month, direction: null });
                    setMonthPickerOpen(false);
                  }}
                >
                  <View style={styles.header}>
                    <Text style={[styles.monthName, { flex: 1 }]}>
                      {formatPaymentMonthLabel(m.month)}
                    </Text>
                    <View
                      style={[
                        styles.monthStatus,
                        m.status === "partial" && !m.isOverdue && styles.partialBadge,
                        m.status === "unpaid" &&
                          !m.isOverdue &&
                          styles.unpaidBadge,
                      ]}
                    >
                      {m.status === "partial" && !m.isOverdue && (
                        <SymbolView
                          name={{ ios: "circle.lefthalf.filled", android: "contrast", web: "contrast" }}
                          size={15}
                          tintColor="#A76508"
                          accessibilityElementsHidden
                          importantForAccessibility="no"
                        />
                      )}
                      {m.status === "paid" && !m.isOverdue && (
                        <Text
                          style={styles.paidIcon}
                          accessibilityElementsHidden
                          importantForAccessibility="no"
                        >
                          ✓
                        </Text>
                      )}
                      <Text
                        style={
                          m.isOverdue
                            ? styles.error
                            : m.status === "unpaid"
                              ? styles.unpaidBadgeText
                              : m.status === "partial"
                                ? styles.partialBadgeText
                                : styles.smallHint
                        }
                      >
                        {m.isOverdue
                          ? "Kechikkan"
                          : {
                              paid: "To'langan",
                              partial: "Qisman",
                              unpaid: "To'lanmagan",
                            }[m.status]}
                      </Text>
                    </View>
                  </View>
                  <Text style={styles.hint}>
                    Muddat: {formatContractDate(m.dueDate)}
                  </Text>
                  <Text style={styles.smallHint}>
                    Reja: {formatMoney(m.scheduledAmount)} · To'langan:{" "}
                    {formatMoney(m.paidAmount)}
                  </Text>
                  <Text style={styles.monthTitle}>
                    Qolgan: {formatMoney(m.remainingAmount)}
                  </Text>
                </Pressable>
              )}
            />
          </View>
        </View>
      </Modal>
    </View>
  );
}
const styles = StyleSheet.create({
  warningBox: {
    backgroundColor: "#FFF3E8",
    borderWidth: 1,
    borderColor: "#F3D7B8",
    borderRadius: 12,
    padding: 13,
    gap: 7,
  },
  warningTitle: { color: "#A65F28", fontSize: 13, fontWeight: "700" },
  warningText: { color: "#A07852", fontSize: 12, lineHeight: 21 },
  header: { flexDirection: "row", alignItems: "center", gap: 10 },
  refresh: {
    width: 38,
    height: 38,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 12,
    backgroundColor: "#EAF2FC",
  },
  refreshText: { color: "#1677D2", fontSize: 23 },
  fieldLabel: {
    color: "#718198",
    fontSize: 12,
    fontWeight: "600",
    marginTop: 2,
  },
  monthTrigger: {
    minHeight: 60,
    padding: 13,
    borderWidth: 1,
    borderColor: "#D8E5F5",
    borderRadius: 12,
    backgroundColor: "white",
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  monthName: { color: "#34445A", fontSize: 15, fontWeight: "700" },
  chevron: { color: "#1677D2", fontSize: 24 },
  direction: {
    flex: 1,
    padding: 12,
    gap: 4,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#E0E7F0",
    backgroundColor: "white",
  },
  smallHint: { color: "#8A99AC", fontSize: 11, lineHeight: 17 },
  preview: {
    backgroundColor: "#EBF7F0",
    padding: 13,
    borderRadius: 12,
    gap: 10,
  },
  previewRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 10,
  },
  previewAmount: { color: "#23815A", fontSize: 12, fontWeight: "700" },
  overlay: {
    flex: 1,
    justifyContent: "flex-end",
    backgroundColor: "rgba(23,37,54,0.35)",
  },
  sheet: {
    height: "75%",
    maxHeight: 650,
    paddingHorizontal: 20,
    paddingTop: 12,
    backgroundColor: "white",
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    gap: 18,
  },
  handle: {
    width: 38,
    height: 4,
    borderRadius: 2,
    backgroundColor: "#DDE5EF",
    alignSelf: "center",
  },
  modalTitle: { color: "#172536", fontSize: 19, fontWeight: "800" },
  box: {
    gap: 12,
    padding: 14,
    backgroundColor: "#F5F8FC",
    borderRadius: 14,
    marginVertical: 12,
  },
  scheduleSummary: {
    gap: 5,
    padding: 12,
    borderWidth: 1,
    borderColor: "#E2E9F2",
    borderRadius: 12,
    backgroundColor: "white",
  },
  summaryPeriod: { color: "#44576F", fontSize: 13, fontWeight: "700" },
  summaryAmount: { color: "#44576F", fontSize: 12, fontWeight: "700" },
  monthStatus: { flexDirection: "row", alignItems: "center", gap: 4 },
  partialBadge: {
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderWidth: 1,
    borderColor: "#F3D49C",
    borderRadius: 6,
    backgroundColor: "#FFF7E8",
  },
  partialBadgeText: { color: "#A76508", fontSize: 10, fontWeight: "700" },
  unpaidBadge: {
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderWidth: 1,
    borderColor: "#FECACA",
    borderRadius: 6,
    backgroundColor: "#FEF2F2",
  },
  unpaidBadgeText: { color: "#C3333D", fontSize: 10, fontWeight: "700" },
  paidIcon: { color: "#1E9B62", fontSize: 14, fontWeight: "800" },
  title: { color: "#34445A", fontSize: 15, fontWeight: "700" },
  hint: { color: "#718198", fontSize: 12, lineHeight: 19 },
  error: { color: "#C3333D", fontSize: 12, lineHeight: 19 },
  link: {
    color: "#1677D2",
    fontSize: 13,
    paddingVertical: 8,
    fontWeight: "600",
  },
  manualAction: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    minHeight: 46,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: "#C9DDF5",
    borderRadius: 11,
    backgroundColor: "#EEF6FF",
  },
  manualActionText: { color: "#1677D2", fontSize: 13, fontWeight: "700" },
  manualActionIcon: { color: "#1677D2", fontSize: 18, fontWeight: "700" },
  disabled: { opacity: 0.55 },
  row: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 },
  modeOptions: { gap: 9 },
  modeChoice: {
    flexDirection: "row",
    alignItems: "center",
    gap: 11,
    minHeight: 66,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: "#DDE5EF",
    borderRadius: 12,
    backgroundColor: "white",
  },
  modeChoiceSelected: {
    borderColor: "#1677D2",
    backgroundColor: "#F0F7FF",
  },
  radio: {
    width: 20,
    height: 20,
    borderWidth: 1.5,
    borderColor: "#A8B5C5",
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  radioSelected: { borderColor: "#1677D2" },
  radioDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: "#1677D2",
  },
  modeCopy: { flex: 1 },
  modeTitle: { color: "#26374B", fontSize: 13, fontWeight: "700" },
  choice: {
    flex: 1,
    alignItems: "center",
    minHeight: 46,
    justifyContent: "center",
    padding: 10,
    borderWidth: 1,
    borderColor: "#DDE5EF",
    borderRadius: 10,
    backgroundColor: "white",
  },
  selected: { borderColor: "#1677D2", backgroundColor: "#EAF4FF" },
  month: {
    padding: 12,
    borderWidth: 1,
    borderColor: "#E2E9F2",
    borderRadius: 12,
    backgroundColor: "white",
    gap: 8,
  },
  manualMonth: {
    padding: 14,
    borderColor: "#DCE6F1",
    borderRadius: 14,
    gap: 10,
  },
  monthCardHeader: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 8,
  },
  monthHeading: { flex: 1, gap: 2 },
  monthFacts: { flexDirection: "row", gap: 8 },
  monthFact: {
    flex: 1,
    minWidth: 0,
    padding: 9,
    gap: 3,
    borderRadius: 10,
    borderWidth: 1,
  },
  scheduledFact: { backgroundColor: "#EEF6FF", borderColor: "#D8E9FC" },
  scheduledFactLabel: { color: "#52769A" },
  scheduledFactValue: { color: "#2D5278" },
  paidFact: { backgroundColor: "#EDF8F1", borderColor: "#D1EBD9" },
  paidFactLabel: { color: "#578269" },
  paidFactValue: { color: "#266D44" },
  monthFactLabel: { color: "#718198", fontSize: 10, fontWeight: "600" },
  monthFactValue: {
    flexShrink: 1,
    color: "#44576F",
    fontSize: 11,
    fontWeight: "700",
  },
  remainingPanel: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: "#F2DFB6",
    borderRadius: 10,
    backgroundColor: "#FFF7E9",
  },
  remainingLabel: { color: "#916A27", fontSize: 11, fontWeight: "600" },
  remainingValue: { color: "#805B17", fontSize: 12, fontWeight: "800" },
  monthInput: {
    gap: 6,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: "#E8EDF3",
  },
  monthInputLabel: { color: "#44576F", fontSize: 12, fontWeight: "700" },
  monthTitle: {
    color: "#44576F",
    fontSize: 13,
    fontWeight: "600",
    lineHeight: 21,
  },
});
