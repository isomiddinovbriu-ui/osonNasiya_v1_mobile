import { router, type Href } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";
import {
    formatDate,
    formatMoney,
    formatPaymentMonthLabel,
    type CustomerPayment,
} from "./customers";
import { roleLabel } from "./roleLabels";
export default function PaymentContext({
  payment,
}: {
  payment: CustomerPayment;
}) {
  return (
    <View style={styles.box}>
      <Text style={styles.title}>Qabul qilish ma'lumotlari</Text>
      <Text style={styles.body}>
        Qabul qilingan rol: {roleLabel(payment.receivedByRole)}
      </Text>
      {payment.type !== "initial" && (
        <Text style={styles.body}>
          Taqsimlash:{" "}
          {payment.allocationMode === "manual"
            ? "Oylar bo'yicha qo'lda"
            : payment.allocationMode === "selected_month"
              ? `${formatPaymentMonthLabel(payment.forMonth ?? "")}${payment.overflowDirection ? ` · ${payment.overflowDirection === "backward" ? "Orqaga" : "Oldinga"}` : ""}`
              : "Avvalgi taqsimot"}
        </Text>
      )}
      {!!payment.updatedByRole && (
        <Text style={styles.body}>
          Tahrirlangan rol: {roleLabel(payment.updatedByRole)}
        </Text>
      )}
      {!!payment.updatedAt && (
        <Text style={styles.body}>
          Oxirgi tahrir: {formatDate(payment.updatedAt)}
        </Text>
      )}
      {!!payment.dailyPlanId && (
        <Text style={styles.body}>Shaxsiy kunlik rejaga biriktirilgan</Text>
      )}
      {!!payment.assignmentId && (
        <Pressable
          onPress={(event) => {
            event.stopPropagation();
            router.push(
              `/assignments?id=${encodeURIComponent(payment.assignmentId!)}` as Href,
            );
          }}
          accessibilityRole="button"
          style={styles.linkButton}
        >
          <Text style={styles.link}>Boshliq belgilagan reja ›</Text>
        </Pressable>
      )}
      {!payment.assignmentId && !payment.dailyPlanId && (
        <Text style={styles.body}>Rejasiz tushum</Text>
      )}
      {!!payment.assignmentWarning && (
        <Text style={styles.warning}>
          {payment.assignmentWarning === "closed_by_admin"
            ? "Boshliq yopgan"
            : "Kun tugagan"}{" "}
          reja orqali olingan. Reja summasiga kirmaydi.
        </Text>
      )}
      {payment.isLate && (
        <Text style={styles.warning}>
          {payment.daysLate ?? 0} kun kechikib to'langan
        </Text>
      )}
      {payment.paidAfterContractEnd && (
        <Text style={styles.warning}>
          Shartnoma muddati tugagandan keyin olingan
        </Text>
      )}
      {!!payment.allocations?.length && (
        <View style={styles.allocations}>
          <Text style={styles.title}>Qoplangan oylar</Text>
          {payment.allocations.map((a) => (
            <View key={a.month} style={styles.row}>
              <Text style={styles.body}>
                {formatPaymentMonthLabel(a.month)}
              </Text>
              <Text style={styles.value}>{formatMoney(a.amount)}</Text>
            </View>
          ))}
        </View>
      )}
    </View>
  );
}
const styles = StyleSheet.create({
  box: {
    backgroundColor: "#F4F7FB",
    padding: 13,
    borderRadius: 12,
    gap: 8,
    marginVertical: 10,
  },
  title: { color: "#44576F", fontSize: 12, fontWeight: "700" },
  body: { color: "#718198", fontSize: 12, lineHeight: 18 },
  warning: { color: "#B76A2E", fontSize: 12, lineHeight: 18 },
  row: { flexDirection: "row", justifyContent: "space-between", gap: 8 },
  value: { color: "#44576F", fontSize: 12, fontWeight: "600" },
  allocations: {
    gap: 8,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: "#E2E9F2",
  },
  linkButton: { paddingVertical: 8 },
  link: { color: "#1677D2", fontSize: 12, fontWeight: "600" },
});
