import { StyleSheet, Text, View } from "react-native";
import Svg, { Ellipse, G, Path, Text as SvgText } from "react-native-svg";
import { formatMoneyWithUnits } from "./money";
import {
    pieWedgePath,
    sellerPieSlices,
    type SellerMetric,
    type SellerPeriod,
    type SellerStatisticsRow,
} from "./sellersStatistics";

export default function SellerPieChart({
  sellers,
  period,
  metric,
}: {
  sellers: SellerStatisticsRow[];
  period: SellerPeriod;
  metric: SellerMetric;
}) {
  const slices = sellerPieSlices(sellers, period, metric);
  if (!slices.length)
    return (
      <View style={styles.empty}>
        <Text style={styles.emptyTitle}>Bu davrda ko'rsatkich yo'q</Text>
        <Text style={styles.hint}>Boshqa davr yoki ko'rsatkichni tanlang.</Text>
      </View>
    );
  return (
    <View>
      <View
        accessible
        accessibilityRole="image"
        accessibilityLabel={`Sotuvchilar ulushi: ${slices.map((slice) => `${slice.name} ${(slice.share * 100).toFixed(1)} foiz`).join(", ")}`}
      >
        <Svg width="100%" height={244} viewBox="0 0 320 244">
          <Ellipse cx={168} cy={152} rx={143} ry={76} fill="#E0E7F0" />
          <G transform="translate(0 18)">
            {slices.map((slice) => (
              <Path
                key={slice.id}
                d={pieWedgePath(slice.start, slice.end)}
                fill={slice.sideColor}
              />
            ))}
          </G>
          {slices.map((slice) => (
            <Path
              key={slice.id}
              d={pieWedgePath(slice.start, slice.end)}
              fill={slice.color}
              stroke="#FFFFFF"
              strokeWidth={1}
            />
          ))}
          {slices
            .filter((slice) => slice.share >= 0.08)
            .map((slice) => {
              const angle = (slice.start + slice.end) / 2;
              const single = slices.length === 1;
              return (
                <SvgText
                  key={slice.id}
                  x={single ? 160 : 160 + 91 * Math.cos(angle)}
                  y={single ? 113 : 113 + 57 * Math.sin(angle)}
                  textAnchor="middle"
                  fill="#172536"
                  fontSize={15}
                  fontWeight="700"
                >
                  {Math.round(slice.share * 100)}%
                </SvgText>
              );
            })}
        </Svg>
      </View>
      <View style={styles.legend}>
        {slices.map((slice) => (
          <View key={slice.id} style={styles.legendRow}>
            <View style={[styles.dot, { backgroundColor: slice.color }]} />
            <Text style={styles.name}>{slice.name}</Text>
            <View style={styles.legendValue}>
              <Text style={styles.percent}>
                {slice.share * 100 < 0.1
                  ? "<0.1"
                  : (slice.share * 100).toFixed(1).replace(/\.0$/, "")}
                %
              </Text>
              <Text style={styles.hint}>
                {metric === "count"
                  ? `${slice.value} ta`
                  : formatMoneyWithUnits(slice.value, true)}
              </Text>
            </View>
          </View>
        ))}
      </View>
      {sellers.filter((seller) => seller[period][metric] > 0).length > 6 && (
        <Text style={styles.hint}>
          Qolgan sotuvchilar “Boshqalar”ga jamlangan.
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  empty: {
    minHeight: 180,
    justifyContent: "center",
    alignItems: "center",
    gap: 8,
  },
  emptyTitle: { fontSize: 16, fontWeight: "700", color: "#45586E" },
  hint: { color: "#627184", fontSize: 12, lineHeight: 18 },
  legend: { gap: 12, paddingBottom: 8 },
  legendRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  dot: { width: 12, height: 12, borderRadius: 4 },
  name: { flex: 1, color: "#172536", fontSize: 14 },
  legendValue: { alignItems: "flex-end", flexShrink: 1 },
  percent: { color: "#172536", fontSize: 14, fontWeight: "800" },
});
