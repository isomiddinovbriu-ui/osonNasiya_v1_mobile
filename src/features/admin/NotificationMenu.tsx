import { BlurView } from "expo-blur";
import { router, type Href } from "expo-router";
import { SymbolView } from "expo-symbols";
import { useEffect, type ComponentProps, type RefObject } from "react";
import {
    BackHandler,
    Pressable,
    ScrollView,
    StyleSheet,
    Text,
    View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
export type NotificationCategory = {
  title: string;
  hint: string;
  count: number | null;
  href: string;
  color: string;
  background: string;
  icon: ComponentProps<typeof SymbolView>["name"];
};
export default function NotificationMenu({
  categories,
  blurTarget,
  onClose,
}: {
  categories: NotificationCategory[];
  blurTarget: RefObject<View | null>;
  onClose: () => void;
}) {
  const insets = useSafeAreaInsets();
  useEffect(() => {
    const subscription = BackHandler.addEventListener(
      "hardwareBackPress",
      () => {
        onClose();
        return true;
      },
    );
    return () => subscription.remove();
  }, [onClose]);
  return (
    <View style={styles.overlay} accessibilityViewIsModal>
      <BlurView
        blurTarget={blurTarget}
        blurMethod="dimezisBlurView"
        intensity={65}
        tint="light"
        style={StyleSheet.absoluteFill}
      />
      <Pressable
        style={styles.backdrop}
        onPress={onClose}
        accessibilityRole="button"
        accessibilityLabel="Bildirishnomalarni yopish"
      />
      <View
        style={[
          styles.sheet,
          { paddingBottom: Math.max(insets.bottom, 16), maxHeight: "88%" },
        ]}
      >
        <View style={styles.handle} />
        <View style={styles.header}>
          <View style={{ flex: 1 }}>
            <Text style={styles.title}>Bildirishnomalar</Text>
            <Text style={styles.subtitle}>Kerakli bo'limni tanlang</Text>
          </View>
          <Pressable
            style={styles.close}
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel="Yopish"
          >
            <Text style={styles.closeText}>×</Text>
          </Pressable>
        </View>
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.list}
        >
          {categories.map((item) => (
            <Pressable
              key={item.href}
              style={({ pressed }) => [styles.row, pressed && { opacity: 0.6 }]}
              accessibilityRole="button"
              accessibilityLabel={`${item.title}, ${item.count === null ? "soni olinmadi" : `${item.count} ta`}`}
              onPress={() => {
                onClose();
                router.push(item.href as Href);
              }}
            >
              <View style={[styles.icon, { backgroundColor: item.background }]}>
                <SymbolView name={item.icon} size={23} tintColor={item.color} />
              </View>
              <View style={styles.copy}>
                <Text style={styles.rowTitle}>{item.title}</Text>
                <Text style={styles.hint}>{item.hint}</Text>
              </View>
              {item.count === null ? (
                <Text style={styles.zero}>—</Text>
              ) : item.count > 0 ? (
                <Text
                  style={[
                    styles.count,
                    { color: item.color, backgroundColor: item.background },
                  ]}
                >
                  {item.count > 99 ? "99+" : item.count}
                </Text>
              ) : (
                <Text style={styles.zero}>0</Text>
              )}
              <SymbolView
                name={{
                  ios: "chevron.right",
                  android: "chevron_right",
                  web: "chevron_right",
                }}
                size={17}
                tintColor="#A0ADBD"
              />
            </Pressable>
          ))}
        </ScrollView>
      </View>
    </View>
  );
}
const styles = StyleSheet.create({
  overlay: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    justifyContent: "flex-end",
  },
  backdrop: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: "rgba(23,37,54,0.22)",
  },
  sheet: {
    width: "100%",
    maxWidth: 520,
    alignSelf: "center",
    backgroundColor: "#FFFFFF",
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    paddingHorizontal: 20,
  },
  handle: {
    width: 38,
    height: 4,
    borderRadius: 2,
    backgroundColor: "#D8E0E9",
    alignSelf: "center",
    marginTop: 10,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingTop: 18,
    paddingBottom: 18,
  },
  title: { color: "#172536", fontSize: 23, fontWeight: "800" },
  subtitle: { color: "#8492A5", fontSize: 13, marginTop: 5 },
  close: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "#F1F5F9",
    alignItems: "center",
    justifyContent: "center",
  },
  closeText: { color: "#718198", fontSize: 26 },
  list: { paddingBottom: 8, gap: 4 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    minHeight: 76,
    paddingVertical: 12,
    borderTopWidth: 1,
    borderTopColor: "#F0F3F7",
  },
  icon: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  copy: { flex: 1, gap: 4 },
  rowTitle: { color: "#2C4058", fontSize: 14, fontWeight: "700" },
  hint: { color: "#8492A5", fontSize: 11, lineHeight: 16 },
  count: {
    overflow: "hidden",
    borderRadius: 9,
    paddingHorizontal: 8,
    paddingVertical: 5,
    fontSize: 12,
    fontWeight: "800",
  },
  zero: { color: "#ACB6C3", fontSize: 12 },
});
