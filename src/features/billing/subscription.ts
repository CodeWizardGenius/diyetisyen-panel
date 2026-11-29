import { useSyncExternalStore } from "react";
import { billingApi } from "../../api/billing";
import type { SubscriptionView } from "../../api/billingTypes";

/**
 * Abonelik durumu için küçük modül deposu. Uygulama açılışında ve ödeme dönüşünde yüklenir;
 * `useCanWrite` salt okunur modda yazma düğmelerini kapatmak için kullanılır.
 */

type State = { data: SubscriptionView | null; loading: boolean; error: string | null };

let state: State = { data: null, loading: false, error: null };
const listeners = new Set<() => void>();

const emit = (next: Partial<State>): void => {
  state = { ...state, ...next };
  listeners.forEach((listener) => listener());
};

const subscribeStore = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export async function loadSubscription(): Promise<SubscriptionView | null> {
  emit({ loading: true, error: null });
  try {
    const data = await billingApi.durum();
    emit({ data, loading: false });
    return data;
  } catch (error) {
    emit({ loading: false, error: error instanceof Error ? error.message : "Abonelik bilgisi alınamadı." });
    return null;
  }
}

/** 403 ABONELIK_GEREKLI alındığında yerel durumu hemen salt okunura çevirir. */
export function markReadOnly(): void {
  if (state.data) emit({ data: { ...state.data, access: "salt_okunur" } });
}

export function useSubscription(): State {
  return useSyncExternalStore(
    subscribeStore,
    () => state,
    () => state,
  );
}

/** Yazma düğmeleri için: veri henüz yoksa açık bırakılır (sunucu yine 403 ile denetler). */
export function useCanWrite(): boolean {
  const { data } = useSubscription();
  return !data || data.access === "tam";
}

export const daysUntil = (iso: string | null): number | null => {
  if (!iso) return null;
  return Math.ceil((Date.parse(iso) - Date.now()) / (24 * 60 * 60 * 1000));
};
