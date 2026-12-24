import { router, useFocusEffect, type Href } from "expo-router";
import { SymbolView } from "expo-symbols";
import { useCallback, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { apiRequest } from "./api";
import { type Assignment } from "./assignments";
import { formatMoney } from "./customers";
import { formatPlanDate, getDailyPlans, tashkentToday } from "./dailyPlans";
import { getStoredToken } from "./session";

type OpenPlan = {
  id: string;
  kind: "personal" | "assigned";
  title: string;
  region: string;
  amount: number;
  count: number;
  status: string;
};
export default function CollectorOpenPlans({
  userId,
  refreshKey,
}: {
  userId: string;
  refreshKey: number;
}) {
  const [rows, setRows] = useState<OpenPlan[]>([]);
  const [loading, setLoading] = useState(true);
  const [errors, setErrors] = useState<string[]>([]);
  const [expanded, setExpanded] = useState(false);
  const [date, setDate] = useState(tashkentToday);
  useFocusEffect(
    useCallback(() => {
      void refreshKey;
      let active = true;
      async function load() {
        const today = tashkentToday();
        setDate(today);
        setLoading(true);
        setErrors([]);
        try {
          const token = await getStoredToken();
          if (!token) return;
          const headers = { Authorization: `Bearer ${token}` };
          const assignedPlans = async () => {
            const all: Assignment[] = [];
            let page = 1;
            let total = 0;
            do {
              const result = await apiRequest<{
                assignments: Assignment[];
                total: number;
              }>(
                `/assignments?from=${today}&to=${today}&page=${page}&limit=100`,
                { headers },
              );
              all.push(...result.assignments);
              total = result.total;
              if (!result.assignments.length) break;
              page++;
            } while (all.length < total && active);
            return all;
          };
          const [personal, assigned, regions] = await Promise.allSettled([
            getDailyPlans(token, `?date=${today}`),
            assignedPlans(),
            apiRequest<{ regions: { id: string; name: string }[] }>(
              "/regions",
              { headers },
            ),
          ]);
          if (!active) return;
          const regionName = (id: string) =>
            regions.status === "fulfilled"
              ? regions.value.regions.find((r) => r.id === id)?.name ||
                "Hudud nomi topilmadi"
              : "Hudud nomi topilmadi";
          const next: OpenPlan[] = [];
          if (personal.status === "fulfilled")
            for (const plan of personal.value.plans) {
              if (
                plan.ownerId === userId &&
                plan.date === today &&
                plan.status === "open"
              )
                next.push({
                  id: plan.id,
                  kind: "personal",
                  title: regionName(plan.regionId),
                  region: "Shaxsiy kunlik reja",
                  amount: plan.totalAmount,
                  count: plan.paymentCount,
                  status: "Ochiq",
                });
            }
          if (assigned.status === "fulfilled")
            for (const plan of assigned.value) {
              const member = plan.participants.find(
                (p) => p.employeeId === userId,
              );
              if (member && plan.date === today && plan.status === "scheduled")
                next.push({
                  id: plan.id,
                  kind: "assigned",
                  title: plan.title,
                  region: regionName(plan.regionId),
                  amount: plan.totalAmount,
                  count: plan.paymentCount,
                  status: member.finishedAt
                    ? "Yakunlangan · ochiq"
                    : member.startedAt
                      ? "Boshlangan"
                      : "Boshlash kutilmoqda",
                });
            }
          setRows(next);
          setErrors([
            ...(personal.status === "rejected"
              ? ["Shaxsiy rejalar yuklanmadi."]
              : []),
            ...(assigned.status === "rejected"
              ? ["Boshliq rejalari yuklanmadi."]
              : []),
          ]);
        } catch {
          if (active) setErrors(["Ochiq rejalar yuklanmadi."]);
        } finally {
          if (active) setLoading(false);
        }
      }
      void load();
      const timer = setInterval(() => {
        if (active) void load();
      }, 60000);
      return () => {
        active = false;
        clearInterval(timer);
      };
    }, [userId, refreshKey]),
  );
  return (
    <View style={styles.section}>
      <View style={styles.heading}>
        <View style={{ flex: 1, gap: 4 }}>
          <Text style={styles.title}>Bugungi ochiq rejalar</Text>
          <Text style={styles.hint}>{formatPlanDate(date)}</Text>
        </View>
        <Text style={styles.count}>{loading ? "…" : rows.length}</Text>
      </View>
      {loading && !rows.length && (
        <Text style={styles.hint}>Rejalar yuklanmoqda...</Text>
      )}
      {errors.map((message) => (
        <Text key={message} style={styles.error}>
          {message}
        </Text>
      ))}
      {(expanded ? rows : rows.slice(0, 3)).map((plan) => (
        <Pressable
          key={`${plan.kind}-${plan.id}`}
          style={styles.card}
          accessibilityRole="button"
          onPress={() =>
            router.push(
              `${plan.kind === "personal" ? "/daily-plans" : "/assignments"}?id=${encodeURIComponent(plan.id)}` as Href,
            )
          }
        >
          <View style={styles.row}>
            <View
              style={[
                styles.icon,
                plan.kind === "assigned" && styles.assignedIcon,
              ]}
            >
              <SymbolView
                name={{
                  ios: "calendar",
                  android: "event_note",
                  web: "event_note",
                }}
                size={23}
                tintColor={plan.kind === "personal" ? "#188064" : "#2369B5"}
              />
            </View>
            <View style={styles.copy}>
              <Text style={styles.planTitle}>{plan.title}</Text>
              <Text style={styles.hint}>{plan.region}</Text>
            </View>
            <SymbolView
              name={{
                ios: "chevron.right",
                android: "chevron_right",
                web: "chevron_right",
              }}
              size={18}
              tintColor="#93A4B8"
            />
          </View>
          <View style={styles.footer}>
            <Text
              style={[
                styles.status,
                plan.kind === "assigned" && styles.assignedStatus,
              ]}
            >
              {plan.kind === "assigned"
                ? `Boshliq rejasi · ${plan.status}`
                : plan.status}
            </Text>
            <Text style={styles.amount}>{formatMoney(plan.amount)}</Text>
          </View>
          <Text style={styles.small}>
            {plan.count} ta to'lov · Rejani ochish uchun bosing
          </Text>
        </Pressable>
      ))}
      {!loading && !errors.length && !rows.length && (
        <View style={styles.empty}>
          <Text style={styles.hint}>Bugun ochiq rejangiz yo'q.</Text>
          <Pressable
            style={styles.linkButton}
            onPress={() => router.push("/daily-plans")}
            accessibilityRole="button"
          >
            <Text style={styles.link}>Shaxsiy reja ochish ›</Text>
          </Pressable>
        </View>
      )}
      {rows.length > 3 && (
        <Pressable
          onPress={() => setExpanded((v) => !v)}
          style={styles.linkButton}
        >
          <Text style={styles.link}>
            {expanded ? "Yig'ish" : `Barcha ochiq rejalar (${rows.length})`}
          </Text>
        </Pressable>
      )}
    </View>
  );
}
const styles = StyleSheet.create({
  section: { marginBottom: 24, gap: 10 },
  heading: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginBottom: 2,
  },
  title: { color: "#26394E", fontSize: 17, fontWeight: "800" },
  hint: { color: "#8292A6", fontSize: 12, lineHeight: 18 },
  count: {
    overflow: "hidden",
    color: "#188064",
    fontSize: 14,
    fontWeight: "800",
    backgroundColor: "#E3F5EE",
    borderRadius: 10,
    paddingVertical: 7,
    paddingHorizontal: 12,
  },
  card: {
    backgroundColor: "white",
    borderWidth: 1,
    borderColor: "#DAE9E2",
    borderRadius: 16,
    padding: 14,
    gap: 12,
  },
  row: { flexDirection: "row", alignItems: "center", gap: 11 },
  icon: {
    width: 42,
    height: 42,
    borderRadius: 13,
    backgroundColor: "#E3F5EE",
    alignItems: "center",
    justifyContent: "center",
  },
  assignedIcon: { backgroundColor: "#EAF4FF" },
  copy: { flex: 1, gap: 4 },
  planTitle: { color: "#34445A", fontSize: 15, fontWeight: "700" },
  footer: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: 8,
  },
  status: {
    overflow: "hidden",
    color: "#188064",
    backgroundColor: "#EDF8F2",
    borderRadius: 7,
    paddingHorizontal: 8,
    paddingVertical: 5,
    fontSize: 10,
    fontWeight: "700",
  },
  assignedStatus: { color: "#2369B5", backgroundColor: "#EAF4FF" },
  amount: { color: "#44576F", fontSize: 14, fontWeight: "700" },
  small: { color: "#98A5B6", fontSize: 10 },
  error: { color: "#BE663E", fontSize: 12 },
  empty: {
    borderWidth: 1,
    borderColor: "#E4EAF1",
    borderRadius: 14,
    backgroundColor: "white",
    padding: 14,
  },
  linkButton: { minHeight: 42, justifyContent: "center" },
  link: { color: "#1677D2", fontSize: 12, fontWeight: "700" },
});
