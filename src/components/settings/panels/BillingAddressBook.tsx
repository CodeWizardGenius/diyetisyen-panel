import React, { useEffect, useMemo, useState } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { billingApi, isReadOnlyError } from "../../../api/billing";
import type { BillingAddress, BillingAddressDraft } from "../../../api/billingTypes";
import { errorMessage, isApiError } from "../../../api";
import { markReadOnly } from "../../../features/billing/subscription";
import { matchOption, useIller } from "../../../features/billing/turkiyeKonum";
import { useToast } from "../../ui/toast";
import { Field, SectionCard } from "../ui";

const MAX_ADDRESSES = 10;

/** Sunucu doğrulama hatalarında alanın altında mesaj gösterilen fatura alanları. */
const ADDRESS_FIELDS = new Set([
  "title",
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

type Editing = { mode: "new" } | { mode: "edit"; address: BillingAddress } | null;

/**
 * Fatura adres defteri (e-ticaret sitelerindeki gibi): kayıtlı adresler kart olarak listelenir,
 * "Yeni adres ekle" / "Düzenle" formu açar. Ödemede varsayılan adres kullanılır.
 */
export const BillingAddressBook: React.FC<{ disabled?: boolean }> = ({ disabled = false }) => {
  const { showToast } = useToast();
  const iller = useIller();
  const [addresses, setAddresses] = useState<BillingAddress[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [editing, setEditing] = useState<Editing>(null);
  const [saving, setSaving] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [billKind, setBillKind] = useState<"bireysel" | "kurumsal">("bireysel");
  const [city, setCity] = useState("");
  const [district, setDistrict] = useState("");
  const [taxOffice, setTaxOffice] = useState("");
  const [makeDefault, setMakeDefault] = useState(false);

  const selectedIl = useMemo(() => iller?.find((il) => il.ad === city) ?? null, [iller, city]);
  const editingAddress = editing?.mode === "edit" ? editing.address : null;

  const load = async () => {
    try {
      const list = await billingApi.faturaAdresleri();
      setAddresses(list);
      if (list.length === 0) setEditing((current) => current ?? { mode: "new" });
    } catch (error) {
      showToast(`Fatura adresleri yüklenemedi: ${errorMessage(error)}`, "error");
    } finally {
      setLoaded(true);
    }
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Form seçimlerini adrese (listedeki yazımla eşleyerek) ya da boş forma ayarlar. */
  const applySelections = (source: BillingAddress | null) => {
    setBillKind(source?.kind ?? "bireysel");
    if (!source || !iller) {
      setCity("");
      setDistrict("");
      setTaxOffice("");
      return;
    }
    const il = iller.find((item) => item.ad === matchOption(iller.map((x) => x.ad), source.city));
    setCity(il?.ad ?? "");
    setDistrict(il ? matchOption(il.ilceler, source.district) : "");
    setTaxOffice(il ? matchOption(il.vergiDaireleri, source.taxOffice) : "");
  };

  // İl listesi form açıkken geç gelirse seçimleri yeniden eşle.
  useEffect(() => {
    if (editing) applySelections(editingAddress);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [iller]);

  const openNew = () => {
    applySelections(null);
    setMakeDefault(false);
    setFieldErrors({});
    setEditing({ mode: "new" });
  };

  const openEdit = (address: BillingAddress) => {
    applySelections(address);
    setFieldErrors({});
    setEditing({ mode: "edit", address });
  };

  const closeForm = () => {
    setFieldErrors({});
    setEditing(null);
  };

  const changeCity = (value: string) => {
    setCity(value);
    setDistrict("");
    setTaxOffice("");
  };

  const failToast = (error: unknown, prefix: string) => {
    if (isReadOnlyError(error)) markReadOnly();
    showToast(`${prefix}: ${errorMessage(error)}`, "error");
  };

  const save = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!editing) return;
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
    const draft: BillingAddressDraft = {
      title: String(form.get("title") ?? "").trim() || undefined,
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
    setSaving(true);
    setFieldErrors({});
    const request =
      editing.mode === "edit"
        ? billingApi.faturaAdresiGuncelle(editing.address.id, draft)
        : billingApi.faturaAdresiEkle(draft, makeDefault);
    request
      .then(async () => {
        const time = new Date().toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit" });
        showToast(`${editing.mode === "edit" ? "Fatura adresi güncellendi" : "Fatura adresi eklendi"} (${time}).`, "success");
        setEditing(null);
        await load();
      })
      .catch((error: unknown) => {
        if (isReadOnlyError(error)) markReadOnly();
        const issues: Record<string, string> = {};
        const other: string[] = [];
        if (isApiError(error)) {
          for (const issue of error.issues ?? []) {
            if (issue.field && ADDRESS_FIELDS.has(issue.field)) issues[issue.field] = issue.message;
            else other.push(issue.message);
          }
        }
        setFieldErrors(issues);
        const detail =
          other.length > 0 ? other.join(" ") : Object.keys(issues).length > 0 ? "işaretli alanları düzeltin." : errorMessage(error);
        showToast(`Kaydedilmedi: ${detail}`, "error");
      })
      .finally(() => setSaving(false));
  };

  const remove = (address: BillingAddress) => {
    if (!window.confirm(`"${address.title}" adresi silinsin mi?`)) return;
    setSaving(true);
    billingApi
      .faturaAdresiSil(address.id)
      .then(async () => {
        showToast("Fatura adresi silindi.", "success");
        if (editingAddress?.id === address.id) setEditing(null);
        await load();
      })
      .catch((error: unknown) => failToast(error, "Silinemedi"))
      .finally(() => setSaving(false));
  };

  const makeDefaultAddress = (address: BillingAddress) => {
    setSaving(true);
    billingApi
      .faturaAdresiVarsayilan(address.id)
      .then(async () => {
        showToast(`"${address.title}" ödemede kullanılacak adres oldu.`, "success");
        await load();
      })
      .catch((error: unknown) => failToast(error, "Değiştirilemedi"))
      .finally(() => setSaving(false));
  };

  const locked = disabled || saving;

  return (
    <SectionCard title="Fatura adresleri" description="Ödeme ve fatura için gereklidir. Ödemede varsayılan adres kullanılır; fatura elle kesilir.">
      {!loaded ? (
        <p className="muted">Fatura adresleri yükleniyor…</p>
      ) : (
        <>
          {addresses.length > 0 ? (
            <div className="address-grid">
              {addresses.map((address) => (
                <div key={address.id} className={address.isDefault ? "billing-summary billing-summary-default" : "billing-summary"}>
                  <div className="billing-summary-head">
                    <div>
                      <strong>{address.title}</strong>{" "}
                      {address.isDefault ? <span className="badge badge-emerald">Varsayılan</span> : null}{" "}
                      <span className="badge badge-slate">{address.kind === "kurumsal" ? "Kurumsal" : "Bireysel"}</span>
                    </div>
                  </div>
                  <dl className="billing-summary-list">
                    <dt>{address.kind === "kurumsal" ? "Firma" : "Ad soyad"}</dt>
                    <dd>{address.kind === "kurumsal" ? address.companyName ?? address.fullName : address.fullName}</dd>
                    {address.kind === "kurumsal" ? (
                      <>
                        <dt>Yetkili</dt>
                        <dd>{address.fullName}</dd>
                        <dt>Vergi dairesi / VKN</dt>
                        <dd>
                          {address.taxOffice ?? "-"} / {address.taxNoMasked ?? "-"}
                        </dd>
                      </>
                    ) : (
                      <>
                        <dt>TCKN</dt>
                        <dd>{address.identityNoMasked ?? "-"}</dd>
                      </>
                    )}
                    <dt>Adres</dt>
                    <dd>
                      {address.address}
                      <br />
                      {[address.district, address.city].filter(Boolean).join(" / ")}
                    </dd>
                    <dt>İletişim</dt>
                    <dd>
                      {address.email}
                      <br />
                      {address.phone}
                    </dd>
                  </dl>
                  {!address.district ? (
                    <p className="field-error">İlçe bilgisi eksik. Güncellemek için "Düzenle"ye tıklayın.</p>
                  ) : null}
                  <div className="billing-summary-actions">
                    <button type="button" className="btn btn-outline btn-small" onClick={() => openEdit(address)} disabled={locked}>
                      <Pencil size={14} /> Düzenle
                    </button>
                    <button type="button" className="btn btn-outline btn-small" onClick={() => remove(address)} disabled={locked}>
                      <Trash2 size={14} /> Sil
                    </button>
                    {!address.isDefault ? (
                      <button type="button" className="btn btn-outline btn-small" onClick={() => makeDefaultAddress(address)} disabled={locked}>
                        Varsayılan yap
                      </button>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>
          ) : null}

          {!editing && addresses.length < MAX_ADDRESSES ? (
            <button type="button" className="btn btn-primary btn-small address-add" onClick={openNew} disabled={locked}>
              <Plus size={14} /> Yeni adres ekle
            </button>
          ) : null}
          {!editing && addresses.length >= MAX_ADDRESSES ? (
            <p className="muted">En fazla {MAX_ADDRESSES} fatura adresi kaydedilebilir.</p>
          ) : null}

          {editing ? (
            <form
              key={editingAddress?.id ?? "new"}
              className="settings-form address-form"
              onSubmit={save}
            >
              <h4 className="address-form-title">{editing.mode === "edit" ? "Adresi düzenle" : "Yeni fatura adresi"}</h4>
              <Field label="Adres başlığı" htmlFor="bill-title" hint='Örn. "Klinik", "Ev"' error={fieldErrors.title}>
                <input id="bill-title" name="title" className="input" maxLength={40} defaultValue={editingAddress?.title ?? ""} />
              </Field>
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
                <input id="bill-name" name="fullName" className="input" defaultValue={editingAddress?.fullName ?? ""} required />
              </Field>
              {billKind === "bireysel" ? (
                <Field
                  label="TCKN"
                  htmlFor="bill-tckn"
                  error={fieldErrors.identityNo}
                  hint={
                    editingAddress?.kind === "bireysel" && editingAddress.identityNoMasked
                      ? `Kayıtlı: ${editingAddress.identityNoMasked}. Değiştirmeyecekseniz boş bırakın.`
                      : "11 haneli"
                  }
                >
                  <input id="bill-tckn" name="identityNo" className="input" inputMode="numeric" maxLength={11} />
                </Field>
              ) : (
                <>
                  <Field label="Firma adı" htmlFor="bill-company" error={fieldErrors.companyName}>
                    <input id="bill-company" name="companyName" className="input" defaultValue={editingAddress?.companyName ?? ""} required />
                  </Field>
                  <Field
                    label="VKN"
                    htmlFor="bill-vkn"
                    error={fieldErrors.taxNo}
                    hint={
                      editingAddress?.kind === "kurumsal" && editingAddress.taxNoMasked
                        ? `Kayıtlı: ${editingAddress.taxNoMasked}. Değiştirmeyecekseniz boş bırakın.`
                        : "10 haneli"
                    }
                  >
                    <input id="bill-vkn" name="taxNo" className="input" inputMode="numeric" maxLength={10} />
                  </Field>
                </>
              )}
              <Field label="E-posta" htmlFor="bill-email" error={fieldErrors.email}>
                <input id="bill-email" name="email" type="email" className="input" defaultValue={editingAddress?.email ?? ""} required />
              </Field>
              <Field label="Telefon" htmlFor="bill-phone" error={fieldErrors.phone}>
                <input id="bill-phone" name="phone" className="input" defaultValue={editingAddress?.phone ?? ""} required />
              </Field>
              <Field label="Adres" htmlFor="bill-address" error={fieldErrors.address}>
                <input id="bill-address" name="address" className="input" defaultValue={editingAddress?.address ?? ""} required />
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
              {editing.mode === "new" && addresses.length > 0 ? (
                <label className="label">
                  <input id="bill-default" name="default" type="checkbox" checked={makeDefault} onChange={(event) => setMakeDefault(event.target.checked)} /> Varsayılan
                  adres yap (ödemede bu adres kullanılır)
                </label>
              ) : null}
              <div className="settings-field-row">
                <button type="submit" className="btn btn-primary btn-small" disabled={locked}>
                  {saving ? "Kaydediliyor…" : editing.mode === "edit" ? "Değişiklikleri kaydet" : "Adresi kaydet"}
                </button>
                {addresses.length > 0 ? (
                  <button type="button" className="btn btn-outline btn-small" onClick={closeForm} disabled={saving}>
                    Vazgeç
                  </button>
                ) : null}
              </div>
            </form>
          ) : null}
        </>
      )}
    </SectionCard>
  );
};
