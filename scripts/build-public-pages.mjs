// Derleme sonrası (postbuild): herkese açık sayfalar için temiz URL'li statik kopyalar üretir.
//
// GitHub Pages sunucu tarafında yönlendirme yapmaz; /iletisim/ gibi adreslere istek geldiğinde
// dist/iletisim/index.html dosyası döner. Her kopya, index.html ile aynı uygulama kabuğunu içerir
// ve yalnızca sayfaya özgü <title>, description, canonical, robots ve OG/Twitter alanlarını değiştirir.
// Uygulama bu temiz yolu okuyarak (App.tsx > routePath) doğru sayfayı açar; hash'e yönlendirmez.
//
// Bilinmeyen adresler için dist/404.html üretilir (GitHub Pages bunu 404 durum koduyla sunar).
// Bu sayfa noindex'tir; uygulama da temiz yolu tanımadığı için gerçek 404 görünümünü gösterir.

import { readFile, writeFile, mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const DIST = fileURLToPath(new URL("../dist/", import.meta.url));
const SITE = "https://diyetisyen-panel.com.tr";

/** Herkese açık, indekslenmesi istenen sayfalar. Açıklamalar sayfa metinlerinden türetilmiştir. */
const PAGES = [
  {
    slug: "iletisim",
    title: "İletişim | NutriCare",
    description:
      "NutriCare Diyetisyen Paneli için destek ve genel iletişim bilgileri. Destek e-postası: destek@diyetisyen-panel.com.tr"
  },
  {
    slug: "kvkk",
    title: "KVKK Aydınlatma Metni | NutriCare",
    description:
      "6698 sayılı KVKK kapsamında NutriCare Diyetisyen Paneli'nde kişisel ve özel nitelikli sağlık verilerinizin nasıl işlendiğini açıklayan aydınlatma metni."
  },
  {
    slug: "gizlilik",
    title: "Gizlilik Politikası | NutriCare",
    description:
      "NutriCare Diyetisyen Paneli'ni kullanırken hangi bilgilerin toplandığını, nasıl kullanıldığını ve korunduğunu açıklayan Gizlilik Politikası."
  },
  {
    slug: "kullanim-sartlari",
    title: "Kullanım Şartları | NutriCare",
    description:
      "NutriCare Diyetisyen Paneli'ni kullanmadan önce okunması gereken Kullanım Şartları. Paneli kullanmak bu şartların kabulü anlamına gelir."
  },
  {
    slug: "danisan-gizlilik",
    title: "Danışan Uygulaması Gizlilik Politikası | NutriCare",
    description:
      "NutriCare Danışan mobil uygulamasının topladığı veriler, Health Connect sağlık verilerinin kullanımı, paylaşım, saklama süresi ve veri silme hakları."
  }
];

const NOT_FOUND = {
  title: "Sayfa bulunamadı | NutriCare",
  description: "Aradığınız sayfa bulunamadı. NutriCare Diyetisyen Paneli ana sayfasına dönün.",
  path: "/",
  robots: "noindex, nofollow"
};

const escapeAttr = (value) =>
  value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Sayfa başlığı ve meta alanlarını değiştirir; eşleşme yoksa derlemeyi durdurur (sessiz hata olmasın). */
const applyHead = (html, { title, description, path, robots = "index, follow" }) => {
  const url = `${SITE}${path}`;
  const replacements = [
    [/<title>[^<]*<\/title>/, `<title>${escapeAttr(title)}</title>`],
    [/(<meta name="description" content=")[^"]*"/, `$1${escapeAttr(description)}"`],
    [/(<meta name="robots" content=")[^"]*"/, `$1${escapeAttr(robots)}"`],
    [/(<link rel="canonical" href=")[^"]*"/, `$1${escapeAttr(url)}"`],
    [/(<meta property="og:title" content=")[^"]*"/, `$1${escapeAttr(title)}"`],
    [/(<meta property="og:description" content=")[^"]*"/, `$1${escapeAttr(description)}"`],
    [/(<meta property="og:url" content=")[^"]*"/, `$1${escapeAttr(url)}"`],
    [/(<meta name="twitter:title" content=")[^"]*"/, `$1${escapeAttr(title)}"`],
    [/(<meta name="twitter:description" content=")[^"]*"/, `$1${escapeAttr(description)}"`]
  ];
  let out = html;
  for (const [pattern, value] of replacements) {
    if (!pattern.test(out)) {
      throw new Error(`build-public-pages: şablonda eşleşme yok: ${pattern}`);
    }
    out = out.replace(pattern, value);
  }
  return out;
};

const main = async () => {
  const template = await readFile(join(DIST, "index.html"), "utf8");

  for (const page of PAGES) {
    const html = applyHead(template, {
      title: page.title,
      description: page.description,
      path: `/${page.slug}/`
    });
    const target = join(DIST, page.slug, "index.html");
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, html, "utf8");
    console.log(`build-public-pages: /${page.slug}/ -> ${target}`);
  }

  const notFound = applyHead(template, NOT_FOUND);
  await writeFile(join(DIST, "404.html"), notFound, "utf8");
  console.log("build-public-pages: 404.html yazıldı");
};

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
