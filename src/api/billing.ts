import { apiDelete, apiGet, apiPost, apiPut, ApiError } from "./client";
import { IS_HTTP } from "./config";
import type {
  BillingPeriod,
  BillingAddress,
  BillingAddressDraft,
  BillingPlanOption,
  BillingProfile,
  PlanCode,
  Payment,
  SubscriptionView
} from "./billingTypes";

/**
 * Abonelik API'si. `http` modunda backend billing uçlarına gider; `mock` modunda
 * localStorage tabanlı sahte abonelik çalışır (deneme 30 gün, backend `TRIAL_DAYS` ile aynı; "ödeme" doğrudan aktif yapar).
 */

export const TERMS_VERSION = "2026-11-01";
const MOCK_KEY = "nutricare.billing.mock";
const TRIAL_DAYS = 30;
const DAY = 24 * 60 * 60 * 1000;

const PLAN_LIMITS: Record<PlanCode, number | null> = { baslangic: 15, profesyonel: 75, klinik: null };
const PLAN_NAMES: Record<PlanCode, string> = { baslangic: "Başlangıç", profesyonel: "Profesyonel", klinik: "Klinik" };
const PRICES: Record<PlanCode, { aylik: number; yillik: number }> = {
  baslangic: { aylik: 39900, yillik: 399000 },
  profesyonel: { aylik: 79900, yillik: 799000 },
  klinik: { aylik: 149900, yillik: 1499000 }
};

type MockState = {
  plan: PlanCode;
  period: BillingPeriod;
  status: "deneme" | "aktif" | "iptal_edildi";
  trialEndsAt: string | null;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  pendingPlan: PlanCode | null;
  /** Eski demo kayıtları: okununca adres defterine taşınır. */
  profile?: BillingProfile | null;
  addresses?: BillingAddress[];
  payments: Payment[];
};

const readMock = (): MockState => {
  try {
    const raw = window.localStorage.getItem(MOCK_KEY);
    if (raw) {
      const state = JSON.parse(raw) as MockState;
      if (!state.addresses) {
        state.addresses = state.profile
          ? [{ ...state.profile, id: "mock-1", title: "Fatura adresi", isDefault: true }]
          : [];
      }
      return state;
    }
  } catch {
    /* bozuk kayıt: yenisiyle devam */
  }
  const fresh: MockState = {
    plan: "profesyonel",
    period: "aylik",
    status: "deneme",
    trialEndsAt: new Date(Date.now() + TRIAL_DAYS * DAY).toISOString(),
    currentPeriodEnd: null,
    cancelAtPeriodEnd: false,
    pendingPlan: null,
    addresses: [],
    payments: []
  };
  writeMock(fresh);
  return fresh;
};

const writeMock = (state: MockState): void => {
  window.localStorage.setItem(MOCK_KEY, JSON.stringify(state));
};

const mockView = (): SubscriptionView => {
  const s = readMock();
  const now = Date.now();
  // Erişim tarihlerden türetilir (http modundaki kuralla aynı).
  let status: SubscriptionView["status"] = s.status;
  if (status === "deneme" && s.trialEndsAt && now >= Date.parse(s.trialEndsAt)) status = "sona_erdi";
  if (status === "aktif" && s.currentPeriodEnd && now >= Date.parse(s.currentPeriodEnd)) status = "sona_erdi";
  const access: SubscriptionView["access"] = status === "sona_erdi" ? "salt_okunur" : "tam";
  return {
    plan: s.plan,
    planName: PLAN_NAMES[s.plan],
    period: s.period,
    status,
    access,
    trialEndsAt: s.trialEndsAt,
    currentPeriodEnd: s.currentPeriodEnd,
    cancelAtPeriodEnd: s.cancelAtPeriodEnd,
    pendingPlan: s.pendingPlan,
    pendingPeriod: null,
    graceEndsAt: null,
    usage: { activePatients: null, limit: PLAN_LIMITS[s.plan] }
  };
};

const mockPlans = (): BillingPlanOption[] =>
  (Object.keys(PRICES) as PlanCode[]).map((code) => ({
    code,
    name: PLAN_NAMES[code],
    patientLimit: PLAN_LIMITS[code],
    monthlyPriceKurus: PRICES[code].aylik,
    yearlyPriceKurus: PRICES[code].yillik
  }));

const sortAddresses = (list: BillingAddress[]): BillingAddress[] =>
  [...list].sort((a, b) => Number(b.isDefault) - Number(a.isDefault));

/** Demo: taslaktan maskeli adres kaydı; boş TCKN/VKN güncellemede kayıtlı değeri korur (backend ile aynı). */
const mockAddress = (draft: BillingAddressDraft, existing: BillingAddress | null): Omit<BillingAddress, "id" | "isDefault"> => {
  const sameKind = existing?.kind === draft.kind;
  return {
    title: draft.title?.trim() || existing?.title || "Fatura adresi",
    kind: draft.kind,
    fullName: draft.fullName,
    companyName: draft.companyName ?? null,
    taxOffice: draft.kind === "kurumsal" ? draft.taxOffice ?? null : null,
    taxNoMasked: draft.taxNo ? `******${draft.taxNo.slice(-4)}` : sameKind ? existing?.taxNoMasked ?? null : null,
    identityNoMasked: draft.identityNo ? `*******${draft.identityNo.slice(-4)}` : sameKind ? existing?.identityNoMasked ?? null : null,
    email: draft.email,
    phone: draft.phone,
    address: draft.address,
    city: draft.city,
    district: draft.district,
    country: "TR"
  };
};

const delay = <T,>(value: T): Promise<T> => new Promise((resolve) => setTimeout(() => resolve(value), 120));

export const billingApi = {
  durum(): Promise<SubscriptionView> {
    if (!IS_HTTP) return delay(mockView());
    return apiGet<SubscriptionView>("/panel/abonelik");
  },
  planlar(): Promise<BillingPlanOption[]> {
    if (!IS_HTTP) return delay(mockPlans());
    return apiGet<BillingPlanOption[]>("/acik/planlar");
  },
  odemeler(): Promise<Payment[]> {
    if (!IS_HTTP) return delay(readMock().payments);
    return apiGet<Payment[]>("/panel/abonelik/odemeler");
  },
  faturaAdresleri(): Promise<BillingAddress[]> {
    if (!IS_HTTP) return delay(sortAddresses(readMock().addresses ?? []));
    return apiGet<BillingAddress[]>("/panel/abonelik/fatura-adresleri");
  },
  async faturaAdresiEkle(draft: BillingAddressDraft, makeDefault: boolean): Promise<BillingAddress> {
    if (!IS_HTTP) {
      const s = readMock();
      const list = s.addresses ?? [];
      if (list.length >= 10) throw new ApiError(409, "CAKISMA", "En fazla 10 fatura adresi kaydedilebilir.");
      const isDefault = makeDefault || !list.some((a) => a.isDefault);
      const created = { ...mockAddress(draft, null), id: `mock-${Date.now()}`, isDefault };
      s.addresses = [...list.map((a) => (isDefault ? { ...a, isDefault: false } : a)), created];
      writeMock(s);
      return delay(created);
    }
    return apiPost<BillingAddress>("/panel/abonelik/fatura-adresleri", { ...draft, makeDefault });
  },
  async faturaAdresiGuncelle(id: string, draft: BillingAddressDraft): Promise<BillingAddress> {
    if (!IS_HTTP) {
      const s = readMock();
      const existing = (s.addresses ?? []).find((a) => a.id === id);
      if (!existing) throw new ApiError(404, "BULUNAMADI", "Fatura adresi bulunamadı.");
      const updated = { ...mockAddress(draft, existing), id, isDefault: existing.isDefault };
      s.addresses = (s.addresses ?? []).map((a) => (a.id === id ? updated : a));
      writeMock(s);
      return delay(updated);
    }
    return apiPut<BillingAddress>(`/panel/abonelik/fatura-adresleri/${encodeURIComponent(id)}`, draft);
  },
  async faturaAdresiSil(id: string): Promise<void> {
    if (!IS_HTTP) {
      const s = readMock();
      const list = s.addresses ?? [];
      const removed = list.find((a) => a.id === id);
      let rest = list.filter((a) => a.id !== id);
      if (removed?.isDefault && rest.length > 0) rest = rest.map((a, i) => ({ ...a, isDefault: i === rest.length - 1 }));
      s.addresses = rest;
      writeMock(s);
      return delay(undefined);
    }
    await apiDelete(`/panel/abonelik/fatura-adresleri/${encodeURIComponent(id)}`);
  },
  async faturaAdresiVarsayilan(id: string): Promise<void> {
    if (!IS_HTTP) {
      const s = readMock();
      s.addresses = (s.addresses ?? []).map((a) => ({ ...a, isDefault: a.id === id }));
      writeMock(s);
      return delay(undefined);
    }
    await apiPost(`/panel/abonelik/fatura-adresleri/${encodeURIComponent(id)}/varsayilan`);
  },
  /** http: ödeme sayfası adresi döner ve yönlendirme gerekir; mock: doğrudan aktive eder. */
  async odemeBaslat(input: { planCode: PlanCode; period: BillingPeriod }): Promise<{ paymentPageUrl: string | null }> {
    if (!IS_HTTP) {
      const s = readMock();
      const now = new Date();
      const end = new Date(now);
      if (input.period === "aylik") end.setMonth(end.getMonth() + 1);
      else end.setFullYear(end.getFullYear() + 1);
      s.plan = input.planCode;
      s.period = input.period;
      s.status = "aktif";
      s.currentPeriodEnd = end.toISOString();
      s.cancelAtPeriodEnd = false;
      s.pendingPlan = null;
      s.payments = [
        {
          id: `mock-${now.getTime()}`,
          amountKurus: PRICES[input.planCode][input.period],
          currency: "TRY",
          status: "basarili",
          periodStart: now.toISOString(),
          periodEnd: end.toISOString(),
          failureReason: null,
          paidAt: now.toISOString(),
          createdAt: now.toISOString()
        },
        ...s.payments
      ];
      writeMock(s);
      return delay({ paymentPageUrl: null });
    }
    return apiPost<{ paymentPageUrl: string }>("/panel/abonelik/odeme-baslat", {
      ...input,
      termsVersion: TERMS_VERSION
    });
  },
  async planDegistir(input: { planCode: PlanCode; period: BillingPeriod }): Promise<{ applied: "hemen" | "donem_sonu" }> {
    if (!IS_HTTP) {
      const s = readMock();
      if (s.status === "aktif" && PRICES[input.planCode].aylik <= PRICES[s.plan].aylik) {
        s.pendingPlan = input.planCode;
        writeMock(s);
        return delay({ applied: "donem_sonu" as const });
      }
      s.plan = input.planCode;
      s.period = input.period;
      s.pendingPlan = null;
      writeMock(s);
      return delay({ applied: "hemen" as const });
    }
    return apiPost<{ applied: "hemen" | "donem_sonu" }>("/panel/abonelik/plan-degistir", input);
  },
  async iptal(): Promise<void> {
    if (!IS_HTTP) {
      const s = readMock();
      s.cancelAtPeriodEnd = true;
      if (s.status === "aktif") s.status = "iptal_edildi";
      writeMock(s);
      return delay(undefined);
    }
    await apiPost("/panel/abonelik/iptal");
  },
  async iptalGeriAl(): Promise<void> {
    if (!IS_HTTP) {
      const s = readMock();
      s.cancelAtPeriodEnd = false;
      if (s.status === "iptal_edildi") s.status = "aktif";
      writeMock(s);
      return delay(undefined);
    }
    await apiPost("/panel/abonelik/iptal-geri-al");
  },
  async kartGuncelle(): Promise<{ paymentPageUrl: string | null }> {
    if (!IS_HTTP) return delay({ paymentPageUrl: null });
    return apiPost<{ paymentPageUrl: string }>("/panel/abonelik/kart-guncelle");
  }
};

export const isPlanLimitError = (error: unknown): error is ApiError =>
  error instanceof ApiError && error.code === "PLAN_LIMITI";

export const isReadOnlyError = (error: unknown): error is ApiError =>
  error instanceof ApiError && error.code === "ABONELIK_GEREKLI";

export const formatKurus = (kurus: number): string =>
  new Intl.NumberFormat("tr-TR", { style: "currency", currency: "TRY", maximumFractionDigits: 0 }).format(kurus / 100);
