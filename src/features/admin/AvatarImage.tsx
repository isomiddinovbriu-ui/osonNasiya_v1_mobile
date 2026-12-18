import { Image } from "expo-image";
import { useEffect, useState, type ComponentProps } from "react";
import { API_URL } from "./api";
import { getStoredToken } from "./session";

type Props = Omit<ComponentProps<typeof Image>, "source"> & { uri: string };

export default function AvatarImage({ uri, ...props }: Props) {
  const [authorized, setAuthorized] = useState<{ uri: string; token: string } | null>(null);
  const isApiImage = !!API_URL && new URL(uri).origin === new URL(API_URL).origin;

  useEffect(() => {
    if (!isApiImage) return;
    let active = true;
    void getStoredToken().then((token) => {
      if (active && token) setAuthorized({ uri, token });
    }).catch(() => {
      // Keep the placeholder until the session can be restored.
    });
    return () => { active = false; };
  }, [uri, isApiImage]);

  const source = isApiImage
    ? authorized?.uri === uri
      ? { uri, headers: { Authorization: `Bearer ${authorized.token}` } }
      : undefined
    : { uri };

  return <Image {...props} source={source} />;
}
