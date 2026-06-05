# 🎮 CroShy Archive Site

Otomatik olarak [@CroShy](https://www.youtube.com/@CroShy) kanalından her videodan 25 rastgele fotoğraf çeken full-stack web sitesi.

## 📋 Gereksinimler

Bilgisayarında şunların kurulu olması gerekiyor:

- **Node.js** (v16+) → https://nodejs.org
- **yt-dlp** → https://github.com/yt-dlp/yt-dlp
- **ffmpeg** → https://ffmpeg.org/download.html

### yt-dlp kurulumu

```bash
# Windows (winget)
winget install yt-dlp

# Mac (homebrew)
brew install yt-dlp

# Linux
pip install yt-dlp
# veya
sudo apt install yt-dlp
```

### ffmpeg kurulumu

```bash
# Windows (winget)
winget install ffmpeg

# Mac
brew install ffmpeg

# Linux
sudo apt install ffmpeg
```

## 🚀 Başlatma

```bash
# 1. Bağımlılıkları kur
npm install

# 2. Başlat
npm start
```

Tarayıcıda aç: **http://localhost:3000**

## ⚙️ Nasıl çalışır?

1. **Sunucu başladığında** otomatik olarak @CroShy kanalındaki tüm videolar taranır
2. Her video için **25 rastgele an** ffmpeg ile yakalanır
3. Fotoğraflar `screenshots/` klasörüne kaydedilir ve **asla silinmez**
4. Her **30 dakikada bir** yeni video kontrolü yapılır
5. Yeni video bulunursa otomatik indirilip fotoğraflar çekilir

## 📁 Klasör yapısı

```
croshy-site/
├── server.js          → Express backend
├── public/
│   ├── index.html     → Frontend
│   └── loading.mp4    → Yükleme ekranı videosu
├── screenshots/       → Kaydedilen fotoğraflar (VİDEO ID'ye göre klasör)
│   └── VIDEO_ID/
│       ├── shot_1.jpg
│       ├── shot_2.jpg
│       └── ...
├── db/
│   └── data.json      → Veritabanı (işlenmiş videolar + metadata)
└── temp/              → Geçici video dosyaları (otomatik temizlenir)
```

## 🔧 API Endpoints

| Endpoint | Açıklama |
|---------|----------|
| `GET /api/status` | Toplam video/fotoğraf sayısı |
| `GET /api/screenshots?page=1&limit=50` | Fotoğraf listesi |
| `GET /api/videos` | İşlenmiş video listesi |
| `POST /api/fetch` | Manuel fetch tetikle |
| `GET /api/random-screenshots?count=12` | Rastgele fotoğraflar |

## 📌 Notlar

- İlk çalıştırmada kanal videoları indirildiğinden biraz zaman alır
- Her video geçici olarak indirilir, kareler alındıktan sonra silinir
- Disk alanı: Her video için ~25 JPEG (~15-30 MB)
- Fotoğraflar **hiçbir zaman silinmez** (db/data.json ile takip edilir)

## 🎮 Oyun Bilgi Ekranı

Altta akan "Biliyor muydun?" bilgileri Minecraft, Rocket League ve Fortnite hakkında rastgele ve saçma gerçekleri gösterir. Bunlar otomatik dönüşümlü olarak gelir.
