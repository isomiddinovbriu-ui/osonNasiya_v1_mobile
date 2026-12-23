import { useCallback, useEffect, useMemo, useState } from "react";
import { ApiError, apiRequest } from "./api";

export function getGroupProducts<T>(token: string, groupId: string) {
  return apiRequest<{ products: T[] }>(`/products?categoryId=${encodeURIComponent(groupId)}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
}

export default function useGroupProducts<T>(token: string | null, groupId: string | null, revision: unknown, onSessionExpired: () => Promise<void>) {
  const [attempt, setAttempt] = useState(0);
  const reload = useCallback(() => setAttempt(value => value + 1), []);
  const identity = useMemo(() => ({ token, groupId, revision, attempt }), [token, groupId, revision, attempt]);
  const [result, setResult] = useState<{ identity: typeof identity; products: T[]; error: string } | null>(null);

  useEffect(() => {
    if (!token || !groupId) return;
    let active = true;
    getGroupProducts<T>(token, groupId).then(response => {
      if (active) setResult({ identity, products: response.products, error: "" });
    }).catch(async cause => {
      if (!active) return;
      if (cause instanceof ApiError && cause.status === 401) await onSessionExpired();
      else setResult({ identity, products: [], error: cause instanceof Error ? cause.message : "Mahsulotlar yuklanmadi." });
    });
    return () => { active = false; };
  }, [identity, token, groupId, onSessionExpired]);

  const current = result?.identity === identity ? result : null;
  return { products: current?.products ?? [], loading: !!token && !!groupId && !current, error: current?.error ?? "", reload };
}
