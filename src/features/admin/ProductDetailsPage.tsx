import { Image } from "expo-image";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { SymbolView } from "expo-symbols";
import { useCallback, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ApiError, getAuthSession } from "./api";
import { formatDate } from "./customers";
import FullScreenLoading from "./FullScreenLoading";
import LoadingMark from "./LoadingMark";
import { formatMoneyDigits, formatMoneyWithUnits } from "./money";
import {
    formatProductWarranty,
    getProductDetails,
    productImageSource,
    type ProductDetails,
} from "./productDetails";
import { PullRefreshControl } from "./PullRefresh";
import { deleteStoredToken, getStoredToken } from "./session";

export default function ProductDetailsPage() {
  const params = useLocalSearchParams<{
    productId?: string;
    productName?: string;
    universalId?: string;
  }>();
  const productId =
    typeof params.productId === "string" ? params.productId : "";
  const insets = useSafeAreaInsets();
  const [product, setProduct] = useState<ProductDetails | null>(null);
  const [token, setToken] = useState("");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [error, setError] = useState("");
  const [notFound, setNotFound] = useState(false);

  useFocusEffect(
    useCallback(() => {
      void refreshKey;
      let active = true;
      setLoading(true);
      setProduct(null);
      setError("");
      setNotFound(false);
      void (async () => {
        try {
          if (!/^[a-f\d]{24}$/i.test(productId))
            throw new Error("Mahsulot ID noto'g'ri.");
          const access = await getStoredToken();
          if (!access) {
            router.replace("/");
            return;
          }
          const session = await getAuthSession({
            headers: { Authorization: `Bearer ${access}` },
          });
          if (
            session.user.accountRole !== "org_admin" &&
            !(
              session.user.accountRole === "employee" && session.user.activeMode
            )
          ) {
            router.replace("/");
            return;
          }
          const result = await getProductDetails(access, productId);
          const currentToken = await getStoredToken();
          if (active) {
            setProduct(result.product);
            setToken(currentToken ?? access);
          }
        } catch (cause) {
          if (!active) return;
          if (cause instanceof ApiError && cause.status === 401) {
            await deleteStoredToken();
            router.replace("/");
          } else if (cause instanceof ApiError && cause.status === 404) {
            setNotFound(true);
          } else {
            setError(
              cause instanceof Error
                ? cause.message
                : "Mahsulotni yuklab bo'lmadi.",
            );
          }
        } finally {
          if (active) {
            setLoading(false);
            setRefreshing(false);
          }
        }
      })();
      return () => {
        active = false;
      };
    }, [productId, refreshKey]),
  );

  function reload() {
    if (loading) return;
    setRefreshing(true);
    setRefreshKey((current) => current + 1);
  }

  return (
    <FullScreenLoading active={refreshing} message="Yangilanmoqda…">
      <View style={styles.screen}>
        <View style={[styles.header, { paddingTop: insets.top + 6 }]}>
          <Pressable
            onPress={() =>
              router.canGoBack() ? router.back() : router.replace("/")
            }
            style={styles.back}
            accessibilityRole="button"
          >
            <Text style={styles.link}>‹ Orqaga</Text>
          </Pressable>
          <Text style={styles.pageTitle}>Mahsulot tafsiloti</Text>
        </View>
        <ScrollView
          contentContainerStyle={[
            styles.content,
            { paddingBottom: insets.bottom + 24 },
          ]}
          refreshControl={
            <PullRefreshControl refreshing={refreshing} onRefresh={reload} />
          }
        >
          {loading && (
            <View style={styles.center}>
              <LoadingMark size={76} />
              <Text style={styles.muted}>Yuklanmoqda…</Text>
            </View>
          )}
          {!loading && notFound && (
            <View style={styles.card}>
              <SymbolView
                name={{
                  ios: "shippingbox",
                  android: "inventory_2",
                  web: "inventory_2",
                }}
                tintColor="#8B99AA"
                size={38}
              />
              <Text style={styles.name}>
                {params.productName || "Mahsulot topilmadi"}
              </Text>
              {!!params.universalId && (
                <Text style={styles.code}>{params.universalId}</Text>
              )}
              <Text style={styles.muted}>
                Bu mahsulot o'chirilgan yoki hozir mavjud emas. Bildirishnoma
                tarixi saqlanadi.
              </Text>
            </View>
          )}
          {!!error && (
            <View style={styles.card}>
              <Text style={styles.error} accessibilityRole="alert">
                {error}
              </Text>
              <Pressable
                onPress={reload}
                style={styles.back}
                accessibilityRole="button"
              >
                <Text style={styles.link}>Qayta urinish</Text>
              </Pressable>
            </View>
          )}
          {!loading && product && (
            <>
              <View style={[styles.card, styles.hero]}>
                <View style={styles.icon}>
                  <SymbolView
                    name={{
                      ios: "shippingbox.fill",
                      android: "inventory_2",
                      web: "inventory_2",
                    }}
                    tintColor="#7654B5"
                    size={28}
                  />
                </View>
                <Text selectable style={styles.code}>
                  {product.universalId}
                </Text>
                <Text style={styles.name}>{product.name}</Text>
                <Text style={styles.subtitle}>{product.title}</Text>
              </View>
              <View style={styles.card}>
                <Text style={styles.sectionTitle}>Mahsulot haqida</Text>
                <Detail
                  label="Asl narx"
                  value={
                    product.originalPrice === null
                      ? "Kiritilmagan"
                      : `${formatMoneyDigits(product.originalPrice)} so'm`
                  }
                  reading={
                    product.originalPrice === null
                      ? null
                      : formatMoneyWithUnits(product.originalPrice)
                  }
                />
                <Detail
                  label="Eng past sotilish narxi"
                  value={
                    product.minSellingPrice === null
                      ? "Kiritilmagan"
                      : `${formatMoneyDigits(product.minSellingPrice)} so'm`
                  }
                  reading={
                    product.minSellingPrice === null
                      ? null
                      : formatMoneyWithUnits(product.minSellingPrice)
                  }
                />
                <Detail
                  label="Kafolat muddati"
                  value={formatProductWarranty(product.warrantyPeriod)}
                />
                <Detail
                  label="Yaratilgan sana"
                  value={
                    product.createdAt
                      ? formatDate(product.createdAt)
                      : "Kiritilmagan"
                  }
                />
                <Detail
                  label="Yangilangan sana"
                  value={
                    product.updatedAt
                      ? formatDate(product.updatedAt)
                      : "Hali yangilanmagan"
                  }
                />
              </View>
              <View style={styles.card}>
                <Text style={styles.sectionTitle}>
                  Rasmlar · {product.images.length}
                </Text>
                {product.images.length === 0 && (
                  <Text style={styles.muted}>Rasm qo'shilmagan.</Text>
                )}
                {product.images.map((image, index) => (
                  <ProductPhoto
                    key={`${image.id}-${refreshKey}`}
                    source={productImageSource(
                      image.url,
                      token,
                      product.updatedAt,
                    )}
                    label={`${product.name}, ${index + 1}-rasm`}
                  />
                ))}
              </View>
            </>
          )}
        </ScrollView>
      </View>
    </FullScreenLoading>
  );
}

function Detail({
  label,
  value,
  reading,
}: {
  label: string;
  value: string;
  reading?: string | null;
}) {
  return (
    <View style={styles.detail}>
      <Text style={styles.label}>{label}</Text>
      <Text selectable style={[styles.value, !!reading && styles.priceValue]}>
        {value}
      </Text>
      {!!reading && <Text style={styles.priceReading}>{reading}</Text>}
    </View>
  );
}

function ProductPhoto({
  source,
  label,
}: {
  source: ReturnType<typeof productImageSource>;
  label: string;
}) {
  const [failed, setFailed] = useState(false);
  return failed ? (
    <Text style={styles.muted}>
      Rasmni yuklab bo'lmadi. Sahifani yangilab ko'ring.
    </Text>
  ) : (
    <Image
      source={source}
      contentFit="contain"
      style={styles.photo}
      accessibilityLabel={label}
      onError={() => setFailed(true)}
    />
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#F6F8FB" },
  header: {
    paddingHorizontal: 18,
    paddingBottom: 18,
    backgroundColor: "#FFFFFF",
    borderBottomWidth: 1,
    borderBottomColor: "#E8EDF4",
  },
  back: { minHeight: 44, justifyContent: "center", alignSelf: "flex-start" },
  link: { color: "#1677D2", fontSize: 15, fontWeight: "700" },
  pageTitle: { color: "#172536", fontSize: 24, fontWeight: "800" },
  content: {
    padding: 18,
    gap: 14,
    width: "100%",
    maxWidth: 640,
    alignSelf: "center",
  },
  center: { alignItems: "center", gap: 14, paddingVertical: 44 },
  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    padding: 18,
    gap: 12,
    borderWidth: 1,
    borderColor: "#E4EAF1",
  },
  hero: { backgroundColor: "#F3EFFF", borderColor: "#E7DFF7" },
  icon: {
    width: 52,
    height: 52,
    borderRadius: 15,
    backgroundColor: "#E9DFFB",
    justifyContent: "center",
    alignItems: "center",
  },
  code: { color: "#7654B5", fontSize: 13, fontWeight: "700" },
  name: { color: "#172536", fontSize: 24, lineHeight: 32, fontWeight: "800" },
  subtitle: { color: "#627184", fontSize: 15, lineHeight: 23 },
  sectionTitle: { color: "#172536", fontSize: 17, fontWeight: "700" },
  detail: {
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: "#EDF1F5",
    gap: 5,
  },
  label: { color: "#627184", fontSize: 12, fontWeight: "600" },
  value: { color: "#172536", fontSize: 15, fontWeight: "600", lineHeight: 23 },
  priceValue: { fontSize: 18, fontWeight: "700", lineHeight: 26 },
  priceReading: { color: "#16865A", fontSize: 14, lineHeight: 21 },
  muted: { color: "#627184", fontSize: 14, lineHeight: 22 },
  error: { color: "#C3333D", fontSize: 14, lineHeight: 22 },
  photo: {
    width: "100%",
    aspectRatio: 1.3,
    borderRadius: 12,
    backgroundColor: "#F7F8FB",
  },
});
