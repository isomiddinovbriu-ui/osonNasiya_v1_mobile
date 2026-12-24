import { router, type Href } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import {
    FlatList,
    Pressable,
    StyleSheet,
    Text,
    TextInput,
    View,
} from "react-native";
import { ApiError, apiRequest, getAuthSession } from "./api";
import LoadingMark from "./LoadingMark";
import { deleteStoredToken, getStoredToken } from "./session";

type Item = {
  id: string;
  organizationId?: string;
  name: string;
  title?: string;
  universalId?: string;
  description?: string;
};
type Tab = "products" | "categories" | "regions";

export default function GlobalCatalogPage() {
  const [tab, setTab] = useState<Tab>("products");
  const [query, setQuery] = useState("");
  const [organizations, setOrganizations] = useState<Record<string, string>>(
    {},
  );
  const [products, setProducts] = useState<Item[]>([]);
  const [categories, setCategories] = useState<Item[]>([]);
  const [regions, setRegions] = useState<Item[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      setError("");
      try {
        const token = await getStoredToken();
        if (!token) {
          router.replace("/");
          return;
        }
        const headers = { Authorization: `Bearer ${token}` };
        const session = await getAuthSession({ headers });
        if (session.user.role !== "super_admin") {
          router.replace("/");
          return;
        }
        const [orgs, productResult, categoryResult, regionResult] =
          await Promise.all([
            apiRequest<{ organizations: { id: string; name: string }[] }>(
              "/organizations",
              { headers },
            ),
            apiRequest<{ products: Item[] }>("/products", { headers }),
            apiRequest<{ categories: Item[] }>("/product-categories", {
              headers,
            }),
            apiRequest<{ regions: Item[] }>("/regions", { headers }),
          ]);
        if (active) {
          setOrganizations(
            Object.fromEntries(
              orgs.organizations.map((item) => [item.id, item.name]),
            ),
          );
          setProducts(productResult.products);
          setCategories(categoryResult.categories);
          setRegions(regionResult.regions);
        }
      } catch (cause) {
        if (cause instanceof ApiError && cause.status === 401) {
          await deleteStoredToken();
          router.replace("/");
        } else if (active)
          setError(
            cause instanceof Error ? cause.message : "Ma'lumotlar yuklanmadi.",
          );
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [refreshKey]);

  const data =
    tab === "products" ? products : tab === "categories" ? categories : regions;
  const filtered = useMemo(
    () =>
      data.filter((item) => {
        const text =
          `${item.name} ${item.title ?? ""} ${item.universalId ?? ""} ${organizations[item.organizationId ?? ""] ?? ""}`.toLocaleLowerCase(
            "uz-UZ",
          );
        return text.includes(query.trim().toLocaleLowerCase("uz-UZ"));
      }),
    [data, organizations, query],
  );

  return (
    <View style={styles.screen}>
      <FlatList
        data={filtered}
        keyExtractor={(item) => item.id}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.content}
        ListHeaderComponent={
          <>
            <Pressable
              onPress={() => router.back()}
              style={styles.back}
              accessibilityRole="button"
            >
              <Text style={styles.link}>‹ Orqaga</Text>
            </Pressable>
            <Text style={styles.eyebrow}>UMUMIY KO'RINISH</Text>
            <Text style={styles.title}>Katalog va hududlar</Text>
            <Text style={styles.subtitle}>
              Barcha tashkilotlar ma'lumotlari. Ushbu sahifa faqat ko'rish
              uchun.
            </Text>
            <View style={styles.tabs}>
              {(
                [
                  ["products", "Mahsulotlar"],
                  ["categories", "Guruhlar"],
                  ["regions", "Hududlar"],
                ] as const
              ).map(([value, label]) => (
                <Pressable
                  key={value}
                  style={[styles.tab, tab === value && styles.selectedTab]}
                  onPress={() => {
                    setTab(value);
                    setQuery("");
                  }}
                  accessibilityRole="button"
                  accessibilityState={{ selected: tab === value }}
                >
                  <Text
                    style={[
                      styles.tabText,
                      tab === value && styles.selectedText,
                    ]}
                  >
                    {label}
                  </Text>
                </Pressable>
              ))}
            </View>
            {tab === "regions" && (
              <Pressable
                onPress={() => router.push("/regions/history" as Href)}
                style={styles.reload}
                accessibilityRole="button"
              >
                <Text style={styles.link}>Hududlar amallari tarixi ›</Text>
              </Pressable>
            )}
            <TextInput
              style={styles.search}
              value={query}
              onChangeText={setQuery}
              placeholder="Nom yoki tashkilot bo'yicha qidirish"
              autoCorrect={false}
            />
            {!!error && (
              <Text style={styles.error} accessibilityRole="alert">
                {error}
              </Text>
            )}
            {loading && (
              <View style={styles.loading}>
                <LoadingMark size={72} />
              </View>
            )}
            {!loading && (
              <Pressable
                onPress={() => setRefreshKey((value) => value + 1)}
                style={styles.reload}
                accessibilityRole="button"
              >
                <Text style={styles.link}>Yangilash</Text>
              </Pressable>
            )}
            {!loading && filtered.length === 0 && (
              <Text style={styles.empty}>Ma'lumot topilmadi.</Text>
            )}
          </>
        }
        renderItem={({ item }) => (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>{item.name}</Text>
            {!!item.title && <Text style={styles.detail}>{item.title}</Text>}
            {!!item.universalId && (
              <Text style={styles.detail}>Kod: {item.universalId}</Text>
            )}
            {!!item.description && (
              <Text style={styles.detail}>{item.description}</Text>
            )}
            <Text style={styles.organization}>
              {organizations[item.organizationId ?? ""] ??
                "Eski, biriktirilmagan yozuv"}
            </Text>
            {tab === "regions" && (
              <Pressable
                onPress={() =>
                  router.push({
                    pathname: "/regions/history",
                    params: { regionId: item.id, regionName: item.name },
                  } as Href)
                }
                style={styles.reload}
                accessibilityRole="button"
              >
                <Text style={styles.link}>Hudud tarixini ko'rish ›</Text>
              </Pressable>
            )}
          </View>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#F6F8FB" },
  content: { paddingHorizontal: 20, paddingTop: 56, paddingBottom: 48 },
  back: { alignSelf: "flex-start", paddingVertical: 10, marginBottom: 10 },
  link: { color: "#1677D2", fontSize: 15, fontWeight: "700" },
  eyebrow: {
    color: "#1677D2",
    fontSize: 12,
    fontWeight: "800",
    letterSpacing: 1.5,
  },
  title: { color: "#172536", fontSize: 30, fontWeight: "800", marginTop: 8 },
  subtitle: {
    color: "#627184",
    fontSize: 15,
    lineHeight: 22,
    marginTop: 8,
    marginBottom: 20,
  },
  tabs: { flexDirection: "row", gap: 7, marginBottom: 14 },
  tab: {
    flex: 1,
    borderWidth: 1,
    borderColor: "#CCD7E3",
    borderRadius: 10,
    paddingVertical: 10,
    alignItems: "center",
  },
  selectedTab: { backgroundColor: "#1677D2", borderColor: "#1677D2" },
  tabText: { color: "#33465C", fontSize: 12, fontWeight: "700" },
  selectedText: { color: "#FFFFFF" },
  search: {
    borderWidth: 1,
    borderColor: "#CCD7E3",
    borderRadius: 10,
    minHeight: 48,
    backgroundColor: "#FFFFFF",
    paddingHorizontal: 12,
    fontSize: 15,
    marginBottom: 10,
  },
  loading: { alignItems: "center", paddingVertical: 32 },
  reload: { alignSelf: "flex-start", paddingVertical: 10, marginBottom: 4 },
  error: { color: "#B42331", marginVertical: 12 },
  empty: { color: "#627184", textAlign: "center", paddingVertical: 24 },
  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#E3E9F0",
    padding: 16,
    marginTop: 10,
  },
  cardTitle: { color: "#172536", fontSize: 16, fontWeight: "700" },
  detail: { color: "#627184", marginTop: 5, lineHeight: 20 },
  organization: {
    color: "#1677D2",
    marginTop: 8,
    fontSize: 13,
    fontWeight: "700",
  },
});
