import React from "react";
import { ArrowLeft, Leaf, Mail } from "lucide-react";
import { LEGAL_LINKS, SUPPORT_EMAIL } from "./LegalPages";

interface Props {
  /** Ana sayfa bağlantısı (tanıtım ya da panel, oturum durumuna göre uygulama tarafından çözülür). */
  homeHref: string;
}

/** Bilinmeyen adresler için gösterilen 404 görünümü. Giriş ekranına düşmez. */
export const NotFoundPage: React.FC<Props> = ({ homeHref }) => (
  <div className="lp legal-page">
    <header className="lp-nav">
      <div className="lp-container lp-nav-inner">
        <a className="lp-brand" href={homeHref}>
          <span className="lp-logo">
            <Leaf size={18} />
          </span>
          <span>
            <strong>NutriCare</strong>
            <small>Diyetisyen Paneli</small>
          </span>
        </a>
      </div>
    </header>

    <main className="legal-main">
      <div className="lp-container">
        <div className="legal-head">
          <span className="lp-eyebrow">Hata 404</span>
          <h1>Sayfa bulunamadı</h1>
          <p className="lp-lead legal-intro">
            Aradığınız adres taşınmış, kaldırılmış ya da hiç var olmamış olabilir.
          </p>
          <a className="btn btn-primary btn-small" href={homeHref}>
            <ArrowLeft size={14} /> Ana sayfaya dön
          </a>
        </div>
      </div>
    </main>

    <footer className="lp-footer">
      <div className="lp-container legal-footer">
        <p>{`© ${new Date().getFullYear()} NutriCare · Diyetisyen Paneli`}</p>
        <nav className="legal-footer-links" aria-label="Yasal bağlantılar">
          {LEGAL_LINKS.map((link) => (
            <a key={link.slug} href={`/${link.slug}/`}>
              {link.label}
            </a>
          ))}
        </nav>
        <p className="legal-contact">
          <Mail size={14} /> İletişim: <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>
        </p>
      </div>
    </footer>
  </div>
);
