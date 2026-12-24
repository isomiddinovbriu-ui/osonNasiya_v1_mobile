import { Modal, Pressable, ScrollView, Text, View } from "react-native";
import { type AssignmentChoice } from "./assignments";
export default function AssignmentSelection({
  choices,
  onSelect,
  onClose,
}: {
  choices: AssignmentChoice[] | null;
  onSelect: (id: string) => void;
  onClose: () => void;
}) {
  return (
    <Modal
      visible={choices !== null}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <View
        style={{
          flex: 1,
          justifyContent: "center",
          padding: 24,
          backgroundColor: "rgba(23,37,54,0.45)",
        }}
      >
        <View
          style={{
            borderRadius: 20,
            padding: 20,
            backgroundColor: "white",
            maxHeight: "80%",
          }}
        >
          <Text style={{ fontSize: 20, fontWeight: "700", marginBottom: 12 }}>
            To'lov rejasini tanlang
          </Text>
          <ScrollView>
            {choices?.map((item) => (
              <Pressable
                key={item.id}
                onPress={() => onSelect(item.id)}
                accessibilityRole="button"
                style={{
                  paddingVertical: 16,
                  borderBottomWidth: 1,
                  borderColor: "#E4EAF1",
                }}
              >
                <Text style={{ fontWeight: "700" }}>{item.title}</Text>
                <Text>{item.date}</Text>
              </Pressable>
            ))}
          </ScrollView>
          <Pressable
            onPress={onClose}
            accessibilityRole="button"
            style={{ padding: 16 }}
          >
            <Text>Bekor qilish</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}
