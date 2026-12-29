import { BlurTargetView, BlurView } from "expo-blur";
import { randomUUID } from "expo-crypto";
import * as Linking from "expo-linking";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { SymbolView } from "expo-symbols";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  BackHandler,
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
import { useSafeAreaInsets } from "react-native-safe-area-context";
import AllocationEditor, {
  AllocationSummary,
  usePaymentSchedule,
} from "./AllocationEditor";
import { ApiError, apiRequest, getAuthSession, type User } from "./api";
import { assignmentChoices, type AssignmentChoice } from "./assignments";
import AssignmentSelection from "./AssignmentSelection";
import { getCustomerProgress } from "./customerProgress";
import {
  formatDate,
  formatMoney,
  validPaymentMonth,
  type Customer,
  type CustomerPayment,
  type PaymentMethod,
} from "./customers";
import CustomerSchedule from "./CustomerSchedule";
import { getDailyPlans, isObjectId } from "./dailyPlans";
import { SuccessToast } from "./FullScreenLoading";
import LoadingMark from "./LoadingMark";
import ManualAllocationBalance from "./ManualAllocationBalance";
import { formatMoneyWithUnits, parseMoney } from "./money";
import MoneyInput from "./MoneyInput";
import {
  emptyAllocation,
  requireApprovedAllocation,
} from "./paymentAllocation";
import PaymentContext from "./PaymentContext";
import PaymentEditModal from "./PaymentEditModal";
import PaymentMethodFields, { ProviderIcon } from "./PaymentMethodFields";
import {
  fullCardForLast4,
  paymentDetailsError,
  paymentExtraFields,
  usePaymentOptions,
} from "./paymentOptions";
import { formatPhoneNumber } from "./phoneInput";
import { PullRefreshControl } from "./PullRefresh";
import { deleteStoredToken, getStoredToken } from "./session";
import TransferMethodIcon from "./TransferMethodIcon";
import usePaymentPreview from "./usePaymentPreview";

const methods: Record<PaymentMethod, string> = {
  cash: "Naqd",
  transfer: "O'tkazma (eski tur)",
  card: "Bank kartasi",
  payment_app: "To'lov ilovasi",
};
type NamedItem = { id: string; name: string };
type ProductItem = NamedItem & { title?: string };
type DetailNames = {
  region: string;
  group: string;
  product: string;
  users: Record<string, string>;
};
type PaymentAttempt = { path: string; key: string; body: string };
const unavailable = "Ma'lumot topilmadi";
const monthNames = [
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
const paymentStepTitles = [
  "To'lov summasi",
  "Oylarga taqsimlash",
  "To'lov usuli",
  "Tekshirish",
] as const;
const paymentStepLabels = ["Summa", "Taqsimot", "Usul", "Tekshiruv"] as const;
type PaymentStep = 1 | 2 | 3 | 4;

function formatPaymentMonth(value: string) {
  if (!validPaymentMonth(value)) return value;
  const [year, month] = value.split("-").map(Number);
  return `${monthNames[month - 1]} ${year}`;
}

async function resolveDetailNames(
  customer: Customer,
  token: string,
  currentUser: User,
): Promise<DetailNames> {
  const headers = { Authorization: `Bearer ${token}` };
  const [regions, categories, products, users] = await Promise.allSettled([
    apiRequest<{ regions: NamedItem[] }>("/regions", { headers }),
    apiRequest<{ categories: NamedItem[] }>("/product-categories", { headers }),
    apiRequest<{ products: ProductItem[] }>("/products", { headers }),
    apiRequest<{ users: User[] }>("/users", { headers }).catch(
      async (cause) => {
        if (cause instanceof ApiError && cause.status === 403) {
          const result = await getAuthSession({
            headers,
          });
          return { users: [result.user] };
        }
        throw cause;
      },
    ),
  ]);
  for (const result of [regions, categories, products, users]) {
    if (
      result.status === "rejected" &&
      result.reason instanceof ApiError &&
      result.reason.status === 401
    )
      throw result.reason;
  }
  const userNames: Record<string, string> = {};
  if (users.status === "fulfilled") {
    for (const user of users.value.users) {
      const name = user.name.trim() || user.login.trim();
      if (name) userNames[user.id] = name;
    }
  }
  const currentUserName = currentUser.name.trim() || currentUser.login.trim();
  if (currentUserName) userNames[currentUser.id] = currentUserName;
  const categoryList =
    categories.status === "fulfilled" ? categories.value.categories : [];
  const productList =
    products.status === "fulfilled" ? products.value.products : [];
  const product = productList.find((item) => item.id === customer.productId);
  return {
    region:
      regions.status === "fulfilled"
        ? regions.value.regions.find((item) => item.id === customer.regionId)
            ?.name || unavailable
        : unavailable,
    group:
      categoryList.find((item) => item.id === customer.groupId)?.name ||
      unavailable,
    product: product?.name?.trim() || customer.productName,
    users: userNames,
  };
}

export default function CustomerDetailPage({
  paymentsOnly = false,
}: {
  paymentsOnly?: boolean;
}) {
  const insets = useSafeAreaInsets();
  const { mijoz_id, dailyPlanId, assignmentId } = useLocalSearchParams<{
    mijoz_id: string;
    dailyPlanId?: string;
    assignmentId?: string;
  }>();
  const [customer, setCustomer] = useState<Customer | null>(null);
  const [assignmentOptions, setAssignmentOptions] = useState<
    AssignmentChoice[] | null
  >(null);
  const [selectedAssignmentId, setSelectedAssignmentId] = useState("");
  const [detailNames, setDetailNames] = useState<DetailNames | null>(null);
  const [isOrgAdmin, setIsOrgAdmin] = useState(false);
  const [role, setRole] = useState<User["role"] | null>(null);
  const [currentUserId, setCurrentUserId] = useState("");
  const [ownedPlanIds, setOwnedPlanIds] = useState<string[]>([]);
  const [voidRequests, setVoidRequests] = useState<
    Record<string, "pending" | "approved" | "rejected">
  >({});
  const [voidPayment, setVoidPayment] = useState<CustomerPayment | null>(null);
  const [editPayment, setEditPayment] = useState<CustomerPayment | null>(null);
  const voidNeedsApproval = role === "yiguvchi" && !!voidPayment?.dailyPlanId;
  const [voidReason, setVoidReason] = useState("");
  const [voidError, setVoidError] = useState("");
  const [voidSaving, setVoidSaving] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState<PaymentMethod | null>(null);
  const [cardNumber, setCardNumber] = useState("");
  const [provider, setProvider] = useState("");
  const [providerName, setProviderName] = useState("");
  const [paymentToken, setPaymentToken] = useState<string | null>(null);
  const [allocation, setAllocation] = useState(emptyAllocation);
  const scheduleState = usePaymentSchedule(
    paymentToken,
    customer?.mijoz_id,
    customer,
  );
  const paymentOptions = usePaymentOptions(paymentToken);
  const [paymentError, setPaymentError] = useState("");
  const [paymentNotice, setPaymentNotice] = useState("");
  const [paymentSuccess, setPaymentSuccess] = useState<{
    id: number;
    message: string;
  } | null>(null);
  const dismissPaymentSuccess = useCallback(
    (id: number) =>
      setPaymentSuccess((current) => (current?.id === id ? null : current)),
    [],
  );
  const [retryPayment, setRetryPayment] = useState(false);
  const [savingPayment, setSavingPayment] = useState(false);
  const [confirmPaymentOpen, setConfirmPaymentOpen] = useState(false);
  const [selectedCard, setSelectedCard] = useState<string | null>(null);
  const [paymentStep, setPaymentStep] = useState<0 | PaymentStep>(0);
  const [furthestPaymentStep, setFurthestPaymentStep] =
    useState<PaymentStep>(1);
  const allocationPreview = usePaymentPreview(
    paymentToken,
    customer?.mijoz_id,
    allocation,
    parseMoney(amount) ?? 0,
    paymentsOnly &&
      paymentStep >= 2 &&
      !!scheduleState.schedule &&
      !scheduleState.loading,
    scheduleState.schedule,
  );
  const paymentActionDisabled =
    savingPayment ||
    (paymentStep === 0 && loading) ||
    (paymentStep >= 2 &&
      !retryPayment &&
      (!allocationPreview.preview?.canSubmit ||
        allocationPreview.preview.requiresDirection ||
        allocationPreview.loading));
  const scrollRef = useRef<ScrollView>(null);
  const scheduleSectionY = useRef<number | null>(null);
  const paymentBlurTargetRef = useRef<View | null>(null);
  const voidReasonInputRef = useRef<TextInput>(null);
  const paymentAttempt = useRef<PaymentAttempt | null>(null);
  const paymentRequestInFlight = useRef(false);
  const loadVersion = useRef(0);
  const activePayments =
    customer?.payments.filter((payment) => payment.status !== "voided")
      .length ?? 0;
  const remainingPurchaseAmount = customer
    ? Math.max(0, customer.totalPrice - customer.totalPaid)
    : 0;
  const monthlyPayment =
    customer &&
    customer.termMonths > 0 &&
    customer.totalPrice > customer.downPayment
      ? Math.ceil(
          (customer.totalPrice - customer.downPayment) / customer.termMonths,
        )
      : null;
  const paymentDifference =
    amount && monthlyPayment !== null ? Number(amount) - monthlyPayment : null;
  useEffect(() => {
    scrollRef.current?.scrollTo({ y: 0, animated: false });
  }, [paymentStep]);

  useEffect(() => {
    if (!confirmPaymentOpen) return;
    const subscription = BackHandler.addEventListener(
      "hardwareBackPress",
      () => {
        setConfirmPaymentOpen(false);
        return true;
      },
    );
    return () => subscription.remove();
  }, [confirmPaymentOpen]);

  useEffect(() => {
    if (!selectedCard) return;
    const subscription = BackHandler.addEventListener(
      "hardwareBackPress",
      () => {
        setSelectedCard(null);
        return true;
      },
    );
    return () => subscription.remove();
  }, [selectedCard]);

  function goToPaymentStep(target: PaymentStep) {
    if (
      savingPayment ||
      retryPayment ||
      target > furthestPaymentStep ||
      target === paymentStep
    )
      return;
    Keyboard.dismiss();
    setPaymentError("");
    setPaymentStep(target);
  }

  function nextPaymentStep() {
    if (paymentRequestInFlight.current) return;
    setPaymentError("");
    if (paymentStep === 0) {
      setAllocation(emptyAllocation());
      setPaymentNotice("");
      setFurthestPaymentStep(1);
      setPaymentStep(1);
      return;
    }
    if (paymentStep === 1) {
      const paymentAmount = parseMoney(amount);
      if (
        !customer ||
        paymentAmount === null ||
        paymentAmount <= 0 ||
        paymentAmount > customer.remainingBalance
      ) {
        setPaymentError(
          "To'lov summasi 0 dan katta va qolgan qarzdan oshmasligi kerak.",
        );
        return;
      }
      Keyboard.dismiss();
      setFurthestPaymentStep((current) => Math.max(current, 2) as PaymentStep);
      setPaymentStep(2);
      return;
    }
    if (paymentStep >= 2 && !retryPayment) {
      try {
        requireApprovedAllocation(allocationPreview);
      } catch (e) {
        setPaymentError(
          e instanceof Error ? e.message : "Taqsimotni tekshiring.",
        );
        return;
      }
    }
    if (paymentStep === 2) {
      Keyboard.dismiss();
      setFurthestPaymentStep((current) => Math.max(current, 3) as PaymentStep);
      setPaymentStep(3);
      return;
    }
    if (paymentStep === 3) {
      const detailsError = paymentDetailsError(
        method,
        cardNumber,
        provider,
        providerName,
        paymentOptions.options,
      );
      if (detailsError) {
        setPaymentError(detailsError);
        return;
      }
      Keyboard.dismiss();
      setFurthestPaymentStep(4);
      setPaymentStep(4);
      return;
    }
    if (savingPayment) return;
    Keyboard.dismiss();
    setConfirmPaymentOpen(true);
  }

  const load = useCallback(async () => {
    const version = ++loadVersion.current;
    if (
      !mijoz_id ||
      !/^[1-9]\d*$/.test(mijoz_id) ||
      !Number.isSafeInteger(Number(mijoz_id))
    ) {
      setCustomer(null);
      setDetailNames(null);
      setError("Mijoz raqami noto'g'ri.");
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    setCustomer((current) =>
      current?.mijoz_id === Number(mijoz_id) ? current : null,
    );
    setDetailNames(null);
    try {
      const token = await getStoredToken();
      if (!token) {
        router.replace("/");
        return;
      }
      setPaymentToken(token);
      const headers = { Authorization: `Bearer ${token}` };
      const [result, session] = await Promise.all([
        apiRequest<{ customer: Customer }>(`/customers/${mijoz_id}`, {
          headers,
        }),
        getAuthSession({ headers }),
      ]);
      if (version !== loadVersion.current) return;
      setIsOrgAdmin(session.user.role === "org_admin");
      setRole(session.user.role);
      setCurrentUserId(session.user.id);
      setCustomer(result.customer);
      if (paymentsOnly && session.user.role === "yiguvchi") {
        const ownPlans = await getDailyPlans(
          token,
          `?regionId=${encodeURIComponent(result.customer.regionId)}`,
        );
        if (version !== loadVersion.current) return;
        const owned = ownPlans.plans.map((item) => item.id);
        setOwnedPlanIds(owned);
        const entries = await Promise.all(
          result.customer.payments
            .filter(
              (payment) =>
                payment.dailyPlanId &&
                (payment.receivedBy === session.user.id ||
                  owned.includes(payment.dailyPlanId)),
            )
            .map(async (payment) => {
              const paymentId = payment.paymentId || payment.id;
              const response = await apiRequest<{
                requests: { status: "pending" | "approved" | "rejected" }[];
              }>(`/payments/${encodeURIComponent(paymentId)}/void-requests`, {
                headers,
              }).catch(() => null);
              return [paymentId, response?.requests[0]?.status] as const;
            }),
        );
        if (version !== loadVersion.current) return;
        setVoidRequests(
          Object.fromEntries(
            entries.filter(
              (
                item,
              ): item is readonly [
                string,
                "pending" | "approved" | "rejected",
              ] => !!item[1],
            ),
          ),
        );
      }
      setPaymentNotice("");
      setLoading(false);
      const names = await resolveDetailNames(
        result.customer,
        token,
        session.user,
      );
      if (version === loadVersion.current) setDetailNames(names);
    } catch (cause) {
      if (version !== loadVersion.current) return;
      if (cause instanceof ApiError && cause.status === 401) {
        await deleteStoredToken();
        router.replace("/");
      } else {
        if (cause instanceof ApiError && cause.status === 404)
          setCustomer(null);
        setError(
          cause instanceof ApiError && cause.status === 404
            ? "Mijoz topilmadi. Raqamni tekshiring."
            : cause instanceof Error
              ? cause.message
              : "Mijoz ma'lumotlari yuklanmadi.",
        );
      }
    } finally {
      if (version === loadVersion.current) setLoading(false);
    }
  }, [mijoz_id, paymentsOnly]);

  useFocusEffect(
    useCallback(() => {
      const timer = setTimeout(() => {
        void load();
      }, 0);
      return () => {
        clearTimeout(timer);
        loadVersion.current += 1;
      };
    }, [load]),
  );

  async function addPayment() {
    if (paymentRequestInFlight.current) return;
    if (!customer || !mijoz_id || !/^[1-9]\d*$/.test(mijoz_id)) return;
    const paymentPath = assignmentId
      ? `/assignments/${encodeURIComponent(assignmentId)}/customers/${mijoz_id}/payments`
      : dailyPlanId
        ? `/daily-plans/${encodeURIComponent(dailyPlanId)}/customers/${mijoz_id}/payments`
        : `/customers/${mijoz_id}/payments`;
    const pending =
      paymentAttempt.current?.path === paymentPath
        ? paymentAttempt.current
        : null;
    if (dailyPlanId && !isObjectId(dailyPlanId)) {
      setPaymentError("Reja IDsi noto'g'ri.");
      return;
    }
    let body = pending?.body;
    if (!pending) {
      const paymentAmount = parseMoney(amount);
      if (
        paymentAmount === null ||
        paymentAmount <= 0 ||
        paymentAmount > customer.remainingBalance
      ) {
        setPaymentError(
          "To'lov summasi 0 dan katta va qolgan qarzdan oshmasligi kerak.",
        );
        return;
      }
      const detailsError = paymentDetailsError(
        method,
        cardNumber,
        provider,
        providerName,
        paymentOptions.options,
      );
      if (detailsError) {
        setPaymentError(detailsError);
        return;
      }
      let allocationPayload;
      try {
        allocationPayload = requireApprovedAllocation(allocationPreview);
      } catch (e) {
        setPaymentError(
          e instanceof Error ? e.message : "Taqsimotni tekshiring.",
        );
        return;
      }
      body = JSON.stringify({
        method,
        ...allocationPayload,
        ...(!assignmentId && selectedAssignmentId
          ? { assignmentId: selectedAssignmentId }
          : {}),
        ...paymentExtraFields(method!, cardNumber, provider, providerName),
      });
    }
    paymentRequestInFlight.current = true;
    setSavingPayment(true);
    setPaymentError("");
    try {
      const token = await getStoredToken();
      if (!token) {
        router.replace("/");
        return;
      }
      const attempt = pending ?? {
        path: paymentPath,
        key: randomUUID(),
        body: body!,
      };
      paymentAttempt.current = attempt;
      const result = await apiRequest<{
        paymentId: string;
        payment: CustomerPayment;
        customer: Customer;
      }>(paymentPath, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Idempotency-Key": attempt.key,
        },
        body: attempt.body,
      });
      paymentAttempt.current = null;
      setPaymentSuccess({
        id: Date.now(),
        message: `To'lov qabul qilindi\n${formatMoney(result.payment.amount)}`,
      });
      setRetryPayment(false);
      setAmount("");
      setMethod(null);
      setCardNumber("");
      setProvider("");
      setProviderName("");
      setPaymentStep(0);
      setFurthestPaymentStep(1);
      setCustomer(result.customer);
      setSelectedAssignmentId("");
      setAllocation(emptyAllocation());
      setPaymentNotice(
        result.payment.assignmentWarning
          ? "Yopilgan reja sahifasidan to'lov qabul qilindi. Pul oddiy tushumga yozildi."
          : result.payment.assignmentId
            ? "To'lov boshliq belgilagan rejaga biriktirildi."
            : result.payment.dailyPlanId
              ? "To'lov saqlandi va mos kunlik rejangizga biriktirildi."
              : "To'lov rejasiz saqlandi.",
      );
      try {
        const latest = await apiRequest<{ customer: Customer }>(
          `/customers/${mijoz_id}`,
          {
            headers: { Authorization: `Bearer ${token}` },
          },
        );
        setCustomer(latest.customer);
      } catch {
        setPaymentNotice(
          "To'lov saqlandi. Eng so'nggi balansni ko'rish uchun ma'lumotlarni yangilang.",
        );
      }
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 409)
        scheduleState.reload();
      const choices = assignmentChoices(cause);
      if (choices) {
        paymentAttempt.current = null;
        setRetryPayment(false);
        setAssignmentOptions(choices);
        return;
      }
      if (cause instanceof ApiError && cause.status === 401) {
        await deleteStoredToken();
        router.replace("/");
      } else {
        const uncertain = !(cause instanceof ApiError) || cause.status >= 500;
        setRetryPayment(uncertain);
        if (!uncertain) paymentAttempt.current = null;
        setPaymentError(
          uncertain
            ? "To'lov natijasi noma'lum. Xuddi shu to'lovni xavfsiz qayta yuboring."
            : cause instanceof Error
              ? cause.message
              : "To'lov saqlanmadi.",
        );
        if (cause instanceof ApiError && cause.status === 409) {
          setPaymentStep(2);
          setFurthestPaymentStep(2);
          if (cause.data?.code === "DIRECTION_REQUIRED")
            setAllocation((current) => ({ ...current, direction: null }));
          allocationPreview.reload();
          const token = await getStoredToken();
          if (token) {
            const latest = await apiRequest<{ customer: Customer }>(
              `/customers/${mijoz_id}`,
              {
                headers: { Authorization: `Bearer ${token}` },
              },
            ).catch(() => null);
            if (latest) setCustomer(latest.customer);
          }
        }
      }
    } finally {
      paymentRequestInFlight.current = false;
      setSavingPayment(false);
    }
  }

  function closeVoid() {
    if (voidSaving) return;
    Keyboard.dismiss();
    setVoidPayment(null);
    setVoidReason("");
    setVoidError("");
  }

  async function openCustomerLocation(latitude: number, longitude: number) {
    const point = `${longitude},${latitude}`;
    const webUrl = `https://yandex.ru/maps/?pt=${point}&z=17&l=map`;
    try {
      if (Platform.OS !== "web") {
        try {
          await Linking.openURL(
            `yandexmaps://maps.yandex.ru/?pt=${point}&z=17`,
          );
          return;
        } catch {
          // The app is unavailable; open the same point in Yandex Maps on the web.
        }
      }
      await Linking.openURL(webUrl);
    } catch {
      setError("Yandex Maps ochilmadi. Qayta urinib ko'ring.");
    }
  }

  async function confirmVoid() {
    const reason = voidReason.trim();
    if (!voidPayment || !customer || !mijoz_id || voidSaving) return;
    if (reason.length < 1 || reason.length > 500) {
      setVoidError("Sabab 1–500 belgidan iborat bo'lishi kerak.");
      return;
    }
    const paymentId = voidPayment.paymentId || voidPayment.id;
    if (!paymentId) {
      setVoidError("To'lov IDsi topilmadi.");
      return;
    }
    setVoidSaving(true);
    setVoidError("");
    try {
      const token = await getStoredToken();
      if (!token) {
        router.replace("/");
        return;
      }
      if (voidNeedsApproval) {
        await apiRequest(
          `/payments/${encodeURIComponent(paymentId)}/void-requests`,
          {
            method: "POST",
            headers: { Authorization: `Bearer ${token}` },
            body: JSON.stringify({ reason }),
          },
        );
        setVoidRequests((current) => ({ ...current, [paymentId]: "pending" }));
        setPaymentNotice("Bekor qilish so'rovi adminga yuborildi.");
      } else {
        const result = await apiRequest<{
          payment: CustomerPayment;
          customer: Customer;
        }>(
          `/customers/${mijoz_id}/payments/${encodeURIComponent(paymentId)}/void`,
          {
            method: "POST",
            headers: { Authorization: `Bearer ${token}` },
            body: JSON.stringify({ reason }),
          },
        );
        setCustomer(result.customer);
      }
      setVoidPayment(null);
      setVoidReason("");
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 401) {
        await deleteStoredToken();
        router.replace("/");
      } else {
        setVoidError(
          cause instanceof Error ? cause.message : "To'lov bekor qilinmadi.",
        );
        if (cause instanceof ApiError && cause.status === 409) {
          // Keep the dialog open so the server's rejection remains visible.
          const refreshed = await apiRequest<{ customer: Customer }>(
            `/customers/${mijoz_id}`,
            { headers: { Authorization: `Bearer ${await getStoredToken()}` } },
          ).catch(() => null);
          if (refreshed) setCustomer(refreshed.customer);
        }
      }
    } finally {
      setVoidSaving(false);
    }
  }

  const locationPoint =
    customer &&
    customer.lat !== null &&
    customer.long !== null &&
    Number.isFinite(customer.lat) &&
    Number.isFinite(customer.long) &&
    Math.abs(customer.lat) <= 90 &&
    Math.abs(customer.long) <= 180
      ? { latitude: customer.lat, longitude: customer.long }
      : null;

  return (
    <View style={styles.screen}>
      <AssignmentSelection
        choices={assignmentOptions}
        onClose={() => setAssignmentOptions(null)}
        onSelect={(value) => {
          setSelectedAssignmentId(value);
          setAssignmentOptions(null);
          setPaymentError("Reja tanlandi. To'lovni qayta tasdiqlang.");
        }}
      />
      <BlurTargetView
        ref={paymentBlurTargetRef}
        style={styles.screen}
        importantForAccessibility={
          confirmPaymentOpen || selectedCard ? "no-hide-descendants" : "auto"
        }
      >
        <View style={[styles.topBar, { paddingTop: insets.top + 8 }]}>
          <Pressable
            onPress={() => {
              if (savingPayment || retryPayment) return;
              setPaymentError("");
              if (paymentStep > 1)
                goToPaymentStep((paymentStep - 1) as PaymentStep);
              else if (paymentStep === 1) {
                Keyboard.dismiss();
                setPaymentStep(0);
              } else router.back();
            }}
            style={styles.back}
            accessibilityRole="button"
            disabled={savingPayment || retryPayment}
          >
            <Text style={[styles.link, retryPayment && styles.disabled]}>
              {paymentStep > 0
                ? "‹ Orqaga"
                : paymentsOnly
                  ? "‹ Mijozga qaytish"
                  : "‹ Mijozlarga qaytish"}
            </Text>
          </Pressable>
          {paymentStep === 0 && (
            <Pressable
              style={[styles.headerRefresh, loading && styles.disabled]}
              onPress={() =>
                void Promise.all([load(), paymentOptions.reload()])
              }
              accessibilityRole="button"
              accessibilityLabel="Ma'lumotlarni yangilash"
              accessibilityState={{ disabled: loading }}
              disabled={loading}
            >
              <Text style={styles.headerRefreshIcon}>↻</Text>
            </Pressable>
          )}
        </View>
        {paymentsOnly && customer && !loading && paymentStep === 2 && allocation.mode === "manual" && (
          <View style={styles.fixedAllocationBalance}>
            <ManualAllocationBalance compact amount={parseMoney(amount) ?? 0} amounts={allocation.amounts} />
          </View>
        )}
        <ScrollView
          ref={scrollRef}
          style={styles.screen}
          contentContainerStyle={styles.content}
          refreshControl={
            paymentStep === 0 ? (
              <PullRefreshControl
                refreshing={loading || paymentOptions.loading}
                onRefresh={() => {
                  void Promise.all([load(), paymentOptions.reload()]);
                }}
              />
            ) : undefined
          }
        >
          <View style={styles.titleRow}>
            <Text style={styles.title}>
              {paymentStep > 0
                ? "To'lov kiritish"
                : paymentsOnly
                  ? "To'lovlar"
                  : "Mijoz ma'lumotlari"}
            </Text>
            {!paymentsOnly && paymentStep === 0 && locationPoint && (
              <Pressable
                style={styles.titleLocationButton}
                onPress={() =>
                  void openCustomerLocation(
                    locationPoint.latitude,
                    locationPoint.longitude,
                  )
                }
                accessibilityRole="button"
                accessibilityLabel="Mijoz joylashuvini Yandex Mapsda ochish"
              >
                <SymbolView
                  name={{
                    ios: "mappin.and.ellipse",
                    android: "location_on",
                    web: "location_on",
                  }}
                  size={23}
                  tintColor="#1677D2"
                />
              </Pressable>
            )}
          </View>
          {customer && !paymentsOnly && paymentStep === 0 && (
            <Pressable
              style={styles.scheduleJump}
              onPress={() => {
                if (scheduleSectionY.current === null) return;
                scrollRef.current?.scrollTo({
                  y: Math.max(0, scheduleSectionY.current - 12),
                  animated: true,
                });
              }}
              accessibilityRole="button"
              accessibilityLabel="Oyma-oy to'lov jadvalini ko'rish"
            >
              <Text style={styles.scheduleJumpText}>
                To'lov jadvalini ko'rish
              </Text>
              <Text style={styles.scheduleJumpIcon}>↓</Text>
            </Pressable>
          )}
          {customer && !loading && paymentStep > 0 && (
            <>
              <Text style={styles.stepSubtitle}>
                {paymentStep}/{paymentStepTitles.length} ·{" "}
                {paymentStepTitles[paymentStep - 1]}
              </Text>
              <View style={styles.progress}>
                {paymentStepTitles.map((title, index) => {
                  const step = (index + 1) as PaymentStep;
                  const visited = step <= furthestPaymentStep;
                  return (
                    <Pressable
                      key={title}
                      onPress={() => goToPaymentStep(step)}
                      disabled={
                        !visited ||
                        step === paymentStep ||
                        savingPayment ||
                        retryPayment
                      }
                      accessibilityRole="button"
                      accessibilityLabel={`${step}-qadam: ${title}`}
                      accessibilityState={{
                        selected: step === paymentStep,
                        disabled:
                          !visited ||
                          step === paymentStep ||
                          savingPayment ||
                          retryPayment,
                      }}
                      style={[
                        styles.progressSegment,
                        step < paymentStep && styles.progressSegmentCompleted,
                        step > paymentStep &&
                          visited &&
                          styles.progressSegmentVisitedNext,
                        step === paymentStep && styles.progressSegmentCurrent,
                      ]}
                    >
                      <Text
                        style={[
                          styles.progressNumber,
                          step < paymentStep && styles.progressTextCompleted,
                          step > paymentStep &&
                            visited &&
                            styles.progressTextVisitedNext,
                          step === paymentStep && styles.progressTextCurrent,
                        ]}
                      >
                        {step}
                      </Text>
                      <Text
                        style={[
                          styles.progressLabel,
                          step < paymentStep && styles.progressTextCompleted,
                          step > paymentStep &&
                            visited &&
                            styles.progressTextVisitedNext,
                          step === paymentStep && styles.progressTextCurrent,
                        ]}
                        numberOfLines={1}
                      >
                        {paymentStepLabels[index]}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </>
          )}
          {loading && !customer && (
            <View style={styles.loading}>
              <LoadingMark size={72} />
              <Text style={styles.muted}>Yuklanmoqda...</Text>
            </View>
          )}
          {!!error && (
            <View style={styles.card}>
              <Text style={styles.error} accessibilityRole="alert">
                {error}
              </Text>
              <Pressable onPress={() => void load()} accessibilityRole="button">
                <Text style={styles.link}>Qayta yuklash</Text>
              </Pressable>
            </View>
          )}
          {!!paymentNotice && paymentStep === 0 && (
            <View style={styles.card}>
              <Text style={styles.muted}>{paymentNotice}</Text>
            </View>
          )}
          {paymentsOnly && !!dailyPlanId && (
            <View style={styles.card}>
              <Text style={styles.sectionTitle}>Kunlik reja orqali to'lov</Text>
              <Text style={styles.muted}>
                To'lov sizning bugungi ochiq rejangizga avtomatik biriktiriladi.
                Mos reja bo'lmasa, rejasiz saqlanadi.
              </Text>
            </View>
          )}
          {customer && (
            <>
              {paymentStep === 0 && (
                <>
                  {!paymentsOnly && (
                    <>
                      <View style={styles.card}>
                        <View style={styles.headingRow}>
                          <Text style={styles.name}>{customer.name}</Text>
                          <Text
                            style={[
                              styles.badge,
                              customer.remainingBalance <= 0 &&
                                styles.badgePaid,
                            ]}
                          >
                            {customer.remainingBalance > 0
                              ? "Qarzi bor"
                              : "To'langan"}
                          </Text>
                        </View>
                        <Text style={styles.customerId}>
                          Mijoz #{customer.mijoz_id}
                        </Text>
                        <BalancePanel customer={customer} />
                        <CustomerSchedule customer={customer} />
                        <View style={styles.quickActions}>
                          <Pressable
                            style={[
                              styles.quickAction,
                              styles.quickActionPrimary,
                            ]}
                            onPress={() =>
                              void Linking.openURL(
                                `tel:${customer.phoneNumber.replace(/[^\d+]/g, "")}`,
                              ).catch(() =>
                                setError("Telefon ilovasini ochib bo'lmadi."),
                              )
                            }
                            accessibilityRole="button"
                            accessibilityLabel={`${customer.name}ga qo'ng'iroq qilish`}
                          >
                            <Text style={styles.quickActionPrimaryText}>
                              Telefon qilish
                            </Text>
                          </Pressable>
                          <Pressable
                            style={styles.quickAction}
                            onPress={() =>
                              router.push({
                                pathname: "/customers/contacts",
                                params: { mijoz_id },
                              })
                            }
                            accessibilityRole="button"
                          >
                            <Text style={styles.quickActionText}>
                              Gaplashish tarixi
                            </Text>
                          </Pressable>
                          <Pressable
                            style={styles.quickAction}
                            onPress={() =>
                              router.push({
                                pathname: "/customers/edit",
                                params: { mijoz_id },
                              })
                            }
                            accessibilityRole="button"
                          >
                            <Text style={styles.quickActionText}>
                              Tahrirlash
                            </Text>
                          </Pressable>
                        </View>
                        <Row
                          label="Asosiy telefon"
                          value={customer.phoneNumber}
                        />
                        {!!customer.addPhoneNumber && (
                          <Row
                            label="Qo'shimcha telefon"
                            value={customer.addPhoneNumber}
                          />
                        )}
                        <Row
                          label="Yaratilgan sana"
                          value={formatDate(customer.createdAt)}
                        />
                        {!!customer.address && (
                          <Row label="Manzil" value={customer.address} />
                        )}
                      </View>
                      <View style={styles.card}>
                        <Text style={styles.sectionTitle}>Savdo va nasiya</Text>
                        <Row
                          label="Mahsulot"
                          value={detailNames?.product || customer.productName}
                        />
                        <Row
                          label="Umumiy narx"
                          value={formatMoney(customer.totalPrice)}
                          words={formatMoneyWithUnits(
                            customer.totalPrice,
                            true,
                          )}
                        />
                        <Row
                          label="Boshlang'ich to'lov"
                          value={formatMoney(customer.downPayment)}
                          words={formatMoneyWithUnits(
                            customer.downPayment,
                            true,
                          )}
                        />
                        <Row
                          label="Jami to'langan"
                          value={formatMoney(customer.totalPaid)}
                          words={formatMoneyWithUnits(customer.totalPaid, true)}
                        />
                        <Row
                          label="Qolgan qarz"
                          value={formatMoney(customer.remainingBalance)}
                          words={formatMoneyWithUnits(
                            customer.remainingBalance,
                            true,
                          )}
                          emphasized
                        />
                        <Row
                          label="Nasiya muddati"
                          value={`${customer.termMonths} oy`}
                        />
                        {!!customer.description && (
                          <Row label="Izoh" value={customer.description} />
                        )}
                      </View>
                      <View style={styles.card}>
                        <Text style={styles.sectionTitle}>
                          Hudud va ma'lumotlar
                        </Text>
                        <Row
                          label="Hudud"
                          value={detailNames?.region || unavailable}
                        />
                        {locationPoint && (
                          <Pressable
                            style={styles.row}
                            onPress={() =>
                              void openCustomerLocation(
                                locationPoint.latitude,
                                locationPoint.longitude,
                              )
                            }
                            accessibilityRole="button"
                            accessibilityLabel="Mijoz manzilini Yandex Mapsda ochish"
                          >
                            <Text style={styles.rowLabel}>Mijoz manzili</Text>
                            <View style={styles.locationValue}>
                              <Text style={styles.locationLink}>
                                Yandex'da ochish
                              </Text>
                              <Text
                                style={styles.locationIcon}
                                accessibilityElementsHidden
                                importantForAccessibility="no"
                              >
                                📍
                              </Text>
                            </View>
                          </Pressable>
                        )}
                        {!!customer.groupId && (
                          <Row
                            label="Guruh"
                            value={detailNames?.group || unavailable}
                          />
                        )}
                        <Row
                          label="Sotgan odam"
                          value={
                            customer.createdByName?.trim() ||
                            detailNames?.users[customer.createdBy] ||
                            "Xodim nomi topilmadi"
                          }
                        />
                        <Row
                          label="Mas'ul xodim"
                          value={
                            customer.assignedTo
                              ? detailNames?.users[customer.assignedTo] ||
                                "Xodim nomi topilmadi"
                              : "Biriktirilmagan"
                          }
                        />
                      </View>
                      <View
                        onLayout={(event) => {
                          scheduleSectionY.current = event.nativeEvent.layout.y;
                        }}
                      >
                        <AllocationEditor state={scheduleState} />
                      </View>
                    </>
                  )}
                  {paymentsOnly && (
                    <>
                      <View style={styles.card}>
                        <Text style={styles.name}>{customer.name}</Text>
                        <Text style={styles.customerId}>
                          Mijoz #{customer.mijoz_id}
                        </Text>
                        <BalancePanel customer={customer} />
                        <CustomerSchedule customer={customer} />
                        <AllocationEditor state={scheduleState} />
                      </View>
                      <View style={styles.paymentSection}>
                        <Text style={styles.sectionTitle}>
                          To'lovlar ({activePayments})
                        </Text>
                        {customer.payments.length > activePayments && (
                          <Text style={styles.muted}>
                            Bekor qilingan:{" "}
                            {customer.payments.length - activePayments}
                          </Text>
                        )}
                        {customer.payments.length === 0 && (
                          <View style={styles.card}>
                            <Text style={styles.muted}>To'lovlar yo'q.</Text>
                          </View>
                        )}
                        {customer.payments.map((payment, index) => (
                          <View key={payment.paymentId || payment.id}>
                            {index > 0 && (
                              <View style={styles.paymentDivider} />
                            )}
                            <Pressable
                              onPress={() =>
                                router.push({
                                  pathname: "/customers/payment-detail",
                                  params: {
                                    mijoz_id: String(customer.mijoz_id),
                                    paymentId: payment.paymentId || payment.id,
                                  },
                                })
                              }
                              accessibilityRole="button"
                              accessibilityLabel={`${formatMoney(payment.amount)} to'lov tafsilotlarini ko'rish`}
                              style={[
                                styles.card,
                                styles.paymentCard,
                                payment.status === "voided" &&
                                  styles.voidedPayment,
                              ]}
                            >
                              <View style={styles.headingRow}>
                                <View style={styles.paymentAmountGroup}>
                                  <Text
                                    style={[
                                      styles.paymentAmount,
                                      payment.status === "voided" &&
                                        styles.voidedAmount,
                                    ]}
                                  >
                                    {formatMoney(payment.amount)}
                                  </Text>
                                  <Text style={styles.paymentWords}>
                                    {formatMoneyWithUnits(payment.amount, true)}
                                  </Text>
                                </View>
                                <View style={styles.paymentHeaderActions}>
                                  <Text
                                    style={[
                                      styles.paymentStatus,
                                      payment.status === "voided"
                                        ? styles.statusVoided
                                        : styles.statusActive,
                                    ]}
                                  >
                                    {payment.status === "voided"
                                      ? "Bekor qilingan"
                                      : "Faol"}
                                  </Text>
                                  <View style={styles.paymentViewIcon}>
                                    <SymbolView
                                      name={{
                                        ios: "eye",
                                        android: "visibility",
                                        web: "visibility",
                                      }}
                                      size={18}
                                      tintColor="#1677D2"
                                    />
                                  </View>
                                </View>
                              </View>
                              {payment.status === "active" &&
                                payment.remainingBalanceAfter !== null &&
                                payment.remainingBalanceAfter !== undefined && (
                                  <Row
                                    label="To'lovdan keyin qolgan qarz"
                                    value={formatMoney(
                                      payment.remainingBalanceAfter,
                                    )}
                                  />
                                )}
                              <Row
                                label="Turi"
                                value={
                                  payment.type === "initial"
                                    ? "Boshlang'ich"
                                    : "Keyingi to'lov"
                                }
                              />
                              <Row
                                label="Usul"
                                value={
                                  payment.method === "payment_app"
                                    ? "O'tkazma"
                                    : paymentOptions.options?.methods.find(
                                        (item) => item.id === payment.method,
                                      )?.label || methods[payment.method]
                                }
                              />
                              {!!payment.cardLast4 && (
                                <View style={styles.row}>
                                  <Text style={styles.rowLabel}>Karta</Text>
                                  <View style={styles.rowValueGroup}>
                                    {fullCardForLast4(payment.cardLast4) ? (
                                      <Pressable
                                        onPress={(event) => {
                                          event.stopPropagation();
                                          setSelectedCard(
                                            fullCardForLast4(
                                              payment.cardLast4 ?? "",
                                            ),
                                          );
                                        }}
                                        accessibilityRole="button"
                                        accessibilityLabel={`Oxiri ${payment.cardLast4} bo'lgan kartani to'liq ko'rish`}
                                      >
                                        <Text
                                          style={[
                                            styles.rowValue,
                                            styles.cardNumberLink,
                                          ]}
                                        >
                                          •••• {payment.cardLast4}
                                        </Text>
                                      </Pressable>
                                    ) : (
                                      <Text style={styles.rowValue}>
                                        •••• {payment.cardLast4}
                                      </Text>
                                    )}
                                  </View>
                                </View>
                              )}
                              {!!payment.provider && (
                                <Row
                                  label="Ilova"
                                  value={
                                    payment.providerName ||
                                    paymentOptions.options?.providers.find(
                                      (item) => item.id === payment.provider,
                                    )?.label ||
                                    payment.provider
                                  }
                                />
                              )}
                              {!!payment.forMonth && (
                                <Row
                                  label={
                                    payment.allocationMode === "selected_month"
                                      ? "Tanlangan boshlang'ich oy"
                                      : "Avval belgilangan oy"
                                  }
                                  value={formatPaymentMonth(payment.forMonth)}
                                />
                              )}
                              <Row
                                label="Qabul qilingan sana"
                                value={formatDate(payment.paidAt)}
                              />
                              <Row
                                label="Qabul qilgan"
                                value={
                                  payment.receivedByName?.trim() ||
                                  detailNames?.users[payment.receivedBy] ||
                                  "Xodim nomi topilmadi"
                                }
                              />
                              {!!voidRequests[
                                payment.paymentId || payment.id
                              ] && (
                                <Row
                                  label="Bekor qilish so'rovi"
                                  value={
                                    {
                                      pending: "Ko'rib chiqilmoqda",
                                      approved: "Tasdiqlangan",
                                      rejected: "Rad etilgan",
                                    }[
                                      voidRequests[
                                        payment.paymentId || payment.id
                                      ]
                                    ]
                                  }
                                />
                              )}
                              <PaymentContext payment={payment} />
                              {payment.status === "voided" ? (
                                <>
                                  {!!payment.voidedAt && (
                                    <Row
                                      label="Bekor qilingan sana"
                                      value={formatDate(payment.voidedAt)}
                                    />
                                  )}
                                  {!!payment.voidedBy && (
                                    <Row
                                      label="Bekor qilgan"
                                      value={
                                        payment.voidedByName ||
                                        detailNames?.users[payment.voidedBy] ||
                                        "Admin nomi topilmadi"
                                      }
                                    />
                                  )}
                                  {!!payment.voidReason && (
                                    <Row
                                      label="Sabab"
                                      value={payment.voidReason}
                                    />
                                  )}
                                </>
                              ) : (
                                <>
                                  {role !== "org_admin" &&
                                    role !== "super_admin" &&
                                    payment.receivedBy !== currentUserId && (
                                      <Text
                                        style={styles.editBlockedMessage}
                                        accessibilityRole="alert"
                                      >
                                        To'lovni siz qilmagansiz, tahrirlay
                                        olmaysiz.
                                      </Text>
                                    )}
                                  <View style={styles.paymentActions}>
                                    {(role === "org_admin" ||
                                      (role !== "super_admin" &&
                                        payment.receivedBy ===
                                          currentUserId)) && (
                                      <Pressable
                                        style={styles.editPaymentButton}
                                        onPress={(event) => {
                                          event.stopPropagation();
                                          setEditPayment(payment);
                                        }}
                                        accessibilityRole="button"
                                      >
                                        <Text style={styles.editPaymentText}>
                                          To'lovni tahrirlash
                                        </Text>
                                      </Pressable>
                                    )}
                                    {(role === "org_admin" ||
                                      role === "super_admin" ||
                                      (role === "yiguvchi" &&
                                        !!payment.dailyPlanId &&
                                        (payment.receivedBy === currentUserId ||
                                          ownedPlanIds.includes(
                                            payment.dailyPlanId,
                                          )))) && (
                                      <Pressable
                                        style={styles.voidButton}
                                        disabled={
                                          voidRequests[
                                            payment.paymentId || payment.id
                                          ] === "pending"
                                        }
                                        onPress={(event) => {
                                          event.stopPropagation();
                                          setVoidPayment(payment);
                                          setVoidReason("");
                                          setVoidError("");
                                        }}
                                        accessibilityRole="button"
                                      >
                                        <Text style={styles.voidButtonText}>
                                          {voidRequests[
                                            payment.paymentId || payment.id
                                          ] === "pending"
                                            ? "So'rov ko'rib chiqilmoqda"
                                            : role === "yiguvchi"
                                              ? "Bekor qilish so'rovi"
                                              : "To'lovni bekor qilish"}
                                        </Text>
                                      </Pressable>
                                    )}
                                  </View>
                                </>
                              )}
                            </Pressable>
                          </View>
                        ))}
                      </View>
                    </>
                  )}
                  {(isOrgAdmin || role === "super_admin") && (
                    <Pressable
                      style={styles.auditLink}
                      onPress={() =>
                        router.push({
                          pathname: "/customers/audit",
                          params: { mijoz_id },
                        })
                      }
                      accessibilityRole="button"
                    >
                      <Text style={styles.auditLinkText}>
                        Audit tarixini ko'rish ›
                      </Text>
                    </Pressable>
                  )}
                </>
              )}
              {paymentsOnly &&
                paymentStep === 1 &&
                customer.remainingBalance > 0 && (
                  <View style={styles.card}>
                    <Text style={styles.sectionTitle}>Xarid ma'lumotlari</Text>
                    <Text style={styles.purchaseProduct}>
                      <Text style={styles.purchaseProductLabel}>
                        Mahsulot nomi:{" "}
                      </Text>
                      {detailNames?.product || customer.productName}
                    </Text>
                    <View style={styles.purchaseFacts}>
                      <View style={styles.purchaseFact}>
                        <Text style={styles.purchaseFactLabel}>
                          Sotilgan narx
                        </Text>
                        <Text style={styles.purchaseFactValue}>
                          {formatMoney(customer.totalPrice)}
                        </Text>
                        <Text style={styles.purchaseFactWords}>
                          {formatMoneyWithUnits(customer.totalPrice)}
                        </Text>
                      </View>
                      <View style={styles.purchaseFact}>
                        <Text style={styles.purchaseFactLabel}>
                          Nasiya muddati
                        </Text>
                        <Text style={styles.purchaseFactValue}>
                          {customer.termMonths} oy
                        </Text>
                      </View>
                    </View>
                    <PurchaseRemaining
                      customer={customer}
                      amount={remainingPurchaseAmount}
                    />
                  </View>
                )}
              {paymentsOnly &&
                paymentStep > 0 &&
                customer.remainingBalance > 0 && (
                  <View style={styles.card}>
                    <Text style={styles.sectionTitle}>
                      {paymentStep === 1
                        ? "To'lov summasi"
                        : paymentStep === 2
                          ? "Oylarga taqsimlash"
                          : paymentStep === 3
                            ? "Qanday to'langan?"
                            : "To'lovni tekshirish"}
                    </Text>
                    {paymentStep === 1 && (
                      <>
                        <Text style={styles.muted}>
                          Istalgan vaqtda, qolgan qarzgacha bo'lgan summani
                          to'lashingiz mumkin.
                        </Text>
                        {/* <Text style={styles.muted}>
                          Keyingi bosqichda pul qaysi oylarga yozilishini
                          tanlaysiz.
                        </Text> */}
                        <View style={styles.amountHeading}>
                          <Text style={[styles.fieldLabel, styles.amountLabel]}>
                            To'lov summasi (so'm)
                          </Text>
                          {monthlyPayment !== null && (
                            <Text style={styles.monthlyHint}>
                              Oylik to'lov: {formatMoney(monthlyPayment)}
                            </Text>
                          )}
                        </View>
                        <MoneyInput
                          value={amount}
                          onChangeText={(value) => {
                            setAllocation((current) => ({
                              ...current,
                              direction: null,
                            }));
                            setAmount(value);
                            setFurthestPaymentStep(1);
                            setPaymentError("");
                          }}
                          placeholder="To'lov summasi"
                          editable={!savingPayment}
                          tone={paymentError ? "error" : undefined}
                          wordsStyle={
                            amount && monthlyPayment !== null
                              ? [
                                  styles.amountWords,
                                  Number(amount) < monthlyPayment
                                    ? styles.amountWordsLow
                                    : styles.amountWordsEnough,
                                ]
                              : undefined
                          }
                          wordsAccessory={
                            paymentDifference !== null ? (
                              <Text
                                style={[
                                  styles.paymentDifference,
                                  paymentDifference < 0
                                    ? styles.paymentDifferenceLow
                                    : paymentDifference > 0
                                      ? styles.paymentDifferenceHigh
                                      : styles.paymentDifferenceEqual,
                                ]}
                              >
                                {paymentDifference === 0
                                  ? "Oylik to'lovga teng"
                                  : `${formatMoneyWithUnits(Math.abs(paymentDifference))} ${paymentDifference < 0 ? "kam" : "ko'p"} to'layapti`}
                              </Text>
                            ) : undefined
                          }
                        />
                      </>
                    )}
                    {paymentStep === 2 && (
                      <>
                        <View style={styles.reviewAmount}>
                          <Text style={styles.reviewAmountLabel}>
                            TAQSIMLANADIGAN SUMMA
                          </Text>
                          <Text style={styles.reviewAmountValue}>
                            {formatMoney(parseMoney(amount) ?? 0)}
                          </Text>
                        </View>
                        <Text style={styles.paymentMethodIntro}>
                          Pul qaysi oylarga yozilishini tanlang. Boshqa
                          oylarning qarzi o'z holicha qoladi.
                        </Text>
                        <AllocationEditor
                          state={scheduleState}
                          previewState={allocationPreview}
                          draft={allocation}
                          onChange={(value) => {
                            setAllocation(value);
                            setFurthestPaymentStep(2);
                            setPaymentError("");
                          }}
                          amount={parseMoney(amount) ?? 0}
                          disabled={savingPayment || retryPayment}
                        />
                      </>
                    )}
                    {paymentStep === 3 && (
                      <>
                        <Text style={styles.paymentMethodIntro}>
                          To'lov qanday qabul qilinganini tanlang.
                        </Text>
                        {paymentOptions.options ? (
                          <PaymentMethodFields
                            presentation="step"
                            options={paymentOptions.options}
                            method={method}
                            onMethodChange={(value) => {
                              setMethod(value);
                              setFurthestPaymentStep(3);
                              setPaymentError("");
                            }}
                            cardNumber={cardNumber}
                            onCardNumberChange={(value) => {
                              setCardNumber(value);
                              setFurthestPaymentStep(3);
                              setPaymentError("");
                            }}
                            provider={provider}
                            onProviderChange={(value) => {
                              setProvider(value);
                              setFurthestPaymentStep(3);
                              setPaymentError("");
                            }}
                            providerName={providerName}
                            onProviderNameChange={(value) => {
                              setProviderName(value);
                              setFurthestPaymentStep(3);
                              setPaymentError("");
                            }}
                            disabled={savingPayment}
                          />
                        ) : (
                          <Pressable
                            onPress={() => void paymentOptions.reload()}
                            accessibilityRole="button"
                          >
                            <Text style={styles.link}>
                              {paymentOptions.loading
                                ? "To'lov usullari yuklanmoqda..."
                                : `${paymentOptions.error || "To'lov usullari topilmadi."} Qayta yuklash`}
                            </Text>
                          </Pressable>
                        )}
                      </>
                    )}
                    {paymentStep === 4 && (
                      <View style={styles.review}>
                        <Text style={styles.reviewIntro}>
                          Ma'lumotlarni tekshiring, so'ng to'lovni saqlang.
                        </Text>
                        <View style={styles.reviewAmount}>
                          <Text style={styles.reviewAmountLabel}>
                            TO'LOV SUMMASI
                          </Text>
                          <Text style={styles.reviewAmountValue}>
                            {formatMoney(parseMoney(amount) || 0)}
                          </Text>
                          <Text style={styles.reviewBalance}>
                            To'lovdan keyingi qoldiq:{" "}
                            {formatMoney(
                              Math.max(
                                0,
                                customer.remainingBalance -
                                  (parseMoney(amount) || 0),
                              ),
                            )}
                          </Text>
                        </View>
                        <View style={styles.reviewGroup}>
                          <Text style={styles.reviewGroupTitle}>
                            To'lov tafsilotlari
                          </Text>
                          <Row label="Mijoz" value={customer.name} />
                          <Row
                            label="Mijoz ID"
                            value={`#${customer.mijoz_id}`}
                          />
                          <Row
                            label="Telefon raqami"
                            value={formatPhoneNumber(customer.phoneNumber)}
                          />
                          <AllocationSummary state={allocationPreview} />
                        </View>
                        <View style={styles.reviewMethod}>
                          {method === "cash" ? (
                            <View style={styles.reviewMethodIcon}>
                              <Text style={styles.reviewMethodIconText}>
                                💵
                              </Text>
                            </View>
                          ) : (
                            <TransferMethodIcon size={42} />
                          )}
                          <View style={styles.reviewMethodCopy}>
                            <Text style={styles.reviewMethodLabel}>
                              TO'LOV USULI
                            </Text>
                            <Text style={styles.reviewMethodValue}>
                              {method === "cash" ? "Naqd" : "O'tkazma"}
                            </Text>
                          </View>
                        </View>
                        {method === "payment_app" && (
                          <View style={styles.reviewTransfer}>
                            <View style={styles.reviewApp}>
                              <ProviderIcon id={provider} />
                              <View style={styles.reviewAppCopy}>
                                <Text style={styles.reviewMethodLabel}>
                                  TO'LOV ILOVASI
                                </Text>
                                <Text style={styles.reviewAppName}>
                                  {providerName ||
                                    paymentOptions.options?.providers.find(
                                      (item) => item.id === provider,
                                    )?.label ||
                                    provider}
                                </Text>
                              </View>
                            </View>
                            <Row
                              label="Pul yuborilgan karta"
                              value={cardNumber
                                .replace(/(.{4})/g, "$1 ")
                                .trim()}
                            />
                          </View>
                        )}
                      </View>
                    )}
                    {!!paymentError && (
                      <Text style={styles.error} accessibilityRole="alert">
                        {paymentError}
                      </Text>
                    )}
                  </View>
                )}
            </>
          )}
        </ScrollView>
        {customer && !paymentsOnly && paymentStep === 0 && (
          <View
            style={[
              styles.paymentFooter,
              { paddingBottom: Math.max(insets.bottom, 18) },
            ]}
          >
            <Pressable
              style={[styles.submitPayment, styles.footerButton]}
              onPress={() =>
                router.push({
                  pathname: "/customers/payments",
                  params: { mijoz_id },
                })
              }
              accessibilityRole="button"
              accessibilityLabel="To'lovlarga o'tish"
            >
              <Text style={styles.submitText}>To'lovlarga o'tish</Text>
            </Pressable>
          </View>
        )}
        {paymentsOnly &&
          customer &&
          customer.remainingBalance > 0 &&
          (role === "org_admin" ||
            role === "sotuvchi" ||
            role === "yiguvchi") && (
            <View
              style={[
                styles.paymentFooter,
                { paddingBottom: Math.max(insets.bottom, 18) },
              ]}
            >
              <Pressable
                style={[
                  styles.submitPayment,
                  styles.footerButton,
                  paymentActionDisabled && styles.disabled,
                ]}
                onPress={nextPaymentStep}
                disabled={paymentActionDisabled}
                accessibilityRole="button"
              >
                <Text style={styles.submitText}>
                  {savingPayment
                    ? "Saqlanmoqda..."
                    : retryPayment
                      ? "Qayta yuborish"
                      : paymentStep >= 2 && allocationPreview.loading
                        ? "Taqsimot tekshirilmoqda..."
                        : paymentStep >= 2 &&
                            allocationPreview.preview?.requiresDirection
                          ? "Yo'nalishni tanlang"
                          : paymentStep === 0
                            ? "To'lov qilish"
                            : paymentStep === 4
                              ? "To'lovni saqlash"
                              : paymentStep === 1
                                ? "Davom etish · Oylarga taqsimlash"
                                : paymentStep === 2
                                  ? "Davom etish · To'lov usuli"
                                  : "Davom etish · Tekshirish"}
                </Text>
              </Pressable>
            </View>
          )}
      </BlurTargetView>
      {confirmPaymentOpen && customer && (
        <View
          style={[
            styles.paymentConfirmOverlay,
            { paddingTop: insets.top + 16, paddingBottom: insets.bottom + 16 },
          ]}
          accessibilityViewIsModal
        >
          <BlurView
            blurTarget={paymentBlurTargetRef}
            blurMethod="dimezisBlurView"
            intensity={75}
            tint="light"
            style={StyleSheet.absoluteFill}
          />
          <View style={styles.paymentConfirmScrim} />
          <View style={[styles.paymentConfirmCard, styles.paymentConfirmExpanded]}>
            <View style={styles.paymentConfirmIcon}>
              <Text style={styles.paymentConfirmIconText}>!</Text>
            </View>
            <Text style={styles.paymentConfirmTitle} accessibilityRole="header">
              To'lovni amalga oshirishga aminmisiz?
            </Text>
            <ScrollView
              style={styles.paymentConfirmScroll}
              contentContainerStyle={styles.paymentConfirmScrollContent}
              showsVerticalScrollIndicator
            >
              <View style={styles.reviewAmount}>  
                <Text style={styles.reviewAmountLabel}>{"TO'LOV SUMMASI"}</Text>  
                <Text style={styles.reviewAmountValue}>  
                  {formatMoney(parseMoney(amount) || 0)}  
                </Text>  
                <Text style={styles.reviewBalance}>  
                  {"To'lovdan keyingi qoldiq: "}  
                  {formatMoney(Math.max(0, customer.remainingBalance - (parseMoney(amount) || 0)))}  
                </Text>  
              </View>  
              <View style={styles.paymentConfirmDetails}>  
                <Row label="Mijoz" value={customer.name} />  
                <Row label="Mijoz ID" value={`#${customer.mijoz_id}`} />  
                <Row  
                  label="Telefon raqami"  
                  value={formatPhoneNumber(customer.phoneNumber)}  
                />  
              </View>  
              <AllocationSummary state={allocationPreview} />  
              <View style={styles.paymentConfirmMethod}>  
                <Row label="To'lov usuli" value={method ? methods[method] : unavailable} />  
                {method === "payment_app" && (  
                  <Row  
                    label="To'lov ilovasi"  
                    value={providerName || paymentOptions.options?.providers.find(item => item.id === provider)?.label || provider}  
                  />  
                )}  
                {(method === "card" || method === "payment_app") && !!cardNumber && (  
                  <Row  
                    label="Pul yuborilgan karta"  
                    value={cardNumber.replace(/(.{4})/g, "$1 ").trim()}  
                  />  
                )}  
              </View>  
              <Text style={styles.paymentConfirmWarning}>  
                Tasdiqlasangiz, to'lov saqlanadi va qolgan qarz yangilanadi.  
              </Text>  
            </ScrollView>
            <View style={styles.paymentConfirmActions}>
              <Pressable
                style={styles.modalCancel}
                onPress={() => setConfirmPaymentOpen(false)}
                accessibilityRole="button"
              >
                <Text style={styles.modalCancelText}>Bekor qilish</Text>
              </Pressable>
              <Pressable
                style={styles.paymentConfirmButton}
                onPress={() => {
                  setConfirmPaymentOpen(false);
                  void addPayment();
                }}
                accessibilityRole="button"
              >
                <Text style={styles.submitText}>Tasdiqlash</Text>
              </Pressable>
            </View>
          </View>
        </View>
      )}
      {!!selectedCard && (
        <View style={styles.paymentConfirmOverlay} accessibilityViewIsModal>
          <BlurView
            blurTarget={paymentBlurTargetRef}
            blurMethod="dimezisBlurView"
            intensity={75}
            tint="light"
            style={StyleSheet.absoluteFill}
          />
          <View style={styles.paymentConfirmScrim} />
          <View style={styles.paymentConfirmCard}>
            <Text style={styles.cardNumberTitle} accessibilityRole="header">
              Karta raqami
            </Text>
            <Text style={styles.cardNumberFull} selectable>
              {selectedCard.replace(/(\d{4})(?=\d)/g, "$1 ")}
            </Text>
            <Pressable
              style={styles.cardNumberClose}
              onPress={() => setSelectedCard(null)}
              accessibilityRole="button"
            >
              <Text style={styles.submitText}>Yopish</Text>
            </Pressable>
          </View>
        </View>
      )}
      {editPayment && customer && paymentToken && (
        <PaymentEditModal
          key={editPayment.paymentId || editPayment.id}
          customer={customer}
          payment={editPayment}
          token={paymentToken}
          options={paymentOptions.options}
          onClose={() => setEditPayment(null)}
          onSaved={(updated) => {
            setCustomer(updated);
            setEditPayment(null);
          }}
          onConflict={() => {
            void load();
          }}
        />
      )}
      <Modal
        visible={!!voidPayment}
        transparent
        animationType="fade"
        onRequestClose={closeVoid}
        onShow={() => voidReasonInputRef.current?.focus()}
      >
        <KeyboardAvoidingView
          style={styles.modalBackdrop}
          behavior={Platform.OS === "ios" ? "padding" : undefined}
        >
          <ScrollView
            contentContainerStyle={styles.modalScroll}
            keyboardShouldPersistTaps="always"
          >
            <Pressable
              style={styles.modalTouchArea}
              onPress={closeVoid}
              accessible={false}
            >
              <Pressable
                style={styles.modalCard}
                onPress={(event) => event.stopPropagation()}
                accessible={false}
              >
                <Text style={styles.modalTitle}>
                  {voidNeedsApproval
                    ? "Bekor qilish so'rovi"
                    : "To'lovni bekor qilish"}
                </Text>
                <Text style={styles.modalDescription}>
                  {voidPayment
                    ? `${formatMoney(voidPayment.amount)} · ${voidPayment.paymentId || voidPayment.id}`
                    : ""}
                </Text>
                <Text style={styles.modalDescription}>
                  {voidNeedsApproval
                    ? "So'rov superadmin tasdiqlagach to'lov bekor qilinadi."
                    : "Bu amal mijozning to'langan summasini kamaytiradi va qolgan qarzini oshiradi."}
                </Text>
                <TextInput
                  ref={voidReasonInputRef}
                  style={styles.reasonInput}
                  value={voidReason}
                  onChangeText={(value) => {
                    setVoidReason(value);
                    setVoidError("");
                  }}
                  placeholder="Bekor qilish sababini kiriting"
                  placeholderTextColor="#8A97A6"
                  multiline
                  maxLength={500}
                  editable={!voidSaving}
                  accessibilityLabel="Bekor qilish sababi"
                />
                <Text style={styles.reasonCount}>{voidReason.length}/500</Text>
                {!!voidError && (
                  <Text style={styles.error} accessibilityRole="alert">
                    {voidError}
                  </Text>
                )}
                <View style={styles.modalActions}>
                  <Pressable
                    style={styles.modalCancel}
                    onPress={closeVoid}
                    disabled={voidSaving}
                    accessibilityRole="button"
                  >
                    <Text style={styles.modalCancelText}>Qaytish</Text>
                  </Pressable>
                  <Pressable
                    style={[styles.modalConfirm, voidSaving && styles.disabled]}
                    onPress={() => void confirmVoid()}
                    disabled={voidSaving}
                    accessibilityRole="button"
                  >
                    <Text style={styles.modalConfirmText}>
                      {voidSaving
                        ? "Yuborilmoqda..."
                        : voidNeedsApproval
                          ? "So'rov yuborish"
                          : "Tasdiqlash"}
                    </Text>
                  </Pressable>
                </View>
              </Pressable>
            </Pressable>
          </ScrollView>
        </KeyboardAvoidingView>
      </Modal>
      {paymentSuccess && (
        <SuccessToast
          key={paymentSuccess.id}
          toast={paymentSuccess}
          onDismiss={dismissPaymentSuccess}
        />
      )}
    </View>
  );
}

function PurchaseRemaining({
  customer,
  amount,
}: {
  customer: Customer;
  amount: number;
}) {
  const { percent, tone } = getCustomerProgress({
    totalPrice: customer.totalPrice,
    totalPaid: customer.totalPaid,
    remainingBalance: amount,
  });
  return (
    <View style={styles.purchaseRemaining}>
      <View
        style={[
          styles.purchaseRemainingPanel,
          { backgroundColor: tone.background },
        ]}
      >
        <Text style={styles.purchaseFactLabel}>
          Qolgan summa (jami narx − to'langan)
        </Text>
        <Text style={[styles.purchaseFactValue, { color: tone.textColor }]}>
          {formatMoney(amount)}
        </Text>
        <Text style={styles.purchaseFactWords}>
          {formatMoneyWithUnits(amount)}
        </Text>
        <View
          style={[
            styles.balanceTrack,
            styles.purchaseProgressTrack,
            { backgroundColor: tone.track },
          ]}
          accessibilityRole="progressbar"
          accessibilityLabel="To'langan ulush"
          accessibilityValue={{ min: 0, max: 100, now: percent }}
        >
          <View
            style={[
              styles.balanceFill,
              { width: `${percent}%`, backgroundColor: tone.fill },
            ]}
          />
        </View>
        <Text style={[styles.purchaseProgressText, { color: tone.textColor }]}>
          To'langan: {percent}% · Qolgan: {100 - percent}%
        </Text>
      </View>
    </View>
  );
}

function BalancePanel({ customer }: { customer: Customer }) {
  const { percent: paidPercent, tone } = getCustomerProgress(customer);
  return (
    <View style={[styles.balancePanel, { backgroundColor: tone.background }]}>
      <Text style={styles.balanceLabel}>Qolgan qarz</Text>
      <Text style={[styles.balanceValue, { color: tone.textColor }]}>
        {formatMoney(customer.remainingBalance)}
      </Text>
      <Text style={styles.balanceWords}>
        {formatMoneyWithUnits(customer.remainingBalance, true)}
      </Text>
      <View
        style={[styles.balanceTrack, { backgroundColor: tone.track }]}
        accessibilityRole="progressbar"
        accessibilityLabel="To'langan ulush"
        accessibilityValue={{ min: 0, max: 100, now: paidPercent }}
      >
        <View
          style={[
            styles.balanceFill,
            { width: `${paidPercent}%`, backgroundColor: tone.fill },
          ]}
        />
      </View>
      <View style={styles.balanceCaption}>
        <View style={styles.balancePaid}>
          <Text style={styles.balanceCaptionText}>
            To'langan: {formatMoney(customer.totalPaid)}
          </Text>
          <Text style={styles.balancePaidWords}>
            {formatMoneyWithUnits(customer.totalPaid, true)}
          </Text>
        </View>
        <Text style={styles.balanceCaptionText}>{paidPercent}%</Text>
      </View>
      <View style={[styles.balanceTotal, { borderTopColor: tone.track }]}>
        <Text style={styles.balanceTotalText}>
          Sotilgan narx: {formatMoney(customer.totalPrice)}
        </Text>
        <Text style={styles.balanceTotalWords}>
          {formatMoneyWithUnits(customer.totalPrice, true)}
        </Text>
      </View>
    </View>
  );
}

function Row({
  label,
  value,
  words,
  emphasized,
}: {
  label: string;
  value: string;
  words?: string | null;
  emphasized?: boolean;
}) {
  return (
    <View style={styles.row}>
      <Text style={styles.rowLabel}>{label}</Text>
      <View style={styles.rowValueGroup}>
        <Text
          style={[styles.rowValue, emphasized && styles.emphasized]}
          selectable
        >
          {value}
        </Text>
        {!!words && <Text style={styles.rowWords}>{words}</Text>}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  fixedAllocationBalance: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    backgroundColor: "#FFFFFF",
    borderBottomWidth: 1,
    borderBottomColor: "#E4EAF1",
  },
  monthOptions: {
    gap: 8,
    marginTop: 0,
    marginBottom: 10,
  },
  selectedMonth: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 8,
    borderRadius: 10,
    backgroundColor: "#F1F7FF",
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 18,
  },
  selectedMonthLabel: { color: "#627184", fontSize: 13 },
  selectedMonthValue: {
    flexShrink: 1,
    color: "#1677D2",
    fontSize: 13,
    fontWeight: "700",
    textAlign: "right",
  },
  monthRow: { flexDirection: "row", gap: 8 },
  monthChoice: {
    flex: 1,
    minWidth: 0,
    minHeight: 58,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 4,
  },
  monthLabel: {
    color: "#1677D2",
    fontSize: 12,
    fontWeight: "700",
    textAlign: "center",
  },
  monthYear: { color: "#627184", fontSize: 11, marginTop: 2 },
  fieldLabel: {
    color: "#627184",
    fontSize: 13,
    lineHeight: 19,
    marginBottom: 8,
  },
  amountHeading: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 8,
    marginBottom: 8,
  },
  amountLabel: { marginBottom: 0 },
  monthlyHint: {
    flexShrink: 1,
    color: "#172536",
    fontSize: 12,
    fontWeight: "700",
    lineHeight: 17,
    textAlign: "right",
  },
  amountWords: {
    borderWidth: 1,
    borderRadius: 10,
    fontWeight: "600",
    paddingHorizontal: 12,
    paddingVertical: 9,
    marginTop: 8,
  },
  amountWordsLow: {
    borderColor: "#E29B9F",
    backgroundColor: "#FFF1F1",
    color: "#A62E38",
  },
  amountWordsEnough: {
    borderColor: "#8CCFA9",
    backgroundColor: "#F1FAF4",
    color: "#176B43",
  },
  paymentDifference: {
    flex: 1,
    minWidth: 0,
    marginTop: 8,
    borderWidth: 1,
    borderRadius: 10,
    fontSize: 12,
    fontWeight: "700",
    lineHeight: 17,
    paddingHorizontal: 10,
    paddingVertical: 9,
    textAlign: "center",
  },
  paymentDifferenceLow: {
    borderColor: "#E7B56E",
    backgroundColor: "#FFF7EA",
    color: "#9A5B12",
  },
  paymentDifferenceHigh: {
    borderColor: "#8DBBF0",
    backgroundColor: "#EFF7FF",
    color: "#1766B2",
  },
  paymentDifferenceEqual: {
    borderColor: "#8CCFA9",
    backgroundColor: "#F1FAF4",
    color: "#176B43",
  },
  paymentMethodIntro: {
    color: "#627184",
    fontSize: 14,
    lineHeight: 20,
    marginTop: 6,
    marginBottom: 14,
  },
  methodButton: {
    borderWidth: 1,
    borderColor: "#D7DFE8",
    borderRadius: 10,
    paddingVertical: 10,
    paddingHorizontal: 16,
  },
  methodSelected: { borderColor: "#1677D2", backgroundColor: "#EAF4FF" },
  submitPayment: {
    minHeight: 46,
    borderRadius: 11,
    backgroundColor: "#1677D2",
    alignItems: "center",
    justifyContent: "center",
    marginTop: 16,
  },
  footerButton: { marginTop: 0, minHeight: 52 },
  paymentFooter: {
    backgroundColor: "#FFFFFF",
    borderTopWidth: 1,
    borderTopColor: "#E8EDF3",
    paddingHorizontal: 18,
    paddingTop: 10,
    paddingBottom: 18,
  },
  paymentConfirmOverlay: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: "center",
    justifyContent: "center",
    padding: 20,
  },
  paymentConfirmScrim: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: "rgba(23, 37, 54, 0.2)",
  },
  paymentConfirmCard: {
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
  paymentConfirmExpanded: { maxHeight: "100%" },
  paymentConfirmScroll: { alignSelf: "stretch", flexShrink: 1, marginTop: 16 },
  paymentConfirmScrollContent: { paddingBottom: 4 },
  paymentConfirmMethod: {
    backgroundColor: "#F0F7FF",
    borderRadius: 12,
    paddingHorizontal: 14,
    marginTop: 12,
  },
  cardNumberTitle: { color: "#172536", fontSize: 19, fontWeight: "800" },
  cardNumberFull: {
    color: "#172536",
    fontSize: 20,
    fontWeight: "800",
    marginTop: 18,
    marginBottom: 22,
    textAlign: "center",
  },
  cardNumberClose: {
    width: "100%",
    minHeight: 46,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 11,
    backgroundColor: "#1677D2",
  },
  paymentConfirmIcon: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: "#FFF1D9",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 14,
  },
  paymentConfirmIconText: { color: "#C77A13", fontSize: 25, fontWeight: "800" },
  paymentConfirmTitle: {
    color: "#172536",
    fontSize: 19,
    fontWeight: "800",
    textAlign: "center",
  },
  paymentConfirmDetails: {
    alignSelf: "stretch",
    backgroundColor: "#F6F8FB",
    borderRadius: 12,
    paddingHorizontal: 14,
    marginTop: 18,
  },
  paymentConfirmWarning: {
    color: "#627184",
    fontSize: 14,
    lineHeight: 20,
    textAlign: "center",
    marginTop: 16,
  },
  paymentConfirmActions: {
    width: "100%",
    flexDirection: "row",
    gap: 10,
    marginTop: 22,
  },
  paymentConfirmButton: {
    flex: 1,
    minHeight: 46,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 11,
    backgroundColor: "#1677D2",
  },
  stepSubtitle: {
    color: "#627184",
    fontSize: 15,
    marginTop: -12,
    marginBottom: 20,
  },
  progress: { flexDirection: "row", gap: 6, marginBottom: 18 },
  progressSegment: {
    flex: 1,
    minHeight: 56,
    borderRadius: 10,
    backgroundColor: "#E8EDF3",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 2,
  },
  progressSegmentCompleted: { backgroundColor: "#FFF2C6" },
  progressSegmentVisitedNext: { backgroundColor: "#1677D2" },
  progressSegmentCurrent: { backgroundColor: "#16865A" },
  progressNumber: { color: "#8A97A6", fontSize: 15, fontWeight: "800" },
  progressLabel: { color: "#8A97A6", fontSize: 11, fontWeight: "700" },
  progressTextCompleted: { color: "#8A5A00" },
  progressTextVisitedNext: { color: "#FFFFFF" },
  progressTextCurrent: { color: "#FFFFFF" },
  review: { marginTop: 8 },
  reviewIntro: {
    color: "#627184",
    fontSize: 13,
    lineHeight: 19,
    marginBottom: 16,
  },
  reviewAmount: {
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#B8E3C9",
    backgroundColor: "#F1FAF4",
    paddingHorizontal: 16,
    paddingVertical: 17,
    marginBottom: 18,
  },
  reviewAmountLabel: {
    color: "#176B43",
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 0.7,
  },
  reviewAmountValue: {
    color: "#145C3A",
    fontSize: 27,
    fontWeight: "800",
    marginTop: 5,
  },
  reviewBalance: {
    color: "#557765",
    fontSize: 12,
    lineHeight: 17,
    marginTop: 8,
  },
  reviewGroup: { marginBottom: 16 },
  reviewGroupTitle: {
    color: "#172536",
    fontSize: 14,
    fontWeight: "800",
    marginBottom: 5,
  },
  reviewMethod: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    borderWidth: 1,
    borderColor: "#D7E8FA",
    backgroundColor: "#F1F7FF",
    borderRadius: 12,
    padding: 12,
  },
  reviewMethodIcon: {
    width: 42,
    height: 42,
    borderRadius: 11,
    backgroundColor: "#D8EBFF",
    alignItems: "center",
    justifyContent: "center",
  },
  reviewMethodIconText: { color: "#1677D2", fontSize: 24, fontWeight: "800" },
  reviewMethodCopy: { flex: 1 },
  reviewMethodLabel: {
    color: "#627184",
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 0.5,
  },
  reviewMethodValue: {
    color: "#172536",
    fontSize: 16,
    fontWeight: "800",
    marginTop: 3,
  },
  reviewTransfer: {
    marginTop: 10,
    borderWidth: 1,
    borderColor: "#E8EDF3",
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingTop: 12,
    paddingBottom: 3,
  },
  reviewApp: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingBottom: 9,
  },
  reviewAppCopy: { flex: 1 },
  reviewAppName: {
    color: "#172536",
    fontSize: 14,
    fontWeight: "700",
    marginTop: 3,
  },
  submitText: { color: "#FFFFFF", fontSize: 15, fontWeight: "700" },
  disabled: { opacity: 0.55 },
  screen: { flex: 1, backgroundColor: "#F6F8FB" },
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "#FFFFFF",
    borderBottomWidth: 1,
    borderBottomColor: "#E8EDF3",
    paddingHorizontal: 18,
    paddingBottom: 8,
  },
  content: { paddingHorizontal: 18, paddingTop: 20, paddingBottom: 40 },
  back: {
    minHeight: 44,
    justifyContent: "center",
    paddingRight: 12,
  },
  headerRefresh: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: "#EAF4FF",
    alignItems: "center",
    justifyContent: "center",
  },
  headerRefreshIcon: {
    color: "#1677D2",
    fontSize: 30,
    lineHeight: 34,
    fontWeight: "600",
  },
  link: { color: "#1677D2", fontSize: 15, fontWeight: "700" },
  title: {
    flexShrink: 1,
    color: "#172536",
    fontSize: 27,
    fontWeight: "800",
  },
  titleRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    marginBottom: 18,
  },
  titleLocationButton: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: "#EAF4FF",
    alignItems: "center",
    justifyContent: "center",
  },
  scheduleJump: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "#EAF4FF",
    borderWidth: 1,
    borderColor: "#D6E8FC",
    borderRadius: 14,
    paddingHorizontal: 16,
    paddingVertical: 12,
    marginBottom: 14,
  },
  scheduleJumpText: { color: "#1677D2", fontSize: 15, fontWeight: "700" },
  scheduleJumpIcon: { color: "#1677D2", fontSize: 20, fontWeight: "800" },
  card: {
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#E8EDF3",
    borderRadius: 18,
    padding: 18,
    marginBottom: 14,
  },
  headingRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: 10,
  },
  name: { flex: 1, color: "#172536", fontSize: 22, fontWeight: "800" },
  customerId: {
    color: "#627184",
    fontSize: 13,
    fontWeight: "600",
    marginTop: 3,
    marginBottom: 14,
  },
  balancePanel: {
    backgroundColor: "#F1F7FF",
    borderRadius: 14,
    padding: 15,
    marginBottom: 14,
  },
  balanceLabel: { color: "#627184", fontSize: 12, fontWeight: "700" },
  balanceValue: {
    color: "#172536",
    fontSize: 26,
    fontWeight: "800",
    marginTop: 3,
  },
  balanceWords: {
    color: "#627184",
    fontSize: 13,
    lineHeight: 18,
    marginTop: 2,
    marginBottom: 14,
  },
  balanceTrack: {
    height: 8,
    borderRadius: 4,
    backgroundColor: "#D8E5F4",
    overflow: "hidden",
  },
  balanceFill: { height: "100%", borderRadius: 4, backgroundColor: "#16865A" },
  balanceCaption: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 8,
    marginTop: 8,
  },
  balancePaid: { flex: 1 },
  balanceCaptionText: { color: "#627184", fontSize: 12, fontWeight: "700" },
  balancePaidWords: { color: "#627184", fontSize: 12, marginTop: 2 },
  balanceTotal: { borderTopWidth: 1, marginTop: 12, paddingTop: 10 },
  balanceTotalText: { color: "#1677D2", fontSize: 14, fontWeight: "800" },
  balanceTotalWords: { color: "#1677D2", fontSize: 12, marginTop: 3 },
  quickActions: { flexDirection: "row", gap: 7, marginBottom: 8 },
  quickAction: {
    flex: 1,
    minHeight: 50,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#C9DDF1",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 4,
  },
  quickActionPrimary: { backgroundColor: "#1677D2", borderColor: "#1677D2" },
  quickActionText: {
    color: "#1677D2",
    fontSize: 12,
    fontWeight: "700",
    textAlign: "center",
  },
  quickActionPrimaryText: {
    color: "#FFFFFF",
    fontSize: 12,
    fontWeight: "700",
    textAlign: "center",
  },
  badge: {
    color: "#B76517",
    backgroundColor: "#FFF2E4",
    borderRadius: 8,
    overflow: "hidden",
    paddingHorizontal: 8,
    paddingVertical: 5,
    fontSize: 11,
    fontWeight: "700",
  },
  badgePaid: { color: "#16865A", backgroundColor: "#E8F7F0" },
  sectionTitle: {
    color: "#172536",
    fontSize: 18,
    fontWeight: "800",
    marginBottom: 5,
  },
  purchaseProduct: {
    color: "#172536",
    fontSize: 14,
    fontWeight: "600",
    lineHeight: 20,
    marginBottom: 12,
  },
  purchaseProductLabel: { color: "#627184", fontSize: 12, fontWeight: "400" },
  purchaseFacts: { flexDirection: "row", gap: 12 },
  purchaseFact: { flex: 1, minWidth: 0 },
  purchaseFactLabel: { color: "#627184", fontSize: 12, marginBottom: 3 },
  purchaseFactWords: {
    color: "#627184",
    fontSize: 12,
    lineHeight: 17,
    marginTop: 2,
  },
  purchaseFactValue: {
    color: "#172536",
    fontSize: 14,
    fontWeight: "700",
    lineHeight: 20,
  },
  purchaseRemaining: {
    borderTopWidth: 1,
    borderTopColor: "#EEF1F5",
    marginTop: 12,
    paddingTop: 10,
  },
  purchaseRemainingPanel: { borderRadius: 10, padding: 12 },
  purchaseProgressTrack: { marginTop: 12 },
  purchaseProgressText: {
    fontSize: 12,
    fontWeight: "700",
    marginTop: 6,
    textAlign: "right",
  },
  row: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 12,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: "#EEF1F5",
  },
  rowLabel: { flex: 1, color: "#627184", fontSize: 13, lineHeight: 19 },
  rowValueGroup: { flex: 1.4, alignItems: "flex-end" },
  locationValue: {
    flex: 1.4,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-end",
    gap: 8,
  },
  locationLink: {
    flexShrink: 1,
    color: "#1677D2",
    fontSize: 14,
    fontWeight: "700",
    textAlign: "right",
  },
  locationIcon: { fontSize: 21, lineHeight: 26 },
  rowValue: {
    color: "#172536",
    fontSize: 14,
    fontWeight: "600",
    textAlign: "right",
    lineHeight: 20,
  },
  cardNumberLink: { color: "#1677D2", textDecorationLine: "underline" },
  rowWords: {
    color: "#627184",
    fontSize: 12,
    lineHeight: 17,
    textAlign: "right",
    marginTop: 2,
  },
  emphasized: { color: "#C26A1A", fontWeight: "800" },
  paymentSection: { marginBottom: 2 },
  paymentDivider: {
    height: 2,
    backgroundColor: "#C8D4E2",
    marginVertical: 8,
    marginHorizontal: 24,
  },
  paymentCard: {
    borderLeftWidth: 4,
    borderLeftColor: "#1677D2",
    marginTop: 8,
    marginBottom: 0,
  },
  paymentAmount: { color: "#172536", fontSize: 17, fontWeight: "800" },
  paymentAmountGroup: { flex: 1 },
  paymentHeaderActions: { flexDirection: "row", alignItems: "center", gap: 8 },
  paymentViewIcon: {
    width: 30,
    height: 30,
    borderRadius: 9,
    backgroundColor: "#EAF4FF",
    alignItems: "center",
    justifyContent: "center",
  },
  paymentWords: {
    color: "#627184",
    fontSize: 12,
    lineHeight: 17,
    marginTop: 2,
  },
  voidedPayment: { borderLeftColor: "#A6B1BE", opacity: 0.8 },
  voidedAmount: { textDecorationLine: "line-through", color: "#627184" },
  paymentStatus: {
    fontSize: 12,
    fontWeight: "800",
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 8,
  },
  statusActive: { color: "#16865A", backgroundColor: "#E8F7F0" },
  statusVoided: { color: "#A62E38", backgroundColor: "#FFF1F1" },
  paymentActions: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 12,
    marginTop: 5,
  },
  editBlockedMessage: {
    color: "#C3333D",
    fontSize: 12,
    fontWeight: "600",
    lineHeight: 18,
    marginTop: 8,
  },
  voidButton: { flexShrink: 1, marginLeft: "auto", paddingVertical: 10 },
  voidButtonText: { color: "#C3333D", fontSize: 13, fontWeight: "700" },
  editPaymentButton: { flexShrink: 1, paddingVertical: 10 },
  editPaymentText: { color: "#1677D2", fontSize: 13, fontWeight: "700" },
  auditLink: { alignItems: "center", paddingVertical: 16 },
  auditLinkText: { color: "#1677D2", fontSize: 15, fontWeight: "700" },
  modalBackdrop: {
    flex: 1,
    justifyContent: "center",
    backgroundColor: "rgba(23, 37, 54, 0.45)",
  },
  modalScroll: { flexGrow: 1, justifyContent: "center" },
  modalTouchArea: { flexGrow: 1, justifyContent: "center", padding: 20 },
  modalCard: {
    width: "100%",
    maxWidth: 420,
    alignSelf: "center",
    borderRadius: 18,
    backgroundColor: "#FFFFFF",
    padding: 20,
  },
  modalTitle: {
    color: "#172536",
    fontSize: 20,
    fontWeight: "800",
    marginBottom: 8,
  },
  modalDescription: {
    color: "#627184",
    fontSize: 14,
    lineHeight: 20,
    marginBottom: 12,
  },
  reasonInput: {
    minHeight: 100,
    borderWidth: 1,
    borderColor: "#D7DFE8",
    borderRadius: 11,
    padding: 12,
    color: "#172536",
    fontSize: 15,
    textAlignVertical: "top",
  },
  reasonCount: {
    color: "#627184",
    fontSize: 12,
    textAlign: "right",
    marginTop: 5,
  },
  modalActions: { flexDirection: "row", gap: 10, marginTop: 16 },
  modalCancel: {
    flex: 1,
    minHeight: 46,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 11,
    backgroundColor: "#EEF1F5",
  },
  modalCancelText: { color: "#172536", fontWeight: "700" },
  modalConfirm: {
    flex: 1,
    minHeight: 46,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 11,
    backgroundColor: "#C3333D",
  },
  modalConfirmText: { color: "#FFFFFF", fontWeight: "700" },
  muted: { color: "#627184", fontSize: 13, lineHeight: 19 },
  error: { color: "#C3333D", fontSize: 14, marginBottom: 12 },
  loading: { alignItems: "center", paddingVertical: 40 },
});
