import React from "react";
import { Leaf } from "lucide-react";
import { onServerWaking } from "../../api/client";

/** Geliştirme önizleme kapısı: "1" sabit gösterir, "waking" uzun bekleme metinlerini hemen açar. */
type SplashPreview = "1" | "waking" | null;

interface SessionSplashProps {
  /** Oturum hazır olduğunda ekran sönerek kapansın (App.tsx bu sırada splash'ı 200 ms daha tutar). */
  closing?: boolean;
  /** Yalnız geliştirmede: `?splash=1` / `?splash=waking`. Üretimde hep null. */
  preview?: SplashPreview;
  /** "Sayfayı yenile" için; verilmezse `window.location.reload()`. */
  onReload?: () => void;
}

// Titreme önleme: gerçek akışta ekran en erken bu kadar sonra görünür (oturum bu sürede hazırsa hiç görünmez).
const APPEAR_DELAY_MS = 250;
// 3 sn sonra (ya da sunucu uyanıyorken) "sunucu uyanıyor" ipucu.
const WAKING_HINT_MS = 3000;
// 45 sn sonra "hâlâ bekleniyor…" + "Sayfayı yenile".
const LONG_WAIT_MS = 45000;

export default function SessionSplash({
  closing = false,
  preview = null,
  onReload
}: SessionSplashProps) {
  const mountedAt = React.useRef(Date.now());
  // Önizleme ya da kapanış anında hemen görünür; gerçek akışta 250 ms sonra (titreme yok).
  const [visible, setVisible] = React.useState(Boolean(preview) || Boolean(closing));
  const [serverWaking, setServerWaking] = React.useState(false);
  const [, forceTick] = React.useState(0);

  // onServerWaking aboneliği — temizlikte kaldırılır.
  React.useEffect(() => onServerWaking(setServerWaking), []);

  // Gerçek akışta ekranı gecikmeli göster; kısa oturumda hiç görünmesin.
  React.useEffect(() => {
    if (preview || closing) return;
    const t = window.setTimeout(() => setVisible(true), APPEAR_DELAY_MS);
    return () => window.clearTimeout(t);
  }, [preview, closing]);

  // Uzun bekleme metinleri için saniyelik tik (yalnız gerçek akışta).
  React.useEffect(() => {
    if (preview) return;
    const t = window.setInterval(() => forceTick((n) => n + 1), 1000);
    return () => window.clearInterval(t);
  }, [preview]);

  const elapsedMs =
    preview === "1" ? 0 : preview === "waking" ? Number.MAX_SAFE_INTEGER : Date.now() - mountedAt.current;
  const wakingNow = preview === "waking" ? true : serverWaking || elapsedMs >= WAKING_HINT_MS;
  const longWait = preview === "waking" ? true : elapsedMs >= LONG_WAIT_MS;

  const handleReload = (event: React.MouseEvent<HTMLAnchorElement>) => {
    event.preventDefault();
    if (onReload) {
      onReload();
      return;
    }
    window.location.reload();
  };

  return (
    <div className={`splash-backdrop${closing ? " is-closing" : ""}`} aria-hidden={!visible}>
      <div className="splash-glow splash-glow-a" aria-hidden="true" />
      <div className="splash-glow splash-glow-b" aria-hidden="true" />
      <div className={`splash-block${visible ? " is-visible" : ""}${closing ? " is-closing" : ""}`}>
        <div className="splash-badge" aria-hidden="true">
          <Leaf size={30} strokeWidth={2.2} />
          <span className="splash-ring" aria-hidden="true" />
        </div>
        <h1 className="splash-title">NutriCare</h1>
        <p className="splash-subtitle">Diyetisyen Paneli</p>
        <div className="splash-status" role="status" aria-live="polite">
          <p className="splash-line splash-line-main">Oturumunuz hazırlanıyor…</p>
          <p className={`splash-line splash-line-hint${wakingNow ? " is-shown" : ""}`}>
            Sunucu uyanıyor, bu ilk açılışta 1 dakikaya kadar sürebilir.
          </p>
          <p className={`splash-line splash-line-long${longWait ? " is-shown" : ""}`}>
            Hâlâ bekleniyor…{" "}
            <a href="#" className="splash-reload" onClick={handleReload}>
              Sayfayı yenile
            </a>
          </p>
        </div>
      </div>
    </div>
  );
}
