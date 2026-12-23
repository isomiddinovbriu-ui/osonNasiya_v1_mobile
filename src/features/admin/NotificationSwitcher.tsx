import { router, type Href } from "expo-router";
import { SymbolView } from "expo-symbols";
import { useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import NotificationShortcuts, { type NotificationKind } from "./NotificationShortcuts";

export default function NotificationSwitcher({ exclude }: { exclude: NotificationKind }) {
  const [open, setOpen] = useState(false);
  const insets = useSafeAreaInsets();
  return <>
    <Pressable style={styles.trigger} onPress={() => setOpen(true)} accessibilityRole="button" accessibilityLabel="Boshqa bildirishnomalar" accessibilityState={{ expanded: open }}>
      <SymbolView name={{ ios: "square.grid.2x2", android: "apps", web: "apps" }} size={20} tintColor="#1677D2" />
      <Text style={styles.triggerText}>Boshqa</Text>
    </Pressable>
    <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
      <View style={styles.overlay}>
        <Pressable style={StyleSheet.absoluteFill} onPress={() => setOpen(false)} accessibilityRole="button" accessibilityLabel="Bildirishnomalar menyusini yopish" />
        <View style={[styles.sheet, { marginTop: insets.top + 16, paddingBottom: Math.max(insets.bottom, 16) }]} accessibilityViewIsModal>
          <View style={styles.header}>
            <Text style={styles.title} accessibilityRole="header">Boshqa bildirishnomalar</Text>
            <Pressable style={styles.close} onPress={() => setOpen(false)} accessibilityRole="button" accessibilityLabel="Yopish"><Text style={styles.closeText}>×</Text></Pressable>
          </View>
          <ScrollView contentContainerStyle={styles.list} showsVerticalScrollIndicator={false}>
            {open && <NotificationShortcuts exclude={exclude} onNavigate={href => { setOpen(false); router.replace(href as Href); }} />}
          </ScrollView>
        </View>
      </View>
    </Modal>
  </>;
}

const styles = StyleSheet.create({
  trigger: { minHeight: 44, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingHorizontal: 12, borderRadius: 12, backgroundColor: "#EAF4FF" },
  triggerText: { color: "#1677D2", fontSize: 13, fontWeight: "700" },
  overlay: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(23,37,54,0.38)" },
  sheet: { maxHeight: "85%", width: "100%", maxWidth: 540, alignSelf: "center", backgroundColor: "#F6F8FB", borderTopLeftRadius: 24, borderTopRightRadius: 24 },
  header: { flexDirection: "row", alignItems: "center", gap: 12, padding: 18 },
  title: { flex: 1, color: "#172536", fontSize: 20, fontWeight: "800" },
  close: { width: 44, height: 44, alignItems: "center", justifyContent: "center", borderRadius: 22, backgroundColor: "#E8EDF3" },
  closeText: { color: "#627184", fontSize: 26 },
  list: { paddingHorizontal: 18, paddingBottom: 8 },
});
