// GitHub Pages `_headers` dosyasını uygulamadığı için `frame-ancestors` HTTP başlığı
// panelde yoktur. Temel clickjacking koruması istemci tarafında sağlanır (OWASP framebust).
(function () {
  try {
    if (window.top !== window.self) {
      window.top.location = window.self.location.href;
    }
  } catch (e) {
    // Cross-origin frame: üst pencere erişimi kısıtlı; yüklenecek içeriği durdur.
    if (typeof window.stop === "function") window.stop();
  }
})();
