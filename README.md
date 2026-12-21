# Pixel Loop Studio — Hi-Bit HD-2D Multi-Theme & 2D X-Ray Explainer Studio

Aplikasi web **client-side** berbasis **React + TypeScript + HTML5 Canvas + Web Audio API** untuk membuat, mengkustomisasi, dan mengekspor video animasi **seamless loop** (10–30 detik) bergaya **Hi-Bit / HD-2D Pixel Art** dan **2D Engineering / Science X-Ray Explainer** langsung dari browser — siap pakai untuk konten media sosial (**Reels / TikTok / YouTube Shorts 9:16** maupun **Feed 1:1**).

Seluruh proses rendering grafis, sintesis musik & efek suara (SFX), hingga perekaman video berjalan **100% di sisi klien (browser)** tanpa memerlukan backend atau software rendering tambahan.

---

## Ringkasan Fungsi Utama

- **Hybrid Hi-Bit / HD-2D Rendering**
  - Latar belakang gradasi, pendaran cahaya (*soft glow / bloom*), kabut atmosfer, kaca buram (*frosted glass*), teks samar di balik latar, dan HUD teknis dirender tajam pada resolusi penuh (**1080×1920** atau **1080×1080**).
  - Karakter, properti, mesin, dan diagram anatomi dirender dengan piksel tajam (*nearest-neighbor*, `imageSmoothingEnabled = false`) dengan slider **Skala Piksel 2px–6px** (default 4px = 270×480 / 270×270).
- **11 Tema Siap Pakai (5 Ambient + 6 Edukasi)**
  - Dilengkapi filter kategori (**Semua**, **Ambient**, **Edukasi**) dan kotak pencarian instan untuk memudahkan navigasi seiring bertambahnya tema baru.
- **2D Engineering & Science Explainer Engine (`src/engine/explainerKit.ts`)**
  - **Continuous 2.5D Virtual Camera (`Camera2D`)**: Pergerakan kamera *one-take* kontinu (*wide → macro push-in → vertical pan → pull-back*) dengan kurva `easeInOutCubic` tanpa *hard-cut*, plus proyeksi `worldToScreen()` agar callout menempel presisi saat zoom/pan.
  - **Time-Dilation Controller (`TimeDilation`)**: Perlambatan ekstrem (hingga `128x SLOWER`) dan akselerasi bertahap (`x2 FASTER!` / `SIGNAL x2!`) dengan fase mekanis/simulasi monotonik yang tetap menutup mulus di 0% === 100%.
  - **Layered X-Ray Crossfade**: Transisi halus dari bodi solid ke cangkang kaca X-Ray transparan untuk memperlihatkan komponen internal.
  - **High-Res Telemetry HUD & Engineering Callout**: Panel atas beresolusi penuh (badge mode waktu, speedometer / pengukur suhu persepsi, counter digital RPM / °C, spanduk langkah 1–5, garis ukur dimensi, dan cincin gelombang suara/kejut) yang dapat dinyalakan atau dimatikan lewat tombol **Telemetry HUD & Callout** (muncul khusus pada tema explainer).
- **Web Audio API Synthesizer & Custom BGM**
  - Menghasilkan musik ambient generatif dan efek suara (SFX) tersinkronisasi per frame sesuai tema aktif — termasuk perubahan pitch *time-dilation* saat slow-motion.
  - Mendukung unggah file **BGM kustom (MP3 / WAV)** yang otomatis menggantikan musik bawaan sambil tetap mempertahankan SFX tema.
  - Menyediakan tombol **Salin Prompt BGM Tema Ini** berisi deskripsi musik bahasa Inggris khusus untuk masing-masing tema.
- **Ekspor Video Seamless Loop 60 FPS**
  - Pilih rasio **9:16 (1080×1920)** atau **1:1 (1080×1080)** serta durasi **10 dtk**, **15 dtk**, atau **30 dtk**.
  - Mode **Seamless Loop** memastikan posisi objek, fase animasi, kamera, dan partikel di detik awal (0%) dan detik akhir (100%) menyambung mulus.
  - Video dan seluruh jalur audio (musik/BGM + SFX) direkam sekaligus dalam satu file (`.mp4` / `.webm` tergantung dukungan codec browser) melalui `MediaRecorder API`.

---

## Daftar Tema Tersedia (11 Tema)

### Kategori: Ambient (5 Tema)

| No | Nama Tema | ID | Deskripsi Singkat & Fitur Khusus |
| :-: | :--- | :--- | :--- |
| 1 | **Winter Ice** | `winter-ice` | Diorama danau es malam dengan 2 sub-adegan (**Bermain Layangan di Es** & **Ice Skating Berpasangan** dengan goresan pisau es), transisi otomatis, serta teks kaca beku di balik es. |
| 2 | **Rainy Street** | `rainy-street` | Jalan aspal basah malam hari dengan pantulan lampu jalan hangat, karakter pejalan kaki berpayung, dan rintik hujan berlapis. |
| 3 | **Sunset Campfire** | `sunset-campfire` | Suasana berkemah sore/senja hangat dengan api unggun piksel menyala, bara api naik, dan karakter duduk bersantai. |
| 4 | **Cozy Night** | `cozy-night` | Siluet bangunan kota malam yang tenang dengan jendela menyala hangat, uap tipis, dan kunang-kunang/partikel cahaya. |
| 5 | **Santa Delivery — Malam Natal** | `santa-delivery` | Penampang malam Natal: kereta luncur Santa & 3 rusa di langit berbintang + cutaway ruang perapian hangat; mendukung **5 mode kamera** (*Siklus Penuh* + 4 adegan fokus). |

### Kategori: Edukasi (6 Tema)

| No | Nama Tema | ID | Deskripsi Singkat & Fitur Khusus |
| :-: | :--- | :--- | :--- |
| 6 | **Lumberjack Forest** | `lumberjack-forest` | Cerita bertahap (*state machine* 6 fase) penebang kayu di hutan pinus: berjalan dari kabin, menebang dengan ayunan kapak & serpihan kayu, pohon tumbang + *camera shake*, mengangkut kayu pulang, hingga pohon tumbuh kembali mulus. |
| 7 | **Offshore Oil Rig** | `offshore-oil-rig` | Penampang vertikal anjungan minyak lepas pantai (langit → laut dalam + ROV/ikan → lapisan sedimen → reservoir minyak); mendukung **5 mode kamera** (*Siklus Penuh*, *Rig & Laut*, *Pengeboran*, *Reservoir & Pompa*, *Api Suar*). |
| 8 | **Kelapa Sawit — Multi-Angle Edukasi** | `palm-oil-plantation` | Edukasi rantai pasok sawit dengan *Virtual Camera Rig* & *multi-layer parallax*; mendukung **5 mode kamera** (*Director's Cut 4 Angle*, *Aerial Drone*, *Low-Angle Panen TBS*, *Tracking Angkut ke TPH*, *Cutaway Pabrik PKS*). |
| 9 | **Gemini Helium — Reveal** | `gemini-helium` | *Tech showcase* 1 adegan kontinu menampilkan bintang futuristik, 2 elektron mengorbit 3D di depan/belakang inti, lantai cermin reflektif, partikel naik, dan sapuan *shimmer*. |
| 10 | **Hair Clipper — 2D X-Ray Explainer** | `hair-clipper-xray` | Explainer mekanik 5 fase *one-take* dengan **Telemetry HUD**: melepas *Guard No.2 (6 mm)*, macro gigi pisau `128x SLOWER` + efek `SNIP!`, X-Ray mekanisme *Off-Center Pin & Yoke* (`2 mm → 4 mm`), pan vertikal aliran daya (*Battery → Motor → Pin → Yoke → Blade*), hingga akselerasi bertahap `x2 FASTER!` menuju `7200 RPM`. |
| 11 | **Cabai & Rasa Pedas — 2D X-Ray Explainer** | `chili-capsaicin-xray` | Explainer sains biologi 5 fase *one-take* dengan **Heat Telemetry HUD (`37.0°C → 52.0°C`)**: X-Ray cabai (*Plasenta* vs *Biji*), slow-mo `128x SLOWER` molekul kunci `CAPSAICIN` mendekati reseptor `TRPV1` (`43°C`), pembajakan gerbang & banjir ion `Ca²⁺/Na⁺` (`LOCK!`), pan vertikal *Trigeminal Nerve* (`SIGNAL x2!`) ke *Brain Pain Center* (`BURN ALARM!`), hingga rekap `FALSE ALARM!` dan pendinginan mulus. |

---

## Kontrol Panel Studio

Di sisi kanan antarmuka tersedia panel kontrol real-time:

1. **Pemilih Tema & Filter**: Filter kategori (`Semua` / `Ambient` / `Edukasi`), pencarian kata kunci, dan dropdown tema.
2. **Mode Adegan / Kamera Kontekstual**: Muncul otomatis sesuai kemampuan tema aktif (misalnya sub-adegan *Winter Ice*, 5 mode kamera *Offshore Oil Rig* / *Santa Delivery* / *Kelapa Sawit*, atau toggle **Telemetry HUD & Callout** khusus tema explainer).
3. **Rasio Kanvas**: `9:16 (1080×1920)` atau `1:1 (1080×1080)`.
4. **Kustomisasi Cepat**: Color picker untuk *Langit Atas*, *Permukaan*, dan *Aksen/Efek*, serta pilihan *Cuaca & Partikel* (`Salju`, `Hujan`, `Bara/Kunang`, `Tanpa`).
5. **Parameter Visual**: Slider *Skala Piksel (2px–6px)*, *Kecepatan (0.25×–2.5×)*, *Jumlah Karakter*, serta input & opasitas *Teks Kaca Beku*.
6. **Audio & Atmosfer Suara**: Toggle & volume *Musik Ambient*, toggle & volume *Efek Suara (SFX)*, unggah *BGM Kustom (MP3/WAV)*, tombol *Bisukan Pratinjau*, dan *Salin Prompt BGM Tema Ini*.
7. **Ekspor Loop Video**: Pilihan durasi (`10 dtk`, `15 dtk`, `30 dtk`), toggle *Mode Seamless Loop*, tombol *Jeda / Lanjut*, dan *Render & Download Video*.

---

## Struktur Proyek & Arsitektur Modular

```text
.
├── index.html                        # Entry HTML & metadata halaman
├── package.json                      # Dependensi & skrip npm
├── vite.config.ts                    # Konfigurasi Vite + React + Tailwind
└── src/
    ├── main.tsx                      # Bootstrap React
    ├── App.tsx                       # State aplikasi utama, kontrol audio & orkestrasi ekspor
    ├── index.css                     # Styling global Tailwind CSS
    ├── components/
    │   ├── DioramaStage.tsx          # Kanvas pratinjau responsif & tombol audio cepat
    │   └── ControlDeck.tsx           # Panel kontrol studio lengkap
    ├── engine/
    │   └── explainerKit.ts           # Modul reusable 2D Explainer (Camera2D, TimeDilation, X-Ray, HUD, Callout, Measure, Pulse)
    ├── diorama/
    │   ├── types.ts                  # Tipe konfigurasi kanvas, palet, dan state bersama
    │   ├── renderer.ts               # Mesin loop HTML5 Canvas dinamis berbasis plugin tema
    │   ├── audioEngine.ts            # Mesin Web Audio API (harmony, ambient noise, SFX, custom BGM)
    │   ├── recorder.ts               # MediaRecorder muxer video 60 FPS + audio stream
    │   ├── simulation.ts             # Fungsi matematika simulasi deterministik & seamless loop
    │   ├── sprites.ts                # Generator sprite karakter & properti Hi-Bit
    │   ├── lumberjack.ts             # State machine tema Lumberjack Forest
    │   ├── oilRig.ts                 # State machine & kamera tema Offshore Oil Rig
    │   ├── oilRigRenderer.ts         # Renderer penampang Offshore Oil Rig
    │   ├── oilRigSprites.ts          # Sprite industrial Offshore Oil Rig
    │   └── simulation.test.ts        # Unit test otomatis (node:test) untuk mesin & seluruh tema
    └── themes/
        ├── types.ts                  # Kontrak interface ThemePlugin
        ├── registry.ts               # Registri pusat seluruh plugin tema & fungsi filter/pencarian
        ├── winterIce.ts              # Plugin tema Winter Ice
        ├── rainyStreet.ts            # Plugin tema Rainy Street
        ├── sunsetCampfire.ts         # Plugin tema Sunset Campfire
        ├── cozyNight.ts              # Plugin tema Cozy Night
        ├── lumberjack.ts             # Plugin tema Lumberjack Forest
        ├── offshoreOilRig.ts         # Plugin tema Offshore Oil Rig
        ├── santaDelivery.ts          # Plugin tema Santa Delivery
        ├── palmOilPlantation.ts      # Plugin tema Kelapa Sawit Multi-Angle
        ├── geminiHelium.ts           # Plugin tema Gemini Helium Reveal
        ├── hairClipperXray.ts        # Plugin tema Hair Clipper 2D X-Ray Explainer
        └── chiliCapsaicinXray.ts     # Plugin tema Cabai & Rasa Pedas 2D X-Ray Explainer
```

### Menambah Tema Baru
Berkat arsitektur plugin modular, penambahan tema baru tidak memerlukan perubahan pada mesin Canvas, Web Audio, maupun perekam video:
1. Buat satu file tema baru di `src/themes/<namaTema>.ts` yang mengekspor objek sesuai kontrak `ThemePlugin` (`src/themes/types.ts`).
2. Daftarkan tema tersebut ke array `THEME_PLUGINS` di `src/themes/registry.ts`.
3. Tema akan otomatis muncul di daftar pilihan, filter kategori, pencarian, mesin audio, serta sistem ekspor video.

---

## Teknologi yang Digunakan

- **React 19** & **TypeScript**
- **Vite** & **Tailwind CSS v4**
- **HTML5 Canvas 2D API** (Hybrid HD + Nearest-Neighbor Pixel Rendering)
- **Web Audio API** (Sintesis musik & SFX prosedural + decoding custom BGM)
- **MediaRecorder API** (Ekspor video + audio langsung di browser)
- **Lucide React** (Ikon antarmuka)
- **Node Built-in Test Runner (`node:test`)** + **tsx** (Unit testing deterministik)

---

## Cara Menjalankan Secara Lokal

### Prasyarat
- **Node.js** versi 18 atau lebih baru
- **npm** (atau package manager yang kompatibel)

### Langkah Instalasi & Menjalankan

```bash
# 1. Instal dependensi
npm install

# 2. Jalankan server pengembangan (http://localhost:3000)
npm run dev
```

### Skrip Lainnya

```bash
# Build produksi ke folder dist/
npm run build

# Pratinjau hasil build produksi
npm run preview

# Pemeriksaan tipe TypeScript
npm run lint

# Jalankan seluruh unit test simulasi, registri tema, dan explainer engine
npx tsx --test src/diorama/simulation.test.ts
```
