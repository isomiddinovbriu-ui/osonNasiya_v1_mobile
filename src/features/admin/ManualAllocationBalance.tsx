import { SymbolView } from "expo-symbols";
import { StyleSheet, Text, View } from "react-native";
import { formatMoney } from "./customers";

export default function ManualAllocationBalance({
  amount,
  amounts,
  compact = false,
}: {
  amount: number;
  amounts: Record<string, string>;
  compact?: boolean;
}) {
  const allocated = Object.values(amounts).reduce((total, value) => total + (Number(value) || 0), 0);
  const remaining = amount - allocated;
  const color = remaining < 0 ? "#C3333D" : remaining === 0 ? "#23815A" : "#A76508";

  return (
    <View
      style={[
        styles.panel,
        remaining === 0 && styles.complete,
        remaining < 0 && styles.over,
        compact && styles.compact,
      ]}
      accessibilityLiveRegion="polite"
    >
      {compact && (
        <SymbolView
          name={remaining < 0
            ? { ios: "exclamationmark.circle.fill", android: "error", web: "error" }
            : remaining === 0
              ? { ios: "checkmark.circle.fill", android: "check_circle", web: "check_circle" }
              : { ios: "banknote", android: "payments", web: "payments" }}
          tintColor={color}
          size={22}
          accessibilityElementsHidden
          importantForAccessibility="no"
        />
      )}
      <View style={[styles.copy, compact && styles.compactCopy]}>
        {!compact && <>
          <Text style={styles.hint}>{`Kiritilgan summa: ${formatMoney(amount)}`}</Text>
          <Text style={styles.hint}>{`Taqsimlangan: ${formatMoney(allocated)}`}</Text>
        </>}
        <Text style={[styles.balance, { color }]}>
          {remaining > 0
            ? compact ? `Qoldi: ${formatMoney(remaining)}` : `Kiritgan pulingizdan ${formatMoney(remaining)} qoldi.`
            : remaining < 0
              ? `${formatMoney(Math.abs(remaining))} ortiqcha taqsimlandi.`
              : compact ? "To'liq taqsimlandi" : "Kiritgan pulingiz to'liq taqsimlandi."}
        </Text>
        {compact && <Text style={styles.hint}>{`${formatMoney(allocated)} / ${formatMoney(amount)} taqsimlandi`}</Text>}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { padding: 12, borderRadius: 12, borderWidth: 1, borderColor: "#F3D49C", backgroundColor: "#FFF7E8" },
  complete: { borderColor: "#BFE7D1", backgroundColor: "#EBF7F0" },
  over: { borderColor: "#FECACA", backgroundColor: "#FEF2F2" },
  compact: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 8 },
  copy: { gap: 4 },
  compactCopy: { flex: 1 },
  hint: { color: "#718198", fontSize: 12, lineHeight: 18 },
  balance: { fontSize: 14, fontWeight: "700", lineHeight: 21 },
});
