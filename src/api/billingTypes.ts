/* -------------------------------- abonelik -------------------------------- */

export type PlanCode = "baslangic" | "profesyonel" | "klinik";
export type BillingPeriod = "aylik" | "yillik";
export type SubscriptionStatus = "deneme" | "aktif" | "gecikmis" | "iptal_edildi" | "sona_erdi";
export type SubscriptionAccess = "tam" | "salt_okunur";

export type SubscriptionView = {
  plan: PlanCode;
  planName: string;
  period: BillingPeriod;
  status: SubscriptionStatus;
  access: SubscriptionAccess;
  trialEndsAt: string | null;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  pendingPlan: PlanCode | null;
  pendingPeriod: BillingPeriod | null;
  graceEndsAt: string | null;
  usage: { activePatients: number | null; limit: number | null };
};

export type BillingPlanOption = {
  code: PlanCode;
  name: string;
  patientLimit: number | null;
  monthlyPriceKurus: number;
  yearlyPriceKurus: number;
};

export type Payment = {
  id: string;
  amountKurus: number;
  currency: string;
  status: "basarili" | "basarisiz" | "iade";
  periodStart: string | null;
  periodEnd: string | null;
  failureReason: string | null;
  paidAt: string | null;
  createdAt: string;
};

export type BillingProfile = {
  kind: "bireysel" | "kurumsal";
  fullName: string;
  companyName: string | null;
  taxOffice: string | null;
  taxNoMasked: string | null;
  identityNoMasked: string | null;
  email: string;
  phone: string;
  address: string;
  city: string;
  /** Eski kayıtlarda boş olabilir. */
  district: string | null;
  country: string;
};

/** Adres defterindeki bir fatura adresi; ödemede varsayılan (isDefault) adres kullanılır. */
export type BillingAddress = BillingProfile & {
  id: string;
  title: string;
  isDefault: boolean;
};

export type BillingProfileDraft = {
  kind: "bireysel" | "kurumsal";
  fullName: string;
  companyName?: string;
  taxOffice?: string;
  taxNo?: string;
  identityNo?: string;
  email: string;
  phone: string;
  address: string;
  city: string;
  district: string;
};

export type BillingAddressDraft = BillingProfileDraft & { title?: string };
