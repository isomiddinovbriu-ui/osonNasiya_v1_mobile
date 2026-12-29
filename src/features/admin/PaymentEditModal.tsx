import { BlurTargetView, BlurView } from "expo-blur";
import { useRef, useState } from "react";
import {
    Keyboard,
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
import AllocationEditor, {
    AllocationSummary,
    usePaymentSchedule,
} from "./AllocationEditor";
import { ApiError, apiRequest } from "./api";
import {
    formatMoney,
    type Customer,
    type CustomerPayment,
    type PaymentMethod,
} from "./customers";
import { parseMoney } from "./money";
import MoneyInput from "./MoneyInput";
import ManualAllocationBalance from "./ManualAllocationBalance";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
    requireApprovedAllocation,
    type AllocationDraft,
    type PaymentPreview,
} from "./paymentAllocation";
import PaymentMethodFields from "./PaymentMethodFields";
import {
    paymentDetailsError,
    paymentExtraFields,
    type PaymentOptions,
} from "./paymentOptions";
import usePaymentPreview from "./usePaymentPreview";

type Props = {
  customer: Customer;
  payment: CustomerPayment;
  token: string;
  options: PaymentOptions | null;
  onClose: () => void;
  onSaved: (customer: Customer) => void;
  onConflict: () => void;
};

type PendingChange = {
  body: Record<string, unknown>;
  nextAmount: number;
  paymentId: string;
  preview: PaymentPreview | null;
};
type PaymentEditResponse = {
  payment: CustomerPayment;
  customer: Customer;
  audit: {
    id: string;
    action: "payment.updated";
    entityType: string;
    entityId: string;
    mijoz_id: number;
    actorId: string;
    actorRole: string;
    actorName: string;
    createdAt: string;
    reason: string | null;
    before: unknown;
    after: unknown;
  } | null;
};

export default function PaymentEditModal({
  customer,
  payment,
  token,
  options,
  onClose,
  onSaved,
  onConflict,
}: Props) {
  const insets = useSafeAreaInsets();
  const amountInputRef = useRef<TextInput>(null);
  const blurTargetRef = useRef<View | null>(null);
  const [amount, setAmount] = useState(String(payment.amount));
  const [editAllocation, setEditAllocation] = useState(false);
  const [allocation, setAllocation] = useState<AllocationDraft>(() => ({
    mode: payment.allocationMode === "manual" ? "manual" : "selected_month",
    month: payment.forMonth ?? "",
    direction: payment.overflowDirection ?? null,
    amounts: Object.fromEntries(
      (payment.allocations ?? []).map((a) => [a.month, String(a.amount)]),
    ),
  }));
  const scheduleState = usePaymentSchedule(
    payment.type === "initial" ? null : token,
    customer.mijoz_id,
    customer,
    payment.paymentId || payment.id,
  );
  const needsAllocation =
    payment.type !== "initial" &&
    (editAllocation || parseMoney(amount) !== payment.amount);
  const allocationPreview = usePaymentPreview(
    token,
    customer.mijoz_id,
    allocation,
    parseMoney(amount) ?? 0,
    needsAllocation && !!scheduleState.schedule && !scheduleState.loading,
    scheduleState.schedule,
    payment.paymentId || payment.id,
  );
  const [reason, setReason] = useState("");
  const [editMethod, setEditMethod] = useState(false);
  const [method, setMethod] = useState<PaymentMethod | null>(null);
  const [cardNumber, setCardNumber] = useState("");
  const [provider, setProvider] = useState("");
  const [providerName, setProviderName] = useState("");
  const [saving, setSaving] = useState(false);
  const [pendingChange, setPendingChange] = useState<PendingChange | null>(
    null,
  );
  const [error, setError] = useState("");
  const saveDisabled =
    saving ||
    (needsAllocation &&
      (!allocationPreview.preview?.canSubmit ||
        allocationPreview.preview.requiresDirection ||
        allocationPreview.loading));

  function close() {
    if (saving) return;
    if (pendingChange) {
      setPendingChange(null);
      return;
    }
    Keyboard.dismiss();
    onClose();
  }

  function save() {
    if (saving) return;
    const nextAmount = parseMoney(amount);
    if (
      nextAmount === null ||
      nextAmount <= 0 ||
      nextAmount > payment.amount + customer.remainingBalance
    ) {
      setError(
        "To'lov summasi 0 dan katta va mavjud balansdan oshmasligi kerak.",
      );
      return;
    }
    if (reason.trim().length > 500) {
      setError("Sabab 500 belgidan oshmasligi kerak.");
      return;
    }
    if (editMethod) {
      const detailsError = paymentDetailsError(
        method,
        cardNumber,
        provider,
        providerName,
        options,
      );
      if (detailsError) {
        setError(detailsError);
        return;
      }
    }
    const body: Record<string, unknown> = {
      ...(nextAmount !== payment.amount ? { amount: nextAmount } : {}),
      ...(editMethod && method
        ? {
            method,
            ...paymentExtraFields(method, cardNumber, provider, providerName),
          }
        : {}),
    };
    if (needsAllocation) {
      try {
        Object.assign(body, requireApprovedAllocation(allocationPreview));
      } catch (e) {
        setError(e instanceof Error ? e.message : "Taqsimotni tekshiring.");
        return;
      }
    }
    if (!Object.keys(body).length) {
      close();
      return;
    }
    if (reason.trim()) body.reason = reason.trim();
    const paymentId = payment.paymentId || payment.id;
    if (!/^[a-f\d]{24}$/i.test(paymentId)) {
      setError("To'lov IDsi noto'g'ri.");
      return;
    }
    Keyboard.dismiss();
    setError("");
    setPendingChange({
      body,
      nextAmount,
      paymentId,
      preview: needsAllocation ? allocationPreview.preview : null,
    });
  }

  async function confirmSave() {
    if (saving || !pendingChange) return;
    const { body, paymentId } = pendingChange;
    setSaving(true);
    try {
      const result = await apiRequest<PaymentEditResponse>(
        `/customers/${customer.mijoz_id}/payments/${paymentId}`,
        {
          method: "PATCH",
          headers: { Authorization: `Bearer ${token}` },
          body: JSON.stringify(body),
        },
      );
      onSaved(result.customer);
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 409)
        scheduleState.reload();
      if (cause instanceof ApiError && cause.status === 409) onConflict();
      if (
        cause instanceof ApiError &&
        cause.data?.code === "DIRECTION_REQUIRED"
      ) {
        setEditAllocation(true);
        setAllocation((current) => ({ ...current, direction: null }));
      }
      allocationPreview.reload();
      setError(
        cause instanceof Error ? cause.message : "To'lov tahrirlanmadi.",
      );
      setPendingChange(null);
    } finally {
      setSaving(false);
    }
  }

  const amountChanged =
    pendingChange !== null && pendingChange.nextAmount !== payment.amount;
  const amountDelta = pendingChange
    ? pendingChange.nextAmount - payment.amount
    : 0;
  const changeWarning =
    amountDelta < 0
      ? "Siz summani kamaytiryapsiz. Bu to'lov va qolgan balansga ta'sir qiladi."
      : amountDelta > 0
        ? "Siz summani oshiryapsiz. Bu to'lov va qolgan balansga ta'sir qiladi."
        : "To'lov ma'lumotlari o'zgaradi. Davom etishni tasdiqlang.";

  return (
    <Modal
      visible
      transparent
      animationType="fade"
      onRequestClose={close}
      onShow={() => amountInputRef.current?.focus()}
    >
      <KeyboardAvoidingView
        style={styles.backdrop}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <BlurTargetView
          ref={blurTargetRef}
          style={styles.modalContent}
          importantForAccessibility={
            pendingChange ? "no-hide-descendants" : "auto"
          }
        >
          {needsAllocation && allocation.mode === "manual" && (
            <View style={[styles.fixedAllocationBalance, { paddingTop: insets.top + 10 }]}>
              <ManualAllocationBalance compact amount={parseMoney(amount) ?? 0} amounts={allocation.amounts} />
            </View>
          )}
          <ScrollView
            style={styles.formScroll}
            contentContainerStyle={styles.scroll}
            keyboardShouldPersistTaps="handled"
          >
            <Pressable
              style={styles.touchArea}
              onPress={close}
              accessible={false}
            >
              <Pressable
                style={styles.card}
                onPress={(event) => event.stopPropagation()}
                accessible={false}
              >
                <Text style={styles.title}>To'lovni tahrirlash</Text>
                <Text style={styles.description}>
                  {formatMoney(payment.amount)} ·{" "}
                  {payment.paymentId || payment.id}
                </Text>
                <Text style={styles.label}>Summa</Text>
                <MoneyInput
                  inputRef={amountInputRef}
                  value={amount}
                  onChangeText={(value) => {
                    setAmount(value);
                    setError("");
                  }}
                  editable={!saving}
                />
                {payment.type !== "initial" && (
                  <>
                    <Pressable
                      disabled={saving}
                      onPress={() => {
                        if (editAllocation)
                          setAllocation({
                            mode:
                              payment.allocationMode === "manual"
                                ? "manual"
                                : "selected_month",
                            month: payment.forMonth ?? "",
                            direction: payment.overflowDirection ?? null,
                            amounts: Object.fromEntries(
                              (payment.allocations ?? []).map((a) => [
                                a.month,
                                String(a.amount),
                              ]),
                            ),
                          });
                        setEditAllocation((v) => !v);
                      }}
                    >
                      <Text style={styles.link}>
                        {editAllocation
                          ? "Taqsimot tanlovini yig'ish"
                          : "Oylar taqsimotini o'zgartirish"}
                      </Text>
                    </Pressable>
                    {needsAllocation ? (
                      <AllocationEditor
                        state={scheduleState}
                        draft={allocation}
                        onChange={(value) => {
                          setAllocation(value);
                          setError("");
                        }}
                        amount={parseMoney(amount) ?? 0}
                        disabled={saving}
                        previewState={allocationPreview}
                      />
                    ) : (
                      <Text style={styles.hint}>
                        {payment.allocationMode === "selected_month"
                          ? "Summa o'zgarsa, tanlangan oy uchun taqsimot qayta tekshiriladi."
                          : "Summa o'zgarsa, yangi to'liq taqsimotni kiriting."}
                      </Text>
                    )}
                  </>
                )}
                <View style={styles.field}>
                  <Text style={styles.label}>
                    Tahrirlash sababi (ixtiyoriy)
                  </Text>
                  <TextInput
                    style={styles.reasonInput}
                    value={reason}
                    onChangeText={setReason}
                    maxLength={500}
                    multiline
                    placeholder="Masalan: summa noto'g'ri kiritilgan"
                    editable={!saving}
                    accessibilityLabel="Tahrirlash sababi"
                  />
                </View>
                <View style={styles.field}>
                  <Pressable
                    onPress={() => {
                      setEditMethod((value) => !value);
                      setError("");
                    }}
                    disabled={saving}
                    accessibilityRole="button"
                  >
                    <Text style={styles.link}>
                      {editMethod
                        ? "Usulni o'zgartirmaslik"
                        : "To'lov usulini o'zgartirish"}
                    </Text>
                  </Pressable>
                  {editMethod && (
                    <>
                      <Text style={styles.hint}>
                        Karta yoki ilova usulini tanlasangiz, karta raqamini
                        qayta tanlang.
                      </Text>
                      {options ? (
                        <PaymentMethodFields
                          options={options}
                          method={method}
                          onMethodChange={setMethod}
                          cardNumber={cardNumber}
                          onCardNumberChange={setCardNumber}
                          provider={provider}
                          onProviderChange={setProvider}
                          providerName={providerName}
                          onProviderNameChange={setProviderName}
                          disabled={saving}
                        />
                      ) : (
                        <Text style={styles.hint}>
                          To'lov usullari yuklanmoqda...
                        </Text>
                      )}
                    </>
                  )}
                </View>
                {!!error && (
                  <Text style={styles.error} accessibilityRole="alert">
                    {error}
                  </Text>
                )}
                <View style={styles.actions}>
                  <Pressable
                    style={styles.cancel}
                    onPress={close}
                    disabled={saving}
                    accessibilityRole="button"
                  >
                    <Text style={styles.cancelText}>Qaytish</Text>
                  </Pressable>
                  <Pressable
                    style={[styles.save, saveDisabled && styles.disabled]}
                    onPress={save}
                    disabled={saveDisabled}
                    accessibilityRole="button"
                  >
                    <Text style={styles.saveText}>
                      {saving
                        ? "Saqlanmoqda..."
                        : allocationPreview.loading
                          ? "Tekshirilmoqda..."
                          : "Saqlash"}
                    </Text>
                  </Pressable>
                </View>
              </Pressable>
            </Pressable>
          </ScrollView>
        </BlurTargetView>
        {!!pendingChange && (
          <View style={styles.confirmOverlay} accessibilityViewIsModal>
            <BlurView
              blurTarget={blurTargetRef}
              blurMethod="dimezisBlurView"
              intensity={75}
              tint="light"
              style={StyleSheet.absoluteFill}
            />
            <View style={styles.confirmScrim} />
            <View style={styles.confirmCard}>
              <View style={styles.warningIcon}>
                <Text style={styles.warningIconText}>!</Text>
              </View>
              <Text style={styles.confirmTitle} accessibilityRole="header">
                Rostdan ham o'zgartirmoqchimisiz?
              </Text>
              {amountChanged && (
                <View style={styles.amountComparison}>
                  <View style={styles.amountRow}>
                    <Text style={styles.amountCaption}>Oldingi summa</Text>
                    <Text style={styles.amountValue}>
                      {formatMoney(payment.amount)}
                    </Text>
                  </View>
                  <View style={styles.amountRow}>
                    <Text style={styles.amountCaption}>Yangi summa</Text>
                    <Text style={styles.newAmountValue}>
                      {formatMoney(pendingChange.nextAmount)}
                    </Text>
                  </View>
                </View>
              )}
              <Text style={styles.confirmWarning}>{changeWarning}</Text>
              {pendingChange.preview && (
                <AllocationSummary
                  state={{
                    preview: pendingChange.preview,
                    loading: false,
                    error: "",
                  }}
                />
              )}
              <View style={styles.confirmActions}>
                <Pressable
                  style={styles.cancel}
                  onPress={() => setPendingChange(null)}
                  disabled={saving}
                  accessibilityRole="button"
                >
                  <Text style={styles.cancelText}>Yo'q</Text>
                </Pressable>
                <Pressable
                  style={[styles.save, saving && styles.disabled]}
                  onPress={() => void confirmSave()}
                  disabled={saving}
                  accessibilityRole="button"
                >
                  <Text style={styles.saveText}>
                    {saving ? "Saqlanmoqda..." : "Ha, saqlash"}
                  </Text>
                </Pressable>
              </View>
            </View>
          </View>
        )}
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: "rgba(23, 37, 54, 0.45)" },
  modalContent: { flex: 1 },
  formScroll: { flex: 1 },
  fixedAllocationBalance: { paddingHorizontal: 20, paddingBottom: 10, backgroundColor: "#FFFFFF" },
  scroll: { flexGrow: 1 },
  touchArea: { flexGrow: 1, justifyContent: "center", padding: 20 },
  card: {
    width: "100%",
    maxWidth: 420,
    alignSelf: "center",
    borderRadius: 18,
    backgroundColor: "#FFFFFF",
    padding: 20,
  },
  title: { color: "#172536", fontSize: 20, fontWeight: "800" },
  description: { color: "#627184", marginTop: 6, marginBottom: 18 },
  label: { color: "#172536", fontSize: 14, fontWeight: "700", marginBottom: 8 },
  field: { marginTop: 18 },
  reasonInput: {
    minHeight: 72,
    borderWidth: 1,
    borderColor: "#D7DFE8",
    borderRadius: 11,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: "#172536",
    textAlignVertical: "top",
  },
  link: {
    color: "#1677D2",
    fontSize: 14,
    fontWeight: "700",
    paddingVertical: 10,
  },
  hint: { color: "#627184", fontSize: 13, lineHeight: 18, marginBottom: 8 },
  error: { color: "#C3333D", fontSize: 14, marginTop: 12 },
  actions: { flexDirection: "row", gap: 10, marginTop: 18 },
  cancel: {
    flex: 1,
    minHeight: 46,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 11,
    backgroundColor: "#EEF1F5",
  },
  cancelText: { color: "#172536", fontWeight: "700" },
  save: {
    flex: 1,
    minHeight: 46,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 11,
    backgroundColor: "#1677D2",
  },
  saveText: { color: "#FFFFFF", fontWeight: "700" },
  disabled: { opacity: 0.6 },
  confirmOverlay: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: "center",
    justifyContent: "center",
    padding: 20,
  },
  confirmScrim: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: "rgba(23, 37, 54, 0.2)",
  },
  confirmCard: {
    width: "100%",
    maxWidth: 360,
    borderRadius: 20,
    backgroundColor: "#FFFFFF",
    padding: 22,
    alignItems: "center",
    shadowColor: "#263A52",
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.18,
    shadowRadius: 24,
    elevation: 12,
  },
  warningIcon: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: "#FFF1D9",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 14,
  },
  warningIconText: { color: "#C77A13", fontSize: 25, fontWeight: "800" },
  confirmTitle: {
    color: "#172536",
    fontSize: 19,
    fontWeight: "800",
    textAlign: "center",
  },
  amountComparison: {
    alignSelf: "stretch",
    backgroundColor: "#F6F8FB",
    borderRadius: 12,
    padding: 14,
    gap: 10,
    marginTop: 18,
  },
  amountRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 10,
  },
  amountCaption: { color: "#627184", fontSize: 13 },
  amountValue: { color: "#172536", fontSize: 14, fontWeight: "700" },
  newAmountValue: { color: "#1677D2", fontSize: 14, fontWeight: "800" },
  confirmWarning: {
    color: "#627184",
    fontSize: 14,
    lineHeight: 20,
    textAlign: "center",
    marginTop: 16,
  },
  confirmActions: {
    width: "100%",
    flexDirection: "row",
    gap: 10,
    marginTop: 22,
  },
});
