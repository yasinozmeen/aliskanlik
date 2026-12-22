<h1 align="center">Alışkanlık Takibi</h1>

<p align="center">
  <strong>Bir dokunuşla günü kaydet. Seri, oran ve zaman dağılımını uygulama hesaplasın.</strong>
</p>

<p align="center">
  <img alt="Next.js 16" src="https://img.shields.io/badge/Next.js-16-0A0A0A?style=flat-square&logo=nextdotjs&logoColor=white">
  <img alt="React 19" src="https://img.shields.io/badge/React-19-1D4ED8?style=flat-square&logo=react&logoColor=white">
  <img alt="SQLite" src="https://img.shields.io/badge/SQLite-WAL-12894E?style=flat-square&logo=sqlite&logoColor=white">
  <img alt="PWA" src="https://img.shields.io/badge/PWA-yüklenebilir-FF4A1C?style=flat-square&logo=pwa&logoColor=white">
  <img alt="Docker" src="https://img.shields.io/badge/Docker-hazır-0A0A0A?style=flat-square&logo=docker&logoColor=white">
</p>

<p align="center">
  <img src="docs/screenshots/dashboard.png" alt="Örnek verilerle Alışkanlık Takibi mobil ana ekranı" width="480">
</p>

<p align="center"><sub>Görsel yalnızca tanıtım için üretilmiş örnek veriler içerir.</sub></p>

Telefon için tasarlanmış, tek kullanıcılı ve kendi sunucunda çalıştırabileceğin bir alışkanlık
takip uygulaması. Veriler SQLite içinde kalır; arayüz telefona PWA olarak yüklenebilir.

## Neler yapar?

- Günlük alışkanlığı tek dokunuşla tamamlar ve saati otomatik kaydeder.
- Güncel seri, kişisel rekor, aylık tamamlanma oranı ve saat dağılımını hesaplar.
- Son 90 günü ısı haritasında gösterir; geçmiş günleri sonradan düzeltir.
- Kilo, bel veya kendi tanımladığın ölçümleri alışkanlıkla birlikte kaydeder.
- Google Tasks görevlerini listeler, ekler, düzenler ve tamamlar; görev içindeki bağlantıları açar.
- İnternet kesildiğinde uygulama kabuğunu önbellekten açan, yüklenebilir PWA deneyimi sunar.

## Hızlı başlangıç

Gerekenler: **Node.js 22+** ve npm.

```bash
git clone https://github.com/yasinozmeen/aliskanlik.git
cd aliskanlik
npm install
cp .env.example .env.local
npm run dev
```

Uygulama `http://localhost:3000` adresinde açılır. Yerel geliştirmede giriş ekranı atlanır;
üretimde `APP_PASSWORD` ve güçlü, benzersiz bir `AUTH_SECRET` zorunludur.

Güvenli bir anahtar üretmek için:

```bash
openssl rand -hex 32
```

## Yapılandırma

| Değişken | Zorunlu | Açıklama |
|---|:---:|---|
| `APP_PASSWORD` | Üretimde | Uygulamanın tek kullanıcı giriş şifresi |
| `AUTH_SECRET` | Üretimde | Oturum çerezini imzalayan gizli anahtar |
| `DATA_DIR` | Hayır | SQLite klasörü; varsayılan `./data` |
| `SECRETS_DIR` | Hayır | Anahtar dosyalarının klasörü (`mcp-anahtar`, `widget-anahtar`, `telegram-webhook`); yoksa bu uçlar kapalıdır |
| `GOOGLE_CLIENT_ID` | Hayır | Google Tasks OAuth istemci kimliği |
| `GOOGLE_CLIENT_SECRET` | Hayır | Google Tasks OAuth istemci sırrı |
| `GOOGLE_REFRESH_TOKEN` | Hayır | Google Tasks yenileme anahtarı |
| `GOOGLE_TASKLIST` | Hayır | Kullanılacak görev listesi; varsayılan `@default` |

Google değişkenleri boş bırakılırsa alışkanlık takibi çalışmaya devam eder ve görev bölümü
bağlantının kurulmadığını açıkça gösterir.

## Seri kuralı

Seri, zincirdeki **yapılmış planlı gün** sayısıdır. Arka arkaya en çok 2 planlı gün boş geçerse
seri korunur (boş günler sayıya eklenmez), 3. planlı gün de yapılmazsa sıfırlanır. Bugün henüz
yapılmadıysa boş sayılmaz. "Atlandı" işareti seri için sıradan boş gündür; yalnız o günün
hatırlatmasını kapatır.

## MCP ucu

`POST /api/mcp`, Claude gibi MCP istemcilerinin alışkanlıkları ve Google Tasks görevlerini okuyup
işaretlemesi içindir (Streamable HTTP, durumsuz). On araç vardır:

- Alışkanlıklar: `bugunu_oku`, `gecmisi_oku`, `yapildi_isaretle`, `geri_al`, `atlandi_isaretle`,
  `dakika_not_yaz`, `aliskanlik_ekle_degistir`. Kayıtlar yalnız bugün ve son 7 gün için yazılabilir.
- Görevler: `gorevleri_oku`, `gorev_olustur`, `gorev_degistir`. Son tarih `due` alanıyla
  (YYYY-MM-DD) verilir ve değiştirilir. Bu uçta açıklama boşaltma, tarihi kaldırma ve
  tamamlananı geri açma yoktur.

Silme aracı yoktur.

- Giriş yalnız `Authorization: Bearer <anahtar>` başlığıyladır. Anahtar, `SECRETS_DIR` klasöründeki
  `mcp-anahtar` dosyasında durur (en az 32 karakter; `openssl rand -hex 32`). Dosya her istekte
  okunur: değişince hemen geçerli olur, yoksa uç herkese kapalıdır.
- Sınırlar: doğru anahtarla dakikada 60 istek, IP başına dakikada 20 başarısız deneme, 64 KB gövde.

## Widget ucu

`/api/widget`, telefondaki widget gibi küçük istemciler içindir ve yalnız üç iş yapar:

| İstek | İş |
| --- | --- |
| `GET /api/widget/today` | Bugün sırası olan alışkanlıklar: `id`, `name`, `every_day`, `done` |
| `POST /api/widget/done/<id>` | Bugün için yapıldı işaretler |
| `POST /api/widget/undo/<id>` | Bugünkü yapıldı işaretini geri alır |

Giriş `Authorization: Bearer <anahtar>` iledir; anahtar `SECRETS_DIR` klasöründeki `widget-anahtar`
dosyasındadır ve MCP ucununkinden ayrıdır. Aynı istek ikinci kez hiçbir şeyi değiştirmez
(`changed: false`). Sınırlar MCP ucuyla aynıdır.

## Docker ile çalıştırma

```bash
docker build -t aliskanlik .
docker run --rm \
  --name aliskanlik \
  -p 3000:3000 \
  --env-file .env.local \
  -e DATA_DIR=/data \
  -v "$PWD/data:/data" \
  aliskanlik
```

`data/` klasörünü düzenli yedekle. Alışkanlıklar, geçmiş ve ölçümler bu klasördeki SQLite
veritabanında tutulur.

## Mimari

```text
app/
├── dashboard.tsx       Ana ekran ve Google Tasks etkileşimleri
├── gecmis/             Son 90 günü düzenleme
├── olcumler/           Ölçüm kayıt defteri
├── ayarlar/            Alışkanlık ve ölçüm alanı yönetimi
└── api/                 Auth, durum, görev, alışkanlık ve ölçüm uçları

lib/
├── db.ts               SQLite şeması, geçişler ve başlangıç verisi
├── logic.ts            Seri, oran, dağılım ve ısı haritası hesapları
├── gtasks.ts           Google Tasks bağlantısı
└── auth.ts             HMAC imzalı tek kullanıcı oturumu
```

| Katman | Tercih |
|---|---|
| Uygulama | Next.js 16 App Router · React 19 · TypeScript |
| Veri | better-sqlite3 · WAL modu |
| Arayüz | Tailwind CSS 4 · Archivo · Hanken Grotesk · Space Mono |
| PWA | Web app manifest · network-first service worker |
| Dağıtım | Standalone Next.js çıktısı · Docker |

## Veri ve güvenlik

- `.env*`, `data/`, SQLite dosyaları ve yerel çalışma notları Git dışında tutulur.
- Üretim, `AUTH_SECRET` eksikse öngörülebilir bir oturum anahtarıyla başlamaz.
- Google erişim anahtarı bellekte yenilenir; repoya kimlik bilgisi yazılmaz.
- Bu proje tek kullanıcı içindir. İnternete açarken HTTPS sağlayan bir ters proxy kullan.

## Doğrulama

```bash
npm run typecheck
npm run build
npm audit --omit=dev
```

## Projenin geçmişi

Uygulama 2026'da Google Sheets + Apps Script sürümünden Next.js ve SQLite'a taşındı.
Eski sürüm yalnız yerel arşiv olarak korunur; bu repodaki uygulamanın çalışma yoluna dahil değildir.
