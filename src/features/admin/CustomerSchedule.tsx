import { StyleSheet, Text, View } from "react-native";
import { type Customer, formatContractDate, formatMoney } from "./customers";
export default function CustomerSchedule({ customer }: { customer: Customer }) {
  const overdue = customer.isOverdue || customer.isContractOverdue;
  return (
    <View style={styles.card}>
      <View style={styles.header}>
        <Text style={styles.title}>To'lov jadvali</Text>
        <Text style={[styles.badge, overdue && styles.overdue]}>
          {customer.remainingBalance <= 0
            ? "To'liq to'langan"
            : customer.isContractOverdue
              ? "Shartnoma muddati o'tgan"
              : customer.isOverdue
                ? `${customer.daysOverdue ?? 0} kun kechikkan`
                : "Amaldagi shartnoma"}
        </Text>
      </View>
      {customer.paymentDay != null && (
        <View style={styles.day}>
          <Text style={styles.dayNumber}>{customer.paymentDay}</Text>
          <View style={{ flex: 1 }}>
            <Text style={styles.dayTitle}>Har oyning to'lov kuni</Text>
            <Text style={styles.hint}>Qisqa oylarda oxirgi kun olinadi</Text>
          </View>
        </View>
      )}
      <View style={styles.row}>
        <Text style={styles.label}>Nasiya muddati</Text>
        <Text style={styles.value}>{customer.termMonths} oy</Text>
      </View>
      {!!customer.firstPaymentDate && (
        <View style={styles.row}>
          <Text style={styles.label}>Birinchi to'lov</Text>
          <Text style={styles.value}>
            {formatContractDate(customer.firstPaymentDate)}
          </Text>
        </View>
      )}
      {!!customer.contractEndDate && (
        <View style={styles.row}>
          <Text style={styles.label}>Oxirgi to'lov muddati</Text>
          <Text style={styles.value}>
            {formatContractDate(customer.contractEndDate)}
          </Text>
        </View>
      )}
      {customer.dueAmount != null && (
        <View style={styles.row}>
          <Text style={styles.label}>Muddati kelgan qarz</Text>
          <Text style={[styles.value, overdue && styles.error]}>
            {formatMoney(customer.dueAmount)}
          </Text>
        </View>
      )}
    </View>
  );
}
const styles = StyleSheet.create({
  card: {
    padding: 16,
    borderRadius: 16,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#E4EAF1",
    gap: 12,
    marginVertical: 12,
  },
  header: { gap: 8, alignItems: "flex-start" },
  title: { color: "#172536", fontSize: 17, fontWeight: "700" },
  badge: {
    color: "#247253",
    backgroundColor: "#EAF6EF",
    fontSize: 11,
    fontWeight: "600",
    padding: 7,
    borderRadius: 8,
    overflow: "hidden",
  },
  overdue: { color: "#BE4A35", backgroundColor: "#FFF0E9" },
  day: {
    flexDirection: "row",
    alignItems: "center",
    gap: 13,
    backgroundColor: "#F0F6FF",
    borderRadius: 12,
    padding: 12,
  },
  dayNumber: { color: "#1677D2", fontSize: 30, fontWeight: "800" },
  dayTitle: { color: "#3C5778", fontSize: 13, fontWeight: "700" },
  hint: { color: "#8191A6", fontSize: 11, marginTop: 4 },
  row: { flexDirection: "row", justifyContent: "space-between", gap: 12 },
  label: { color: "#7A899C", fontSize: 12, flex: 1 },
  value: {
    color: "#34445A",
    fontSize: 13,
    fontWeight: "600",
    flex: 1,
    textAlign: "right",
  },
  error: { color: "#BE4A35" },
});
