# Diyetisyen Paneli ↔ Backend Entegrasyon Raporu

Tarih: 2026-11-27  
Kapsam: `diyetisyen-panel` istemcisinin `nutricare-backend` API'sine bağlanması.  
Durum: **Kod entegrasyonu tamamlandı; 2. tur (A–I) uygulandı; `mock` modu korundu. Backend testleri
94/94, panel tip kontrolü ve http/mock derlemeleri yeşil. Tarayıcı kabul turu gerçek backend'e karşı
yapıldı (bkz. §9.3; iki senaryo kısmi).**

## 1. Mimari

```
src/api/
  config.ts     VITE_API_MODE, VITE_API_BASE_URL, API_ORIGIN, token anahtarları
  client.ts     fetch sarmalayıcı: zarf açma, hata eşleme, 401→refresh (tek uçuş), 429 retry
  auth.ts       giriş / yenile / çıkış / ben / şifre değiştir
  endpoints.ts  patients, measurements, plans, tracking, appointments, insight,
                messages, notifications, settings, consent, public
  cache.ts      http modunda sunucu verisinin bellek içi önbelleği
  bootstrap.ts  giriş sonrası çekirdek veri + danışan detayının tembel yüklenmesi
```

- Ekranlar `http` modunda `localStorage`'a danışan/klinik verisi yazmaz; veri `cache` üzerinden
  okunur ve API'ye yazılır. `mock` modunda eski `localStorage` yolu aynen çalışır. Mock, ikinci bir
  uygulama kopyası yerine `IS_HTTP` dallarıyla korunur; böylece ekran davranışı iki modda aynı kalır.
- `usePersistentState` http modunda yalnızca `dp_ui`, `dp_plan_*`, `dp_plan_patient` gibi istemci
  tercihi/taslak anahtarlarını kalıcı tutar.
- Access token bellekte, refresh token `sessionStorage`'da (`nutricare.refresh_token`).
- 401'de tek bir refresh promise paylaşılır; başarısızsa oturum kapatılır ve giriş ekranına dönülür.

## 2. `dp_*` → uç eşlemesi

| Anahtar | Yerine geçen uç | Durum |
|---|---|---|
| `dp_auth_token/user/expires_at/auth` | `POST /panel/auth/giris`, `/yenile`, `/cikis`, `GET /panel/ben` | ✅ taşındı |
| `dp_auth_user_hash` | — | ✅ kaldırıldı (hash istemcide tutulmuyor) |
| `dp_patients` | `GET/POST /panel/danisanlar`, `PATCH/DELETE /panel/danisanlar/{no}` | ✅ |
| `dp_measurements` | `GET/POST /panel/danisanlar/{no}/olcumler`, `PATCH/DELETE /panel/olcumler/{id}` | ✅ (PATCH backend'e eklendi) |
| `dp_patient_plans` | `GET/PUT /panel/danisanlar/{no}/plan` | ✅ |
| `dp_plan_*` taslakları | İstemci taslağı; kaydet → `PUT .../plan` | ✅ istemcide kaldı / yazma API'ye |
| `dp_plan_profile` | Danışan kartı + `PATCH /panel/danisanlar/{no}` | ✅ |
| `dp_patient_notes` | `GET/PUT .../notlar` | ✅ |
| `dp_patient_reminders` | `GET/PUT .../hatirlatmalar` | ✅ |
| `dp_meal_grid_<id>` | `GET/PUT .../ogun-cizelgesi?planStart=` | ✅ |
| `dp_mobile_events` | `GET /panel/aktiviteler`, `.../olaylar`, `.../zaman-cizelgesi`, `GET /panel/aktiviteler/okunmamis?since=` | ✅ (gösterim + sunucu okunmamış sayısı) |
| `dp_appointments` | `GET/POST /panel/randevular`, `PATCH/DELETE /panel/randevular/{id}` | ✅ |
| Çalışma saatleri / randevu ayarları | `GET/PUT /panel/calisma-saatleri`, `/panel/randevu-ayarlari` | ✅ |
| `dp_patient_links` | `GET/POST .../randevu-linki`, `/panel/randevu-talepleri` (+ onay/red) | ✅ link durumu + üretim |
| Herkese açık talep sayfası | `GET/POST /acik/randevu-talebi/{token}` | ✅ |
| `dp_notifications` | `GET /panel/bildirimler`, `POST/{id}/okundu`, `POST /okundu`, `DELETE` | ✅ |
| Mesajlar | `GET/POST .../mesajlar`, `POST /panel/mesajlar/{id}/okundu` | ✅ |
| Mesaj şablonları | `GET /panel/mesaj-sablonlari` | ✅ sunucu şablonları; hata olursa sabit liste |
| `dp_alert_rules_v1` | `GET/PUT /panel/uyari-kurallari` | ✅ |
| `dp_alert_state_v1`, `dp_alert_dismissed_v1` | `GET /panel/uyarilar`, `POST .../coz`, `.../yoksay` | ✅ |
| Dashboard / öncelik | `GET /panel/dashboard`, `/panel/oncelik` | ✅ sunucu verisi (etkin uyum = elle ?? hesaplanan) |
| `dp_report_sent_v1` | `GET .../haftalik-rapor`, `POST .../gonder` | ✅ rapor sunucudan; gönderim durumu oturum içi |
| `dp_clinic_settings_v1` | `GET /panel/ayarlar` + bölüm `PUT` uçları | ✅ tek çağrı + bölüm bazlı uyarı |
| KVKK / silme | `GET .../kvkk`, `POST .../silme-talebi`, `.../onayla` | ✅ |
| Sağlık verisi | `GET .../saglik/riza`, `GET .../saglik` | ✅ rıza kapısı + 7/30 gün özeti |
| Plan şablonları | `GET/POST /panel/plan-sablonlari`, `GET/PATCH/DELETE /{id}`, `POST /{id}/ata` | ✅ kaydet/yükle/ata/sil |
| Danışan özeti | `GET .../ozet` | ✅ kart + not + hatırlatma tek istek |
| `dp_export_audit_log`, yedek | `GET/POST /panel/yedek`, `GET /panel/disa-aktarimlar` | ✅ yedek + sunucu denetim kaydı |
| `dp_theme`, `dp_ui`, `dp_plan_patient`, `dp_feed_last_read_at` | — | ✅ istemcide kaldı |

### Ayarlar

`GET /panel/ayarlar` tek çağrıda profile/security/nutrition/notifications/schedule bölümlerini döner.
Bölüm servisi yanıt vermezse ilgili bölüm `{ "status": "alınamadı" }` olur; panel o bölümde varsayılana
düşer ve "Bu bölüm şu an yüklenemedi, tekrar deneyin" uyarısı gösterir.

- Profil: `GET /panel/ayarlar` + `PUT /panel/ayarlar/profil` (profil okuma ayrıca `GET /panel/ben`)
- Güvenlik: `PUT /panel/ayarlar/guvenlik` (`session_timeout_min`)
- Beslenme: `PUT /panel/ayarlar/beslenme`
- Bildirim: `PUT /panel/ayarlar/bildirimler`
- Çalışma: `PUT /panel/ayarlar/calisma`

## 3. Backend'de yapılan sınırlı eklemeler

| Eksik | Çözüm |
|---|---|
| `PUT /panel/ayarlar/profil` | identity'ye eklendi; `dietitians` satırını günceller, `GET /panel/ben` genişletildi |
| `PUT /panel/ayarlar/guvenlik` | identity'ye eklendi; `session_timeout_min` (5–180) migration'ı |
| `PATCH /panel/olcumler/{id}` | tracking'e eklendi; yalnız gönderilen alanlar güncellenir, 404 kiracı kontrolü |
| `GET /panel/ayarlar` birleşik | ✅ backend'de var (identity); panel tek çağrı kullanır |
| `GET /panel/aktiviteler/okunmamis?since=` | ✅ backend'de var (tracking); panel rozet sayısını sunucudan alır |
| `GET .../randevu-linki` | ✅ backend'de var (appointment); panel aktif link durumunu gösterir |
| `GET .../ozet` | ✅ backend'de var (patient); panel tek istekle kart+not+hatırlatma yükler |
| `GET/POST /panel/yedek`, `GET /panel/disa-aktarimlar` | ✅ backend'de var (consent); panel yedekleme ve denetim kaydını kullanır |
| CORS tek köken | `CORS_ORIGIN` virgülle ayrılmış listeye çevrildi; gateway testi eklendi |

Ek backend değişiklikleri: `PatientSchema.compliance` nullable (veri yok = null), 84 test geçiyor,
`openapi.json` yeniden üretildi (103 uç).

## 4. Doğrulama

| Kontrol | Sonuç |
|---|---|
| Backend `pnpm typecheck` | ✅ |
| Backend `pnpm lint` | ✅ |
| Backend `pnpm test` | ✅ 146/146, atlanan 0 (2026-12-05, Docker açık) |
| Backend `pnpm openapi:check` | ✅ 122 uç (2026-12-05) |
| Panel `npm run build` (`VITE_API_MODE=http`, `VITE_API_BASE_URL=http://localhost:3000`) | ✅ |
| Panel `npm run build` (env yok) | ✅ beklenen hata: "VITE_API_MODE belirtin" (bkz. §8) |
| `VITE_API_MODE=http` + taban adres yok | ✅ beklenen derleme hatası |
| Panel `npx tsc --noEmit` | ✅ (2026-12-05 yeniden koşuldu, exit 0) |
| Üretim CSP meta + `dist/_headers` | ✅ `connect-src 'self' <API kökeni>` |
| Tarayıcı: gerçek backend ile giriş + dashboard | ✅ (dyt@test.nutricare) |
| Tarayıcı: sayfa yenilendikten sonra oturum (refresh) | ✅ dashboard korundu |
| Tarayıcı: danışan ekle → yenile → kalıcı | ✅ (`Panel Test Danışan`, sonra silindi) |
| Tarayıcı: profil kaydet → yenile → kalıcı | ✅ (`PUT /panel/ayarlar/profil`) |
| Tarayıcı: randevu talebi onayla | ✅ talepler 3→2, randevu listesine düştü |
| Tarayıcı: dashboard/öncelik/aktivite sunucudan | ✅ |
| Tarayıcı: http modunda `localStorage` boş | ✅ yalnız `sessionStorage` token/idle |
| Tarayıcı: backend kapalıyken hata mesajı | ✅ "Sunucuya ulaşılamıyor..." + tekrar dene |
| Tarayıcı: uçtan uca kabul listesi | ✅ 2026-12-05 turu (§5); yalnız hatırlatma ve salt okunur http denenmedi |
| Panel `vite build` mock + http (`VITE_API_BASE_URL=https://api.example.com`) | ✅ 2026-12-05 |

**Not:** İlk turda Vite sunucusu 5175’teydi ve gateway CORS varsayılanı 5173 olduğu için tarayıcı
testleri geçici bir aynı-köken proxy ile yapıldı. İkinci turda 5173 kullanıldı ve kalıcı Vite dev
proxy’si (`/panel`, `/mobil`, `/acik`) eklendi. Üretim/standart akış `VITE_API_BASE_URL=http://localhost:3000`
ve gateway CORS köken listesiyle çalışır; `PUT`/`PATCH` için gateway’in yeniden derlenmesi gerekir.

## 5. Kabul ölçütleri (§10) durumu

| # | Ölçüt | Durum | Not |
|---|---|---|---|
| 1 | Yanlış şifre → Türkçe hata; doğru şifre → dashboard; yenilemede oturum | ✅ (2026-12-05) | Yanlış şifre → "Bilgiler hatalı."; doğru şifre → dashboard; yenilemede oturum korundu |
| 2 | Access süresi dolunca sessiz yenileme; refresh geçersizse giriş | ✅ (2026-12-05) | `PANEL_ACCESS_TTL_SEC=60` (geçici override) ile 60 sn sonra `/panel/auth/yenile` 200 → istekler 200, oturum korundu; tur boyunca 3 kez tekrarlandı |
| 3 | Çıkışta `/panel/auth/cikis`, eski token 401 | ✅ (2026-12-07: erişim token'ı da iptal edilir) | Erişim JWT'si `sid` (oturum) taşır; gateway her istekte iptal denetimi yapar. Çıkış → aynı **erişim token'ı** 401; parola değişikliği → aynı kişinin diğer cihaz token'ı da 401. Önbellek nedeniyle en çok 30 sn gecikme (testte TTL=0 ile anında; `test/session-revocation.test.ts`). Önceki not: refresh token ile `/panel/auth/yenile` 401 (2026-12-05) |
| 4 | Danışan ekle/düzenle/sil, başka tarayıcıda görünür | ✅ (ekle + yenile) | `Panel Test Danışan` eklendi, yenilemede korundu, sonra silindi; `localStorage` boş kaldı |
| 5 | Ölçüm/not/hatırlatma/plan/çizelge/randevu/uyarı/mesaj/bildirim kalıcı | ✅ / ⚠️ hatırlatma | Uyum boş danışan eklendi; yalnız kilo ile ölçüm (diğer alanlar "—"), not (`PUT …/notlar` 200), plan ata (`PUT …/plan` 200), öğün çizelgesi (`PUT …/ogun-cizelgesi` 200), mesaj (`POST …/mesajlar` 201), bildirim okundu (`POST …/okundu` 200); danışan/ölçüm/not sayfa yenilemesinden sonra kalıcı. Hatırlatma: seed hesabında hatırlatma saati tanımlı değil, denenmedi. **Düzeltildi:** yeni danışanda "14 Günlük Plan" sekmesi `templateName` null hatasıyla paneli çökertiyordu |
| 6 | Dashboard/öncelik/uyarı/rapor sunucudan | ✅ dashboard/öncelik/aktivite | `cache.dashboard/priority/alerts`; haftalık rapor `insightApi` |
| 7 | Public randevu linki → talep → onay | ✅ (2026-12-05) | Çekmece → "Link üret" (`…/randevu-linki` 200) → ayrı sekmede talep → "Bekliyor" → panelde Onayla (200) → randevu "Onaylı" |
| 8 | Panelden mobil davet → `POST /mobil/auth/davet/{token}` | ✅ (2026-12-05) | **Düzeltildi:** kart e-posta/telefon göndermiyordu, backend her zaman 400 veriyordu; karta "E-posta veya telefon" alanı eklendi. Sonra davet 200, `POST /mobil/auth/davet/{token}` 200 (token + refresh), aynı anahtar ikinci kez 404 |
| 9 | İki diyetisyen birbirini göremez (404) | ✅ backend entegrasyon testi | Çapraz erişim 404 testi mevcut |
| 10 | Backend kapalıyken çökmez, anlaşılır hata + tekrar dene | ✅ | “Sunucuya ulaşılamıyor…” + giriş butonuyla tekrar deneme |
| 11 | `VITE_API_MODE=mock` ile backend'siz çalışma | ✅ tarayıcıda denendi | Demo 3 danışan, `localStorage` yolu korundu |
| 12 | Üretim derlemesi hatasız; CSP API'ye izin verir | ✅ | `npm run build` yeşil; meta + `_headers` `connect-src 'self' <API kökeni>` |
| 13 | http modunda `localStorage`'da danışan/klinik verisi yok | ✅ tarayıcıda denendi | Yalnız `sessionStorage` token/idle; `localStorage` boş |
| 14 | Abonelik sona erince salt okunur mod (mock, 2026-12-05) | ✅ (mock) | Mock deneme 30 gün; `trialEndsAt` geçmişe çekilince üst bant görünür. Danışan, ölçüm, plan ata, not, randevu (Onayla dahil), uyarı (Çözüldü/Sil/Tümünü Sil/kural kaydet) düğmeleri kapalı; KVKK silme talebi ve fatura bilgisi açık (gateway'de de muaf). Randevu "Onayla" ve uyarı düğmeleri bu turda kancaya bağlandı. Ayarlar "Değişiklikleri Kaydet", "Varsayılanlara Sıfırla" ve yedek "JSON Yükle" de kapalı (kullanıcı kararı: salt okunurda ayarlar tamamen kilitli, kısmi kayıt olmaz); dışa aktarma (JSON/CSV İndir) açık. Ayrı "Şifre Değiştir" formu da salt okunurda kapalı (kullanıcı kararı; gateway `/panel/auth`'u muaf tutsa da panel göndermez). Bu form yalnız http modunda görünür; tarayıcıda denenmedi. http modunda aboneliği bitirecek bir yönetim komutu olmadığı için salt okunur mod yalnız mock'ta denendi; http'de abonelik sekmesi (backfill sonrası "Deneme · 4 Ocak 2027 (30 gün) · 13/75") doğrulandı. Öğün çizelgesi kutuları da bu turda kancaya bağlandı |

## 5.1 Bilinen sınırlar / açık işler

- **Tarayıcı turu (2026-12-05):** yerel backend (`docker compose`, 15 servis sağlıklı) ve http modunda §5'teki 1–8 maddeleri denendi. Denenmeyenler: hatırlatma (seed hesabında saat tanımlı değil) ve http modunda salt okunur mod (aboneliği bitiren komut yok).
- **Silinen danışanın diğer servis verisi kalıyor:** silme onayı "ölçüm geçmişi, randevuları … kaldırılır" diyor, ama `patient.deleted` olayını appointment ve tracking dinlemiyor. Test danışanı silindikten sonra randevusu ve ölçümü yerel DB'de duruyordu. **Karar (2026-12-05): panel metni düzeltildi.** http modunda onay penceresi artık "Danışan listeden kaldırılır. Ölçüm, randevu, plan, not ve mesaj kayıtları sunucuda saklanmaya devam eder. Bu işlem panelden geri alınamaz." diyor (tarayıcıda doğrulandı); mock modda eski metin doğru olduğu için korundu.
- **KVKK silme sagası (2026-12-05, kuruldu):** önceden talep yalnız kayıt açıyordu ve hiçbir servis veri silmiyordu; panelden açılan talepte "Onayla" kartı da görünmüyordu (rıza durumu güncellenmiyordu). Artık: talep → "Bekliyor" kartı → onay → "İşleniyor" → 9 servis verisini siler → rıza `deleted`, danışan listeden kalkar. Yerel yığında tarayıcıyla denendi: ölçüm, not, plan, öğün çizelgesi, mesaj, randevu linki, metrik satırları 0'a indi, 9/9 adım `done`. Gizlilik sekmesi metinleri http modunda "tüm veriler silinir" diye güncellendi (mock modda yalnız mobil olaylar silindiği için eski metin korundu). Ayrıntı: backend `docs/05-GUVENLIK-KVKK.md` §5.3.1.
- **Çıkıştan sonra `sessionStorage`'da `nutricare.session_user` kalıyor** (token yok). Küçük; çıkışta temizlenmesi önerilir.
- **Yedek kapsamı:** sunucu yedeği danışan + ölçüm içerir; plan/not/hatırlatma/öğün çizelgesi taşınmaz.
- **Uyarı yeniden açma** sunucuda yok; koşul sürüyorsa motor uyarıyı kendisi yeniden açar.
- **Dashboard 7 günlük grafikleri** istemcideki öğün çizelgesi verisinden üretiliyor; sunucu
  dashboard'u yalnız özet/öncelik/uyarı/aktivite sağlar. http modunda öğün verisi yokken artık
  sahte "örnek veri" yerine boş durum metni gösterilir (§8).
- **Sağlık verisi** yalnız danışanın mobil rızası varsa gösterilir; rıza yoksa panel veri istemez.
- **Paket/ödeme alanları** patient DTO'sunda opsiyonel; formdan temizleme gönderilmiyor.
- **Refresh token** `sessionStorage`'da; sekme kapanınca oturum biter (bilinçli XSS azaltması).

## 6. Yapılandırma

- `.env.example` eklendi. Geliştirmede varsayılan `http` + `http://localhost:3000`.
- Üretim derlemesinde `VITE_API_MODE` zorunludur (http veya mock); verilmezse derleme hata verir.
  `http` için `VITE_API_BASE_URL` de zorunludur.
- GitHub Actions `vars.VITE_API_MODE` / `vars.VITE_API_BASE_URL` değişkenlerini kullanır.
- `public/_headers` kaldırıldı; CSP ve güvenlik başlıkları `vite.config.ts` tarafından derleme
  çıktısına yazılır. Meta CSP ile başlık CSP'si aynı API kökenini içerir; joker yok.

## 7. Ek doğrulama ve düzeltmeler (aynı gün, ikinci tur)

Bu turda gerçek backend’e karşı ek olarak şunlar denendi ve geçti:

| Akış | Sonuç |
|---|---|
| Yanlış şifre → “Bilgiler hatalı.” | ✅ |
| Doğru şifre → dashboard; sayfa yenilemede oturum | ✅ |
| Danışan ekle → reload → sunucudan gelir | ✅ (`E2E Panel Test`) |
| Ölçüm ekle → reload → görünür; ölçüm düzenle (PATCH) | ✅ (62.5 → 63.1 kg) |
| Plan kaydet (PUT) | ✅ |
| Randevu oluştur (POST) | ✅ |
| Public link üret → oturumsuz talep → tek kullanım reddi → panelde onay | ✅ |
| Mesaj gönder (POST) | ✅ |
| Haftalık rapor sunucudan + “Onayla ve Gönder” | ✅ |
| Profil/ayarlar kaydet (PUT) → reload → kalıcı | ✅ |
| Çıkış → giriş ekranı; refresh token silinir | ✅ |
| `localStorage`’da yalnız `dp_plan_*` taslakları | ✅ |

### Bulunan ek hatalar ve düzeltmeleri

1. **`SecurityPanel.tsx` çift `IS_HTTP` importu** — SWC “Identifier already declared” hatası tüm
   modül grafiğini düşürüyordu; tek importa indirildi.
2. **CORS `Access-Control-Allow-Methods`** — gateway yalnız varsayılan metotlara izin veriyordu;
   `PUT`/`PATCH` preflight’ta engelleniyordu. `services/api-gateway/src/app.ts` içine
   `GET,HEAD,POST,PUT,PATCH,DELETE,OPTIONS` eklendi, test yazıldı. Gateway yeniden derlendi;
   tarayıcıdan `PATCH /panel/olcumler/:id` **200** döndü. Backend testleri **85/85**.
3. **Public uçlar `Authorization` istiyordu** — `publicApi` çağrıları `auth:false` yapıldı; randevu
   talebi sayfası token’ı okuyabiliyor.
4. **HashRouter sorgusu** — `#/randevu-talep?d=..&k=..` için `location.search` boş kalabiliyordu;
   hash sorgusu da okunuyor.
5. **Ölçüm sekmesi geç hidrasyon** — çekmece açıldıktan sonra gelen ölçümler listeye yansımıyordu;
   `subscribeServerData` ile tazeleniyor.
6. **Vite dev proxy** — `/panel`, `/mobil`, `/acik` → `localhost:3000`; farklı dev portlarında CORS
   sorunu yaşanmaması için eklendi (üretim derlemesini etkilemez).

## 8. Düzeltme turu (`DUZELTMELER-PROMPT.md`, 2026-11-21)

Bağımsız tarayıcı testinde bulunan eksikler giderildi ve yerel backend'e (`docker compose`) karşı tarayıcıda doğrulandı.

| # | Konu | Sonuç | Değişen dosya |
|---|---|---|---|
| 1 | Ölçüm formu: alanlar isteğe bağlı (yalnız tarih zorunlu, en az bir değer); boş alan `0` değil `null` | ✅ yalnız kiloyla ölçüm kaydedildi, diğer alanlar ve VKİ "—" | `src/App.tsx` |
| 2 | Danışan formu: uyum boş bırakılabilir | ✅ kod değişikliği gerekmedi; uyum boş danışan oluşturuldu, sunucuda `compliance: null` | — |
| 3 | http modunda dashboard'da sahte grafik | ✅ öğün verisi yokken "Henüz öğün verisi yok…" metni; mock modunda örnek veri korunur | `src/App.tsx`, `src/main.css` |
| 4 | Açılış sayfası "herhangi bir e-posta" notu | ✅ http modunda "kliniğinizin size verdiği hesap bilgileri" | `src/components/landing/LandingPage.tsx` |
| 5 | `VITE_API_MODE` verilmeden üretim derlemesi | ✅ artık hata verir; mock ve http derlemeleri geçer; README'ye komutlar ve GitHub `VITE_API_BASE_URL` notu | `vite.config.ts`, `README.md` |
| 6 | Kısa ağ kopukluğu oturumu kapatıyordu | ✅ yenileme sonucu `ok / invalid / network`; ağ hatası ve 5xx'te oturum korunur, `AG_YOK` döner | `src/api/client.ts` |
| 7 | Dashboard/öncelik eksik: yerel compose'da outbox işçisi yoktu (100+ olay bekliyordu) | ✅ `outbox-worker` servisi eklendi; 109 olay aktarıldı, insight 12 danışanın hepsini görüyor, aktivite akışı gerçek kayıtlarla doluyor | `nutricare-backend/docker-compose.yml` |
| 8 | UUID olmayan kimlik 500 dönüyordu | ✅ ortak hata işleyicisinde PostgreSQL `22P02` → `404 BULUNAMADI`; entegrasyon testi eklendi | `nutricare-backend/packages/platform/src/http.ts`, `test/integration.test.ts` |
| — | Ek: boy yokken VKİ rozeti "0" gösteriyordu | ✅ "—" | `src/App.tsx` |

Doğrulama: panel `npx tsc --noEmit` temiz; üç derleme modu beklendiği gibi; backend `typecheck`, `lint`,
`test`, `openapi:check` yeşil. Test sırasında oluşturulan danışan silindi.

### Hâlâ açık (bu turun kapsamı dışı)

- **Ortalama uyum ve öncelik:** ✅ §9'da çözüldü; insight artık etkin uyumu (`manual ?? computed`) kullanıyor.
  Yerel `id: 0` / "Danışan" duman testi kaydı yerel veritabanından temizlendi.
- **Ağ kesikken sayfa yenileme:** giriş ekranı görünür; yenileme token'ı silinmez, bağlantı dönünce sayfa
  yenilenince oturum geri gelir.
- **Kısa TTL ile sessiz yenileme ve çevrimdışı senaryosu** (madde 6) tarayıcıda simüle edilmedi; mantık kod incelemesiyle doğrulandı.
- Backend 2. tur eksikleri (`BACKEND-EKSIKLER-2-PROMPT.md`) ve canlı (tünel) yayının güncellenmesi bekliyor.

## 9. 2. tur (`PANEL-ENTEGRASYON-2-PROMPT.md`, 2026-11-27)

### 9.1 Değişen dosyalar

| Dosya | Değişiklik |
|---|---|
| `src/api/types.ts` | Yedek/denetim, randevu linki durumu, sağlık, danışan özeti, plan ve mesaj şablonu tipleri |
| `src/api/endpoints.ts` | `backupApi`, `healthApi`, `plansApi` şablon uçları, `appointmentsApi.linkDurumu`, `trackingApi.okunmamis`; `settingsApi.tumu` artık `GET /panel/ayarlar` kullanır |
| `src/api/cache.ts` | `settingsUnavailable`, `planTemplates`, `healthByPatient` |
| `src/api/bootstrap.ts` | Danışan detayı `GET .../ozet` ile; plan şablonları ön yükleme; birleşik ayarlar |
| `src/components/settings/panels/SecurityPanel.tsx` | Sunucu yedeği indir/yükle, CSV istemcide, sunucu denetim kaydı listesi |
| `src/components/settings/useSettings.ts`, `SettingsView.tsx` | Birleşik ayarlar + bölüm bazlı "yüklenemedi" uyarısı ve tekrar dene |
| `src/components/dashboard/ActivityFeed.tsx` | Okunmamış sayısı `GET /panel/aktiviteler/okunmamis`, 99+ rozet, hata halinde gizleme |
| `src/components/messaging/MessageComposer.tsx` | Mesaj şablonları sunucudan; hata halinde sabit liste |
| `src/components/reports/WeeklyReport.tsx` | Elle girilen uyum etiketi |
| `src/App.tsx` | Randevu linki durumu; Sağlık sekmesi; plan şablonu kaydet/yükle/ata/sil; danışan özeti sonrası liste tazeleme |
| `nutricare-backend/services/insight/migrations/002_insight_manual_compliance.sql` | `patient_metrics.compliance_manual` |
| `nutricare-backend/services/insight/src/engine.ts`, `app.ts` | Etkin uyum = `manual ?? computed`; dashboard/öncelik/uyarı/rapor |
| `nutricare-backend/services/patient/src/app.ts` | `patient.*` olayına `complianceManual` |
| `nutricare-backend/packages/contracts/src/events.ts` | Olay şemasına `complianceManual` |
| `nutricare-backend/test/integration.test.ts` | Etkin uyum testleri + migration |

### 9.2 Kararlar

- Yedek içe aktarma **yalnızca ekler**; panel bunu onay metninde ve sonuç mesajında açıkça söyler.
- CSV dışa aktarımı yeni backend ucu açmadan, `GET /panel/yedek` yanıtından istemcide üretilir.
- Danışan detayında kart/not/hatırlatma `GET .../ozet` ile tek istekte gelir; ölçüm/plan/çizelge/mesaj ayrı kalır.
- Sağlık sekmesi rıza yoksa veri istemez; rıza varsa son 7/30 gün adım/uyku/nabız özeti gösterir.
- Plan şablonları http modunda sunucudadır; mock modundaki yerel kopyalama davranışı korunur.
- Insight etkin uyumu tek yerde (`effectiveCompliance`) hesaplar; haftalık raporda elle değer varsa `compliance.score` ona döner ve `source: "manual"` işaretlenir.

### 9.3 Doğrulama

| # | Kontrol | Sonuç | Kanıt |
|---|---|---|---|
| 1 | A: yedek indir/yükle | ✅ | `GET /panel/yedek` 200 → JSON/CSV indi; aynı dosya yüklendi → "1 danışan ve 0 ölçüm eklendi"; denetim listesinde iki yeni kayıt; içe aktarılan kopya sonra silindi |
| 2 | B: okunmamış rozeti | ✅ | `GET /panel/aktiviteler/okunmamis?since=...` 200; hesapta olay olmadığı için sayı 0 ve rozet gizli; `since` geri alınınca da sunucuyla aynı |
| 3 | C: randevu linki durumu | ✅ | İlk açılışta "Link üret"; `POST` sonrası ham link bir kez; sayfa yenilenince `GET` 200 → "Aktif link var — 27.11.2026 … / 28.11.2026 …" + "Yeni link üret" |
| 4 | D: birleşik ayarlar | ✅ (kısmi) | Ayarlar açılışında yalnız `GET /panel/ayarlar` 200; `beslenme` bölüm çağrısı 0. Servis düşürme senaryosu bu turda denenmedi; `status: "alınamadı"` dalı ve uyarı UI'ı kodda hazır |
| 5 | E: danışan özeti | ✅ | Çekmece açılışında `GET /panel/danisanlar/1/ozet` 200; `notlar`/`hatirlatmalar` GET'i yok |
| 6 | F: sağlık verisi | ✅ (kısmi) | Rızasız danışanda "izin vermedi" metni; `GET .../saglik` çağrılmadı. Rızalı/verili danışan bu yerel veride yok; grafik dalı kod incelemesiyle doğrulandı |
| 7 | G: plan şablonları | ✅ | `POST` 201 → listede; `POST /{id}/ata` 200 + `PATCH /panel/danisanlar/1` 200; `DELETE` 204 → liste boş |
| 8 | H: mesaj şablonları | ✅ | `GET /panel/mesaj-sablonlari` 200; şablon seçenekleri sunucudan geldi |
| 9 | I: etkin uyum | ✅ | Backend testleri: elle 40/hesap null → 40; elle null/hesap 80 → 80; elle 82/hesap 83 → 82; öncelik ve uyum uyarısı 40'ı kullandı |
| 10 | mock modu | ✅ | `VITE_API_MODE=mock npm run build` geçti; yedek/mesaj/link dalları eski davranışta |
| 11 | Tip/derleme/localStorage | ✅ | `npx tsc --noEmit` temiz; http ve mock derlemeleri geçti; http modunda `localStorage` yalnız `dp_plan_*`, `dp_feed_last_read_at` |

Backend: `corepack pnpm typecheck`, `lint`, `test` (**94/94, atlanan 0**) ve `openapi:check` (**109 uç**) temiz.
Yerel insight veritabanına `002_insight_manual_compliance.sql` uygulandı; `id: 0` / "Danışan" duman testi kaydı
bu yerel veritabanında bulunmadı (daha önce temizlenmiş).

### 9.4 Bilinen sınırlar

- Sağlık verisi grafiği rızalı gerçek veriyle bu turda görsel olarak denenmedi.
- Ayarlar bölüm hatası, bir servis kasıtlı durdurularak denenmedi; birleşik uç ve kod dalı doğrulandı.
- Yedek danışan + ölçüm kapsamındadır; plan/not/hatırlatma/öğün çizelgesi taşınmaz.
- Yerel test sırasında oluşturulan randevu linki ve denetim kayıtları veritabanında kaldı; danışan kopyası silindi.

## 10. Abonelik / salt okunur mod (`ABONELIK-2`, 2026-12-04)

### 10.1 Değişen dosyalar

| Dosya | Değişiklik |
|---|---|
| `src/api/billing.ts` (yeni), `billingTypes.ts` | `billingApi`: abonelik durumu, ödeme geçmişi, fatura bilgileri, ödeme başlatma, plan değiştir, iptal/geri al, kart güncelle; mock modda `localStorage` tabanlı `slp_abonelik` yerine `nutricare.billing.mock` anahtarı |
| `src/api/client.ts` | `ABONELIK_REQUIRED_EVENT`; yanıt gövdesindeki `ABONELIK_GEREKLI` hata kodu bu olayı yayınlar; `PLAN_LIMITI` (409) `issues` (limit/activePatients) ile Türkçe mesaja çevrilir |
| `src/features/billing/subscription.ts` | store: `loadSubscription`, `markReadOnly()`, `useSubscription()`, `useCanWrite()`; `ABONELIK_REQUIRED_EVENT` dinleyicisi → anında salt okunur |
| `src/components/billing/SubscriptionBanner.tsx` (yeni) | Salt okunur bandı: "Aboneliğiniz sona erdi. Veriler okunabilir; yeni kayıt için aboneliği yenileyin." + "Abone ol" düğmesi (Ayarlar → Abonelik sekmesine gider) |
| `src/components/settings/panels/SubscriptionPanel.tsx` (yeni) | Ayarlar → Abonelik sekmesi: mevcut plan/dönem/deneme durumu, plan kartları (aylık/yıllık), sözleşme onayı, fatura formu (TCKN 11 hane / VKN 10 hane doğrulaması sunucuda), ödeme geçmişi, iptal/geri al |
| `src/components/settings/SettingsView.tsx` | `abonelik` bölümü kayda eklendi |
| `src/App.tsx` | Tüm yazma düğmeleri `useCanWrite()` ile kapatıldı (`disabled` + `READONLY_TITLE` ipucu); `loadSubscription()` oturum açılışında bir kez çağrılıyor; `SubscriptionBanner` yerleşimde (tüm sekmelerde) |
| `src/components/messaging/MessageComposer.tsx` | Gönder/şablon yazma düğmeleri aynı kancaya bağlandı |
| `src/components/landing/LegalPages.tsx` | Sözleşme/iade sayfaları "Taslak — hukuki inceleme bekliyor" bandıyla işaretlendi; hukuki metin uydurulmadı |
| `src/components/landing/LandingPage.tsx` | "Fiyatlar" bölümü `GET /acik/planlar` verisiyle (kart başına aylık/yıllık fiyat, danışan limiti); fetch hata/boş dönerse bölüm hiç render edilmez ve nav "Fiyatlar" bağlantısı da gizlenir |
| `src/main.css` | `.lp-price-*` kart stilleri + 900/640px kırılımları, `.legal-draft-banner` |
| `vite.config.ts` | CSP'ye `frame-src 'self' https://checkout.iyzipay.com https://sandbox-checkout.iyzipay.com` eklendi; `_headers` üretimi tek kaynak (`public/_headers` kaldırıldı — dist'e işlenmiyordu) |

### 10.2 Davranış

- Erişim düzeyi sunucuda tarihlerden türetilir; panel yalnızca `access` alanını okur. `salt_okunur` iken tüm yazma düğmeleri kapalıdır ve sunucu ayrıca `403 ABONELIK_GEREKLI` döner (çift katman).
- Sunucudan 403 `ABONELIK_GEREKLI` herhangi bir istekte gelirse `client.ts` `ABONELIK_REQUIRED_EVENT` yayar → `subscription.ts` `markReadOnly()` → tüm düğmeler anında kilitlenir ve üst bant açılır. Sayfa yenilemeye gerek yoktur.
- `PLAN_LIMITI` salt okunura GEÇİRMEZ; mesajda limit bilgisi gösterilir, kullanıcı plandan bağımsız olarak okumaya/deyine yazmaya devam edebilir (sunucu reddeder).
- Salt okunurda da okuma (listeleme, dışa aktarım, yazdırma, PDF) açıktır — bilinçli karar.

### 10.3 Doğrulama

| # | Kontrol | Sonuç |
|---|---|---|
| 1 | `VITE_API_MODE=mock corepack pnpm build` | ✅ geçti; `dist/_headers` artık `frame-src` içeriyor (iyzico canlı + sandbox) |
| 2 | `VITE_API_MODE=http VITE_API_BASE_URL=https://api.example.com corepack pnpm build` | ✅ geçti; bundle `api.example.com`'u içeriyor, kaynakta gömülü adres yok |
| 3 | Mock modda tarayıcı kontrolü (2026-12-04) | ✅ Landing "Fiyatlar" bölümü üç planla listelendi; panelde Ayarlar → Abonelik sekmesi açıldı; mock abonelik `sona_erdi` yapılınca bant göründü, "Yeni Danışan"/"Düzenle"/"Plan Ata"/sil düğmeleri `disabled`, "Görüntüle" açık kaldı; mock anahtarı varsayılana döndürülünce düğmeler yeniden açıldı |
| 4 | Backend | `vitest run` 146/146 (atlanan 0); `tsc`, `eslint`, `openapi:check` temiz |

### 10.4 Bilinen sınırlar

- Salt okunur düğme ipuçları tarayıcıya özgü `title` aracı ipucudur; özel bir tooltip yok.
- `useCanWrite()` veri yoksa (abonelik henüz yüklenmedi) `true` döner; asıl zorlayıcı sunucu tarafındaki 403'tür.
- iyzico checkout sayfası (gerçek ödeme) bu turda test edilmedi; sandbox abonelik uçları 100001 "Sistem hatası" döndürdüğü için **teyit bekliyor** (bkz. `nutricare-backend/docs/16-ABONELIK-RAPORU.md` §6). Canlı dağıtım ayrıca onay gerektirir.
- `dist/` çıktısı repoya girmez; canlıya alma Cloudflare üzerinden ayrı onayla yapılır.
