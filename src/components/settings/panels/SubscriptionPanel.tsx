import React, { useEffect, useState } from "react";
import { CreditCard } from "lucide-react";
import { billingApi, formatKurus, isPlanLimitError, isReadOnlyError, TERMS_VERSION } from "../../../api/billing";
import type {
  BillingPeriod,
  BillingPlanOption,
  Payment,
  PlanCode,
  SubscriptionView
} from "../../../api/billingTypes";
import { errorMessage } from "../../../api";
import { daysUntil, loadSubscription, markReadOnly, useCanWrite, useSubscription } from "../../../features/billing/subscription";
import { SectionCard } from "../ui";
import { BillingAddressBook } from "./BillingAddressBook";
import { classNames } from "../classNames";

const STATUS_LABEL: Record<SubscriptionView["status"], string> = {
  deneme: "Deneme",
  aktif: "Aktif",
  gecikmis: "Ödeme gecikmiş",
  iptal_edildi: "İptal edildi (dönem sonunda sona erer)",
  sona_erdi: "Sona erdi"
};

const formatDate = (iso: string | null): string =>
  iso ? new Date(iso).toLocaleDateString("tr-TR", { day: "numeric", month: "long", year: "numeric" }) : "-";

/** Ödeme dönüşü: #?odeme=basarili|basarisiz (sorgu parametresi). */
const readPaymentResult = (): "basarili" | "basarisiz" | null => {
  const value = new URLSearchParams(window.location.search).get("odeme");
  return value === "basarili" || value === "basarisiz" ? value : null;
};

export const SubscriptionPanel: React.FC = () => {
  const canWrite = useCanWrite();
  const { data } = useSubscription();
  const [plans, setPlans] = useState<BillingPlanOption[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [period, setPeriod] = useState<BillingPeriod>("aylik");
  const [terms, setTerms] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [paymentResult] = useState(readPaymentResult);
  const refresh = async () => {
    const [sub, plan, pays] = await Promise.all([loadSubscription(), billingApi.planlar(), billingApi.odemeler()]);
    setPlans(plan);
    setPayments(pays);
    if (sub) setPeriod(sub.period);
  };

  useEffect(() => {
    void refresh();
    if (paymentResult === "basarili") setNotice({ kind: "ok", text: "Ödemeniz alındı. Aboneliğiniz güncellendi." });
    if (paymentResult === "basarisiz") setNotice({ kind: "error", text: "Ödeme tamamlanamadı. Tekrar deneyebilirsiniz." });
    // Ödeme dönüşünde yeni scope'ları almak için token yenilemesi bu noktada panel tarafından istenir.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const run = async (action: () => Promise<void>, success: string) => {
    setBusy(true);
    setNotice(null);
    try {
      await action();
      setNotice({ kind: "ok", text: success });
      await refresh();
    } catch (error) {
      if (isReadOnlyError(error)) markReadOnly();
      setNotice({ kind: "error", text: isPlanLimitError(error) ? "Planınızın danışan limitine ulaştınız. Planı yükseltin." : errorMessage(error) });
    } finally {
      setBusy(false);
    }
  };

  const choosePlan = (code: PlanCode) => {
    if (!terms && (!data || data.status !== "aktif")) {
      setNotice({ kind: "error", text: "Devam etmek için sözleşmeyi onaylayın." });
      return;
    }
    if (!data) return;
    if (data.status === "aktif") {
      void run(async () => {
        await billingApi.planDegistir({ planCode: code, period });
      }, "Plan değişikliğiniz kaydedildi.");
      return;
    }
    setBusy(true);
    billingApi
      .odemeBaslat({ planCode: code, period })
      .then((result) => {
        if (result.paymentPageUrl) {
          window.location.assign(result.paymentPageUrl);
          return;
        }
        setBusy(false);
        void refresh();
        setNotice({ kind: "ok", text: "Aboneliğiniz başlatıldı." });
      })
      .catch((error: unknown) => {
        setBusy(false);
        setNotice({ kind: "error", text: errorMessage(error) });
      });
  };

  const cancelSubscription = () => {
    if (!window.confirm(`Aboneliğiniz ${formatDate(data?.currentPeriodEnd ?? null)} tarihinde sona erecek. Onaylıyor musunuz?`)) return;
    void run(() => billingApi.iptal(), "İptal kaydedildi; dönem sonuna kadar erişiminiz sürer.");
  };

  const limit = data?.usage.limit ?? null;
  const active = data?.usage.activePatients ?? null;
  const usagePct = limit && active !== null ? Math.min(100, Math.round((active / limit) * 100)) : 0;
  const nextDate = data?.status === "deneme" ? data.trialEndsAt : data?.currentPeriodEnd ?? null;
  const left = daysUntil(nextDate);

  return (
    <div className="settings-subscription">
      {notice ? (
        <div className={classNames("toast", notice.kind === "error" && "toast-error")} role="status">
          {notice.text}
        </div>
      ) : null}

      <SectionCard title="Abonelik" description="Plan, dönem ve kullanım" icon={<CreditCard size={16} />}>
        {data ? (
          <div className="subscription-summary">
            <div>
              <strong>{data.planName}</strong> · {data.period === "aylik" ? "Aylık" : "Yıllık"} ·{" "}
              <span className={classNames("badge", data.access === "salt_okunur" ? "badge-rose" : "badge-emerald")}>
                {STATUS_LABEL[data.status]}
              </span>
            </div>
            <p className="muted">
              {data.status === "deneme" ? "Deneme bitiş" : "Sonraki yenileme/bitiş"}: {formatDate(nextDate)}
              {left !== null && left >= 0 ? ` (${left} gün)` : ""}
            </p>
            <div className="usage-bar" aria-label="Aktif danışan kullanımı">
              <div className="usage-bar-fill" style={{ width: `${usagePct}%` }} />
            </div>
            <p className="muted">
              {active !== null ? `${active} / ${limit ?? "sınırsız"} aktif danışan` : `Kullanım bilgisi alınamadı (limit: ${limit ?? "sınırsız"})`}
            </p>
            {data.pendingPlan ? <p className="muted">Dönem sonunda {data.pendingPlan} planına geçilecek.</p> : null}
            {data.access === "salt_okunur" ? (
              <p className="field-error">Panel salt okunur. Yazma işlemleri için abonelik başlatın.</p>
            ) : null}
            {data.status === "aktif" && !data.cancelAtPeriodEnd ? (
              <button type="button" className="btn btn-outline btn-small" onClick={cancelSubscription} disabled={busy || !canWrite}>
                Aboneliği iptal et
              </button>
            ) : null}
            {data.cancelAtPeriodEnd ? (
              <button type="button" className="btn btn-outline btn-small" onClick={() => void run(() => billingApi.iptalGeriAl(), "İptal geri alındı.")} disabled={busy}>
                İptali geri al
              </button>
            ) : null}
          </div>
        ) : (
          <p className="muted">Abonelik bilgisi yükleniyor…</p>
        )}
      </SectionCard>

      <SectionCard title="Planlar" description="Özellikler tüm planlarda aynıdır; fark danışan limitindedir.">
        <div className="settings-field-row">
          <button type="button" className={classNames("btn btn-small", period === "aylik" ? "btn-primary" : "btn-outline")} onClick={() => setPeriod("aylik")}>
            Aylık
          </button>
          <button type="button" className={classNames("btn btn-small", period === "yillik" ? "btn-primary" : "btn-outline")} onClick={() => setPeriod("yillik")}>
            Yıllık (2 ay bedava)
          </button>
        </div>
        <div className="plan-grid">
          {plans.map((plan) => {
            const price = period === "aylik" ? plan.monthlyPriceKurus : plan.yearlyPriceKurus;
            const current = data?.plan === plan.code;
            return (
              <div key={plan.code} className={classNames("plan-card", current && "plan-card-current")}>
                <h4>{plan.name}</h4>
                <p>{plan.patientLimit === null ? "Sınırsız danışan" : `${plan.patientLimit} aktif danışan`}</p>
                <p className="plan-price">
                  {formatKurus(price)} <span className="muted">/ {period === "aylik" ? "ay" : "yıl"} (KDV dahil)</span>
                </p>
                <button
                  type="button"
                  className="btn btn-primary btn-small"
                  disabled={busy || current || !canWrite && data?.status === "aktif"}
                  onClick={() => choosePlan(plan.code)}
                >
                  {current ? "Mevcut plan" : data?.status === "aktif" ? "Bu plana geç" : "Ödemeye geç"}
                </button>
              </div>
            );
          })}
        </div>
        {data?.status !== "aktif" ? (
          <label className="label">
            <input id="sub-terms" name="terms" type="checkbox" checked={terms} onChange={(event) => setTerms(event.target.checked)} /> Abonelik Sözleşmesi'ni
            okudum, kabul ediyorum (sürüm {TERMS_VERSION}).
          </label>
        ) : null}
      </SectionCard>

      <BillingAddressBook disabled={busy} />

      <SectionCard title="Ödeme geçmişi" description="Son 24 ödeme">
        {payments.length === 0 ? (
          <p className="muted">Henüz ödeme yok.</p>
        ) : (
          <table className="data-table">
            <thead>
              <tr>
                <th>Tarih</th>
                <th>Tutar</th>
                <th>Durum</th>
              </tr>
            </thead>
            <tbody>
              {payments.map((payment) => (
                <tr key={payment.id}>
                  <td>{formatDate(payment.paidAt ?? payment.createdAt)}</td>
                  <td>{formatKurus(payment.amountKurus)}</td>
                  <td>{payment.status === "basarili" ? "Başarılı" : payment.status === "iade" ? "İade" : "Başarısız"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </SectionCard>
    </div>
  );
};
