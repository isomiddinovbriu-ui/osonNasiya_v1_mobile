import { useCallback, useEffect, useMemo, useState } from "react";
import { buildAllocationRequest, previewPayment, type AllocationDraft, type AllocationRequest, type PaymentPreview } from "./paymentAllocation";

// Match results to their inputs so an earlier response cannot enable submission.
export default function usePaymentPreview(token: string | null, id: number | undefined, draft: AllocationDraft, amount: number, enabled: boolean, revision: unknown, paymentId?: string) {
  const [attempt, setAttempt] = useState(0);
  const reload = useCallback(() => setAttempt(value => value + 1), []);
  let body = "";
  let inputError = "";
  try { body = JSON.stringify(buildAllocationRequest(draft, amount)); }
  catch (cause) { inputError = cause instanceof Error ? cause.message : "Taqsimotni tekshiring."; }
  const key = enabled && token && id && body ? JSON.stringify([token, id, paymentId, body, attempt]) : "";
  const identity = useMemo(() => ({ key, revision }), [key, revision]);
  const [result, setResult] = useState<{ identity: typeof identity; preview: PaymentPreview | null; error: string } | null>(null);

  useEffect(() => {
    if (!key || !token || !id) return;
    let active = true;
    const timer = setTimeout(() => {
      previewPayment(token, id, JSON.parse(body) as AllocationRequest, paymentId)
        .then(preview => { if (active) setResult({ identity, preview, error: "" }); })
        .catch(cause => { if (active) setResult({ identity, preview: null, error: cause instanceof Error ? cause.message : "Taqsimot tekshirilmadi." }); });
    }, 300);
    return () => { active = false; clearTimeout(timer); };
  }, [key, token, id, body, paymentId, identity]);

  const current = key && result?.identity === identity ? result : null;
  return {
    request: key ? JSON.parse(body) as AllocationRequest : null,
    preview: current?.preview ?? null,
    error: enabled ? inputError || current?.error || "" : "",
    loading: !!key && !current,
    reload,
  };
}
