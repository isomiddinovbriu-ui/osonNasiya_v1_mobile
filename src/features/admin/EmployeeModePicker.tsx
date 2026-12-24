import { Image } from "expo-image";
import { SymbolView } from "expo-symbols";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { EmployeeMode } from "./api";
import FullScreenLoading from "./FullScreenLoading";

const modes = [
  {
    mode: "product_creator",
    title: "Mahsulot yaratuvchi",
    description: "Katalog va mahsulotlarni boshqarish",
    color: "#7654B5",
    background: "#F0EAFC",
    icon: {
      ios: "shippingbox.fill",
      android: "inventory_2",
      web: "inventory_2",
    },
  },
  {
    mode: "sotuvchi",
    title: "Sotuvchi",
    description: "Mijozlar va savdolar bilan ishlash",
    color: "#BA6B1F",
    background: "#FFF0DE",
    icon: { ios: "bag.fill", android: "storefront", web: "storefront" },
  },
  {
    mode: "yiguvchi",
    title: "Yig'uvchi",
    description: "To'lovlarni yig'ish va kunlik rejalar",
    color: "#188064",
    background: "#E3F5EE",
    icon: { ios: "creditcard.fill", android: "payments", web: "payments" },
  },
] as const;

type Props = {
  name: string;
  availableModes: EmployeeMode[];
  activeMode: EmployeeMode | null;
  pendingMode: EmployeeMode | null;
  error: string;
  onSelect: (mode: EmployeeMode) => void;
  onCancel?: () => void;
  onSignOut: () => void;
};

export default function EmployeeModePicker({
  name,
  availableModes,
  activeMode,
  pendingMode,
  error,
  onSelect,
  onCancel,
  onSignOut,
}: Props) {
  const insets = useSafeAreaInsets();
  const busy = pendingMode !== null;
  return (
    <FullScreenLoading active={busy} message="Hisobga kirilmoqda…">
      <ScrollView
        style={styles.screen}
        contentContainerStyle={[
          styles.content,
          { paddingTop: insets.top + 24, paddingBottom: insets.bottom + 24 },
        ]}
      >
        {onCancel && (
          <Pressable
            onPress={onCancel}
            disabled={busy}
            style={styles.back}
            accessibilityRole="button"
          >
            <Text style={styles.link}>‹ Orqaga</Text>
          </Pressable>
        )}
        <View style={styles.brandHeader}>
          <Image
            source={require("../../../assets/images/brand-mark.png")}
            style={styles.logo}
            contentFit="contain"
            accessibilityLabel="OsonNasiya logosi"
          />
          {availableModes.includes("product_creator") && (
            <Pressable
              onPress={() => onSelect("product_creator")}
              disabled={busy}
              accessibilityRole="button"
              accessibilityLabel="Mahsulot yaratuvchi sifatida kirish"
              accessibilityState={{
                disabled: busy,
                busy: pendingMode === "product_creator",
                selected: activeMode === "product_creator",
              }}
              style={({ pressed }) => [
                styles.productShortcut,
                activeMode === "product_creator" &&
                  styles.productShortcutSelected,
                (pressed || (busy && pendingMode !== "product_creator")) &&
                  styles.dimmed,
              ]}
            >
              <SymbolView name={modes[0].icon} tintColor="#7654B5" size={19} />
              <View style={styles.productShortcutCopy}>
                <Text style={styles.productShortcutText}>
                  Mahsulot yaratuvchi
                </Text>
                {activeMode === "product_creator" && (
                  <Text style={styles.productShortcutCurrent}>
                    Hozirgi xolatdagi rolingiz
                  </Text>
                )}
              </View>
              <SymbolView
                name={{
                  ios: "chevron.right",
                  android: "chevron_right",
                  web: "chevron_right",
                }}
                tintColor="#8B99AA"
                size={16}
              />
            </Pressable>
          )}
        </View>
        <Text style={styles.brand}>OsonNasiya</Text>
        <Text style={styles.greeting}>Salom, {name}</Text>
        <Text style={styles.title}>Ish rolini tanlang</Text>
        <Text style={styles.subtitle}>
          Qaysi vazifada ishlamoqchisiz? Tanlangan rolning bo'limlari va
          imkoniyatlari ochiladi.
        </Text>
        <View style={styles.cards}>
          {modes
            .filter(
              ({ mode }) =>
                mode !== "product_creator" && availableModes.includes(mode),
            )
            .map((item) => (
              <Pressable
                key={item.mode}
                onPress={() => onSelect(item.mode)}
                disabled={busy}
                accessibilityRole="button"
                accessibilityLabel={`${item.title} sifatida kirish`}
                accessibilityState={{
                  disabled: busy,
                  busy: pendingMode === item.mode,
                  selected: activeMode === item.mode,
                }}
                style={({ pressed }) => [
                  styles.card,
                  activeMode === item.mode && { borderColor: item.color },
                  (pressed || (busy && pendingMode !== item.mode)) &&
                    styles.dimmed,
                ]}
              >
                <View
                  style={[styles.icon, { backgroundColor: item.background }]}
                >
                  <SymbolView
                    name={item.icon}
                    tintColor={item.color}
                    size={25}
                  />
                </View>
                <View style={styles.copy}>
                  <Text style={styles.cardTitle}>{item.title}</Text>
                  <Text style={styles.description}>{item.description}</Text>
                  {activeMode === item.mode && (
                    <Text style={[styles.current, { color: item.color }]}>
                      Hozirgi xolatdagi rolingiz
                    </Text>
                  )}
                </View>
                <SymbolView
                  name={{
                    ios: "chevron.right",
                    android: "chevron_right",
                    web: "chevron_right",
                  }}
                  tintColor="#8B99AA"
                  size={21}
                />
              </Pressable>
            ))}
        </View>
        {availableModes.length === 0 && (
          <Text style={styles.error}>
            Hisobingizga ish rollari biriktirilmagan. Boshliq bilan bog'laning.
          </Text>
        )}
        {!!error && (
          <Text style={styles.error} accessibilityRole="alert">
            {error}
          </Text>
        )}
        <Pressable
          onPress={onSignOut}
          disabled={busy}
          style={styles.signOut}
          accessibilityRole="button"
        >
          <Text style={styles.signOutText}>Hisobdan chiqish</Text>
        </Pressable>
      </ScrollView>
    </FullScreenLoading>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#F6F8FB" },
  content: {
    flexGrow: 1,
    paddingHorizontal: 20,
    width: "100%",
    maxWidth: 560,
    alignSelf: "center",
  },
  brandHeader: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 12,
    marginBottom: 12,
  },
  logo: { width: 112, height: 112 },
  productShortcut: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    flexShrink: 1,
    maxWidth: 184,
    minHeight: 46,
    paddingHorizontal: 10,
    paddingVertical: 10,
    marginTop: 8,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#E4EAF1",
    backgroundColor: "#FFFFFF",
  },
  productShortcutSelected: {
    borderColor: "#7654B5",
    backgroundColor: "#F7F3FC",
  },
  productShortcutCopy: { flexShrink: 1 },
  productShortcutText: {
    color: "#627184",
    fontSize: 12,
    lineHeight: 17,
    fontWeight: "600",
  },
  productShortcutCurrent: { color: "#7654B5", fontSize: 11, marginTop: 3 },
  back: {
    alignSelf: "flex-start",
    minHeight: 44,
    justifyContent: "center",
    marginBottom: 16,
  },
  link: { color: "#1677D2", fontSize: 15, fontWeight: "600" },
  brand: {
    color: "#1677D2",
    fontSize: 17,
    fontWeight: "800",
    marginBottom: 30,
  },
  greeting: { color: "#627184", fontSize: 15, marginBottom: 8 },
  title: { color: "#172536", fontSize: 28, fontWeight: "800" },
  subtitle: { color: "#627184", fontSize: 14, lineHeight: 22, marginTop: 10 },
  cards: { gap: 12, marginTop: 28 },
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    padding: 16,
    borderRadius: 16,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#E4EAF1",
    minHeight: 96,
  },
  icon: {
    width: 48,
    height: 48,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  copy: { flex: 1, minWidth: 0 },
  cardTitle: { color: "#172536", fontSize: 16, fontWeight: "700" },
  description: { color: "#627184", fontSize: 13, lineHeight: 19, marginTop: 5 },
  current: { fontSize: 12, fontWeight: "600", marginTop: 5 },
  dimmed: { opacity: 0.6 },
  error: { color: "#C3333D", fontSize: 14, lineHeight: 21, marginTop: 18 },
  signOut: {
    alignSelf: "center",
    paddingVertical: 14,
    paddingHorizontal: 24,
    minHeight: 48,
    marginTop: 24,
    borderRadius: 12,
    backgroundColor: "#D33B45",
    alignItems: "center",
    justifyContent: "center",
  },
  signOutText: { color: "#FFFFFF", fontSize: 14, fontWeight: "700" },
});
