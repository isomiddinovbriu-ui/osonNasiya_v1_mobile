import { SymbolView } from "expo-symbols";
import { useMemo, useRef, useState } from "react";
import {
    FlatList,
    Keyboard,
    KeyboardAvoidingView,
    Modal,
    Platform,
    Pressable,
    StyleSheet,
    Text,
    TextInput,
    View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

type Region = { id: string; name: string };
export default function RegionSearchPicker({
  regions,
  value,
  onChange,
  allowAll = true,
}: {
  regions: Region[];
  value: string;
  onChange: (id: string) => void;
  allowAll?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const input = useRef<TextInput>(null);
  const insets = useSafeAreaInsets();
  const selected = regions.find((r) => r.id === value);
  const results = useMemo(() => {
    const query = search.trim().toLocaleLowerCase("uz-UZ");
    return regions.filter((r) =>
      r.name.toLocaleLowerCase("uz-UZ").includes(query),
    );
  }, [regions, search]);
  function close() {
    Keyboard.dismiss();
    setOpen(false);
  }
  function choose(id: string) {
    onChange(id);
    close();
  }
  return (
    <>
      <Pressable
        style={styles.trigger}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={`Hudud: ${selected?.name || (allowAll && !value ? "Barcha hududlar" : "Hududni tanlang")}`}
        onPress={() => {
          setSearch("");
          setOpen(true);
        }}
      >
        <SymbolView
          name={{ ios: "map", android: "location_on", web: "location_on" }}
          size={20}
          tintColor="#1677D2"
        />
        <Text style={styles.triggerText} numberOfLines={1}>
          {selected?.name ||
            (value
              ? "Tanlangan hudud"
              : allowAll
                ? "Barcha hududlar"
                : "Hududni tanlang")}
        </Text>
        <SymbolView
          name={{
            ios: "chevron.down",
            android: "expand_more",
            web: "expand_more",
          }}
          size={20}
          tintColor="#8B9BAF"
        />
      </Pressable>
      <Modal
        visible={open}
        transparent
        animationType="slide"
        onRequestClose={close}
        onShow={() => input.current?.focus()}
      >
        <KeyboardAvoidingView
          style={styles.overlay}
          behavior={Platform.OS === "ios" ? "padding" : undefined}
        >
          <Pressable
            style={styles.backdrop}
            onPress={close}
            accessibilityRole="button"
            accessibilityLabel="Hududlar oynasini yopish"
          />
          <View
            style={[
              styles.sheet,
              {
                paddingBottom: Math.max(insets.bottom, 16),
                marginTop: insets.top + 20,
              },
            ]}
          >
            <View style={styles.handle} />
            <View style={styles.header}>
              <View style={{ flex: 1 }}>
                <Text style={styles.title}>Hududni tanlang</Text>
                <Text style={styles.hint}>
                  {regions.length} ta hudud mavjud
                </Text>
              </View>
              <Pressable
                style={styles.close}
                onPress={close}
                accessibilityRole="button"
                accessibilityLabel="Yopish"
              >
                <Text style={styles.closeText}>×</Text>
              </Pressable>
            </View>
            <View style={styles.searchBox}>
              <SymbolView
                name={{
                  ios: "magnifyingglass",
                  android: "search",
                  web: "search",
                }}
                size={20}
                tintColor="#8B9BAF"
              />
              <TextInput
                ref={input}
                style={styles.search}
                value={search}
                onChangeText={setSearch}
                placeholder="Hudud nomini qidiring..."
                autoCapitalize="none"
                autoCorrect={false}
                accessibilityLabel="Hudud qidirish"
              />
              {!!search && (
                <Pressable
                  style={styles.clear}
                  onPress={() => {
                    setSearch("");
                    input.current?.focus();
                  }}
                  accessibilityRole="button"
                  accessibilityLabel="Qidiruvni tozalash"
                >
                  <Text style={styles.closeText}>×</Text>
                </Pressable>
              )}
            </View>
            <FlatList
              data={results}
              keyExtractor={(r) => r.id}
              extraData={value}
              keyboardShouldPersistTaps="handled"
              keyboardDismissMode="on-drag"
              contentContainerStyle={styles.list}
              ListHeaderComponent={
                allowAll ? (
                  <Pressable
                    style={[styles.item, !value && styles.selected]}
                    onPress={() => choose("")}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: !value }}
                  >
                    <Text style={styles.itemText}>Barcha hududlar</Text>
                    {!value && <Text style={styles.check}>✓</Text>}
                  </Pressable>
                ) : null
              }
              ListEmptyComponent={
                <View style={styles.empty}>
                  <Text style={styles.itemText}>Hudud topilmadi</Text>
                  <Text style={styles.hint}>
                    Boshqa nom bilan qidirib ko'ring.
                  </Text>
                </View>
              }
              renderItem={({ item }) => (
                <Pressable
                  style={[styles.item, value === item.id && styles.selected]}
                  onPress={() => choose(item.id)}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: value === item.id }}
                >
                  <Text style={styles.itemText}>{item.name}</Text>
                  {value === item.id && <Text style={styles.check}>✓</Text>}
                </Pressable>
              )}
            />
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </>
  );
}
const styles = StyleSheet.create({
  trigger: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    minHeight: 52,
    borderWidth: 1,
    borderColor: "#DDE6F0",
    borderRadius: 12,
    paddingHorizontal: 13,
    backgroundColor: "#F8FAFD",
  },
  triggerText: { flex: 1, color: "#526780", fontSize: 14, fontWeight: "600" },
  overlay: {
    flex: 1,
    justifyContent: "flex-end",
    backgroundColor: "rgba(23,37,54,0.35)",
  },
  backdrop: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0 },
  sheet: {
    height: "75%",
    maxHeight: 600,
    backgroundColor: "white",
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 20,
  },
  handle: {
    width: 38,
    height: 4,
    borderRadius: 2,
    backgroundColor: "#DDE5EF",
    alignSelf: "center",
    marginTop: 10,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 18,
  },
  title: { color: "#172536", fontSize: 22, fontWeight: "800" },
  hint: { color: "#8492A5", fontSize: 12, lineHeight: 19, marginTop: 4 },
  close: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: "#F1F5F9",
    alignItems: "center",
    justifyContent: "center",
  },
  closeText: { color: "#8492A5", fontSize: 25 },
  searchBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderWidth: 1,
    borderColor: "#DDE6F0",
    borderRadius: 13,
    paddingLeft: 12,
    paddingRight: 4,
    marginBottom: 12,
  },
  search: { flex: 1, minHeight: 50, color: "#34445A", fontSize: 14 },
  clear: {
    width: 40,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  list: { gap: 6, paddingBottom: 16 },
  item: {
    minHeight: 52,
    borderRadius: 12,
    padding: 14,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  selected: { backgroundColor: "#EAF4FF" },
  itemText: { flex: 1, color: "#526780", fontSize: 14, fontWeight: "600" },
  check: { color: "#1677D2", fontSize: 18, fontWeight: "800" },
  empty: { padding: 20, gap: 4, alignItems: "center" },
});
