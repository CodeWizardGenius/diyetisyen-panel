import React, { useEffect, useMemo, useState } from "react";
import { CreditCard, Pencil } from "lucide-react";
import { billingApi, formatKurus, isPlanLimitError, isReadOnlyError, TERMS_VERSION } from "../../../api/billing";
import type {
  BillingPeriod,
  BillingPlanOption,
  BillingProfile,
  Payment,
  PlanCode,
  SubscriptionView
} from "../../../api/billingTypes";
import { errorMessage, isApiError } from "../../../api";
import { daysUntil, loadSubscription, markReadOnly, useCanWrite, useSubscription } from "../../../features/billing/subscription";
import { useToast } from "../../ui/toast";
import { matchOption, useIller } from "../../../features/billing/turkiyeKonum";
import { SectionCard, Field } from "../ui";
import { classNames } from "../classNames";

const STATUS_LABEL: Record<SubscriptionView["status"], string> = {
  deneme: "Deneme",
  aktif: "Aktif",
  gecikmis: "Ödeme gecikmiş",
  iptal_edildi: "İptal edildi (dönem sonunda sona erer)",
  sona_erdi: "Sona erdi"
};

/** Sunucu doğrulama hatalarında alanın altında mesaj gösterilen fatura alanları. */
const PROFILE_FIELDS = new Set([
  "fullName",
  "identityNo",
  "companyName",
  "taxNo",
  "email",
  "phone",
  "address",
  "city",
  "district",
  "taxOffice"
]);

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
  const [profile, setProfile] = useState<BillingProfile | null>(null);
  const [profileLoaded, setProfileLoaded] = useState(false);
  /** Kayıtlı profil varsa özet kartı gösterilir; form yalnızca "Düzenle" ile açılır. */
  const [editingProfile, setEditingProfile] = useState(false);
  const [period, setPeriod] = useState<BillingPeriod>("aylik");
  const [terms, setTerms] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [paymentResult] = useState(readPaymentResult);
  const iller = useIller();
  const [billKind, setBillKind] = useState<"bireysel" | "kurumsal">("bireysel");
  const [city, setCity] = useState("");
  const [district, setDistrict] = useState("");
  const [taxOffice, setTaxOffice] = useState("");
  /** Fatura formu sonucu açılır bildirim (popup) olarak gösterilir; sayfa başındaki bildirim formdan görünmüyordu. */
  const { showToast } = useToast();
  const [profileSaving, setProfileSaving] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const selectedIl = useMemo(() => iller?.find((il) => il.ad === city) ?? null, [iller, city]);

  /** Form seçimlerini kayıtlı profile (listedeki yazımla eşleyerek) döndürür. */
  const applyProfileSelections = (source: BillingProfile | null) => {
    if (!source) return;
    setBillKind(source.kind);
    if (!iller) return;
    const il = iller.find((item) => item.ad === matchOption(iller.map((x) => x.ad), source.city));
    setCity(il?.ad ?? "");
    setDistrict(il ? matchOption(il.ilceler, source.district) : "");
    setTaxOffice(il ? matchOption(il.vergiDaireleri, source.taxOffice) : "");
  };

  // Kayıtlı profil ve il listesi geldiğinde seçimleri doldur.
  useEffect(() => {
    applyProfileSelections(profile);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile, iller]);

  const startEditProfile = () => {
    applyProfileSelections(profile);
    setFieldErrors({});
    setEditingProfile(true);
  };

  const cancelEditProfile = () => {
    applyProfileSelections(profile);
    setFieldErrors({});
    setEditingProfile(false);
  };

  const changeCity = (value: string) => {
    setCity(value);
    setDistrict("");
    setTaxOffice("");
  };

  const refresh = async () => {
    const [sub, plan, pays, prof] = await Promise.all([
      loadSubscription(),
      billingApi.planlar(),
      billingApi.odemeler(),
      billingApi.faturaBilgileri()
    ]);
    setPlans(plan);
    setPayments(pays);
    setProfile(prof);
    setProfileLoaded(true);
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

  const saveProfile = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const missing: Record<string, string> = {};
    if (!city) missing.city = "Şehir seçin.";
    if (!district) missing.district = "İlçe seçin.";
    if (billKind === "kurumsal" && !taxOffice) missing.taxOffice = "Vergi dairesi seçin.";
    if (Object.keys(missing).length > 0) {
      setFieldErrors(missing);
      showToast("Kaydedilmedi: işaretli alanları doldurun.", "error");
      return;
    }
    const draft = {
      kind: billKind,
      fullName: String(form.get("fullName") ?? ""),
      companyName: String(form.get("companyName") ?? "") || undefined,
      taxOffice: billKind === "kurumsal" ? taxOffice : undefined,
      taxNo: String(form.get("taxNo") ?? "") || undefined,
      identityNo: String(form.get("identityNo") ?? "") || undefined,
      email: String(form.get("email") ?? ""),
      phone: String(form.get("phone") ?? ""),
      address: String(form.get("address") ?? ""),
      city,
      district
    };
    setProfileSaving(true);
    setFieldErrors({});
    billingApi
      .faturaKaydet(draft)
      .then(async () => {
        const time = new Date().toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit" });
        showToast(`Fatura bilgileri kaydedildi (${time}).`, "success");
        setProfile(await billingApi.faturaBilgileri());
        setEditingProfile(false);
      })
      .catch((error: unknown) => {
        if (isReadOnlyError(error)) markReadOnly();
        const issues: Record<string, string> = {};
        const other: string[] = [];
        if (isApiError(error)) {
          for (const issue of error.issues ?? []) {
            if (issue.field && PROFILE_FIELDS.has(issue.field)) issues[issue.field] = issue.message;
            else other.push(issue.message);
          }
        }
        setFieldErrors(issues);
        const detail =
          other.length > 0 ? other.join(" ") : Object.keys(issues).length > 0 ? "işaretli alanları düzeltin." : errorMessage(error);
        showToast(`Kaydedilmedi: ${detail}`, "error");
      })
      .finally(() => setProfileSaving(false));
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
            <input type="checkbox" checked={terms} onChange={(event) => setTerms(event.target.checked)} /> Abonelik Sözleşmesi'ni
            okudum, kabul ediyorum (sürüm {TERMS_VERSION}).
          </label>
        ) : null}
      </SectionCard>

      <SectionCard title="Fatura bilgileri" description="Ödeme ve fatura için gereklidir. Fatura elle kesilir.">
        {!profileLoaded ? (
          <p className="muted">Fatura bilgileri yükleniyor…</p>
        ) : profile && !editingProfile ? (
          <div className="billing-summary">
            <div className="billing-summary-head">
              <div>
                <strong>{profile.kind === "kurumsal" ? profile.companyName ?? profile.fullName : profile.fullName}</strong>{" "}
                <span className="badge badge-slate">{profile.kind === "kurumsal" ? "Kurumsal" : "Bireysel"}</span>
              </div>
              <button type="button" className="btn btn-outline btn-small" onClick={startEditProfile} disabled={busy}>
                <Pencil size={14} /> Düzenle
              </button>
            </div>
            <dl className="billing-summary-list">
              {profile.kind === "kurumsal" ? (
                <>
                  <dt>Yetkili</dt>
                  <dd>{profile.fullName}</dd>
                  <dt>Vergi dairesi / VKN</dt>
                  <dd>
                    {profile.taxOffice ?? "-"} / {profile.taxNoMasked ?? "-"}
                  </dd>
                </>
              ) : (
                <>
                  <dt>TCKN</dt>
                  <dd>{profile.identityNoMasked ?? "-"}</dd>
                </>
              )}
              <dt>Adres</dt>
              <dd>
                {profile.address}
                <br />
                {[profile.district, profile.city].filter(Boolean).join(" / ")}
              </dd>
              <dt>E-posta</dt>
              <dd>{profile.email}</dd>
              <dt>Telefon</dt>
              <dd>{profile.phone}</dd>
            </dl>
            {!profile.district ? (
              <p className="field-error">İlçe bilgisi eksik. Güncellemek için "Düzenle"ye tıklayın.</p>
            ) : null}
          </div>
        ) : (
        <form className="settings-form" onSubmit={saveProfile}>
          <Field label="Fatura tipi" htmlFor="bill-kind">
            <select
              id="bill-kind"
              name="kind"
              className="input"
              value={billKind}
              onChange={(event) => setBillKind(event.target.value as "bireysel" | "kurumsal")}
            >
              <option value="bireysel">Bireysel</option>
              <option value="kurumsal">Kurumsal</option>
            </select>
          </Field>
          <Field label="Ad soyad" htmlFor="bill-name" error={fieldErrors.fullName}>
            <input id="bill-name" name="fullName" className="input" defaultValue={profile?.fullName ?? ""} required />
          </Field>
          <Field
            label="TCKN (bireysel)"
            htmlFor="bill-tckn"
            error={fieldErrors.identityNo}
            hint={profile?.identityNoMasked ? `Kayıtlı: ${profile.identityNoMasked}. Güvenlik için gösterilmez; kaydederken yeniden girin.` : "11 haneli"}
          >
            <input id="bill-tckn" name="identityNo" className="input" inputMode="numeric" maxLength={11} />
          </Field>
          <Field label="Firma adı (kurumsal)" htmlFor="bill-company" error={fieldErrors.companyName}>
            <input id="bill-company" name="companyName" className="input" defaultValue={profile?.companyName ?? ""} />
          </Field>
          <Field
            label="VKN (kurumsal)"
            htmlFor="bill-vkn"
            error={fieldErrors.taxNo}
            hint={profile?.taxNoMasked ? `Kayıtlı: ${profile.taxNoMasked}. Güvenlik için gösterilmez; kaydederken yeniden girin.` : "10 haneli"}
          >
            <input id="bill-vkn" name="taxNo" className="input" inputMode="numeric" maxLength={10} />
          </Field>
          <Field label="E-posta" htmlFor="bill-email" error={fieldErrors.email}>
            <input id="bill-email" name="email" type="email" className="input" defaultValue={profile?.email ?? ""} required />
          </Field>
          <Field label="Telefon" htmlFor="bill-phone" error={fieldErrors.phone}>
            <input id="bill-phone" name="phone" className="input" defaultValue={profile?.phone ?? ""} required />
          </Field>
          <Field label="Adres" htmlFor="bill-address" error={fieldErrors.address}>
            <input id="bill-address" name="address" className="input" defaultValue={profile?.address ?? ""} required />
          </Field>
          <Field label="Şehir" htmlFor="bill-city" error={fieldErrors.city}>
            <select id="bill-city" className="input" value={city} onChange={(event) => changeCity(event.target.value)} disabled={!iller} required>
              <option value="">{iller ? "Şehir seçin" : "Yükleniyor…"}</option>
              {iller?.map((il) => (
                <option key={il.plaka} value={il.ad}>
                  {il.ad}
                </option>
              ))}
            </select>
          </Field>
          <Field label="İlçe" htmlFor="bill-district" error={fieldErrors.district}>
            <select
              id="bill-district"
              className="input"
              value={district}
              onChange={(event) => setDistrict(event.target.value)}
              disabled={!selectedIl}
              required
            >
              <option value="">{selectedIl ? "İlçe seçin" : "Önce şehir seçin"}</option>
              {selectedIl?.ilceler.map((ilce) => (
                <option key={ilce} value={ilce}>
                  {ilce}
                </option>
              ))}
            </select>
          </Field>
          {billKind === "kurumsal" ? (
            <Field label="Vergi dairesi" htmlFor="bill-tax-office" hint="Seçili şehirdeki vergi daireleri" error={fieldErrors.taxOffice}>
              <select
                id="bill-tax-office"
                className="input"
                value={taxOffice}
                onChange={(event) => setTaxOffice(event.target.value)}
                disabled={!selectedIl}
                required
              >
                <option value="">{selectedIl ? "Vergi dairesi seçin" : "Önce şehir seçin"}</option>
                {selectedIl?.vergiDaireleri.map((vd) => (
                  <option key={vd} value={vd}>
                    {vd}
                  </option>
                ))}
              </select>
            </Field>
          ) : null}
          <div className="settings-field-row">
            <button type="submit" className="btn btn-primary btn-small" disabled={busy || profileSaving}>
              {profileSaving ? "Kaydediliyor…" : "Fatura bilgilerini kaydet"}
            </button>
            {profile ? (
              <button type="button" className="btn btn-outline btn-small" onClick={cancelEditProfile} disabled={profileSaving}>
                Vazgeç
              </button>
            ) : null}
          </div>
        </form>
        )}
      </SectionCard>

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
