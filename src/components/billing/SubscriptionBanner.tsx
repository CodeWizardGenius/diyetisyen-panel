import React, { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { daysUntil, loadSubscription, useSubscription } from "../../features/billing/subscription";
import "./billing.css";

const formatDate = (iso: string | null): string =>
  iso ? new Date(iso).toLocaleDateString("tr-TR", { day: "numeric", month: "long", year: "numeric" }) : "-";

/**
 * Üst bant: deneme bitimi (son 5 gün), ödeme alınamadı (ek süre) ve salt okunur uyarısı.
 * Yedek indirme ve KVKK işlemleri bu bantla kapatılmaz.
 */
export const SubscriptionBanner: React.FC = () => {
  const { data } = useSubscription();
  const navigate = useNavigate();

  useEffect(() => {
    void loadSubscription();
  }, []);

  if (!data) return null;
  const goToBilling = () => navigate("/settings?bolum=abonelik");

  if (data.access === "salt_okunur") {
    return (
      <div className="subscription-banner subscription-banner-danger" role="alert">
        <span>Aboneliğiniz sona erdi. Veriler okunabilir; yeni kayıt için aboneliği yenileyin.</span>
        <button type="button" className="btn btn-primary btn-small" onClick={goToBilling}>
          Abone ol
        </button>
      </div>
    );
  }

  if (data.status === "gecikmis") {
    return (
      <div className="subscription-banner subscription-banner-warning" role="status">
        <span>
          Ödeme alınamadı — kartınızı güncelleyin (ek süre: {formatDate(data.graceEndsAt)}).
        </span>
        <button type="button" className="btn btn-outline btn-small" onClick={goToBilling}>
          Ödemeyi düzelt
        </button>
      </div>
    );
  }

  if (data.status === "deneme") {
    const left = daysUntil(data.trialEndsAt);
    if (left !== null && left <= 5) {
      return (
        <div className="subscription-banner subscription-banner-info" role="status">
          <span>Deneme sürenizin bitmesine {Math.max(left, 0)} gün kaldı.</span>
          <button type="button" className="btn btn-outline btn-small" onClick={goToBilling}>
            Planı seç
          </button>
        </div>
      );
    }
  }

  return null;
};
