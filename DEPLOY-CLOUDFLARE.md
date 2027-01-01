# AFA Tech — panduan migrasi ke Cloudflare tanpa Lovable

Dokumen serah-terima untuk pemilik dan Muse AI. Dicatat pada 12 Desember 2026; periksa kembali kode dan dokumentasi resmi ketika migrasi benar-benar dilakukan.

## 1. Tujuan dan batas pekerjaan

- Sekarang web masih dikembangkan di Lovable. Jangan mengganti konfigurasi aktif hanya karena panduan ini ada.
- Nanti web berjalan di akun Cloudflare milik pemilik, tanpa Lovable Cloud, AI Gateway Lovable, layanan aset Lovable, atau paket build/runtime Lovable.
- Pertahankan tampilan, logo, halaman, bahasa, perilaku, model, pilihan durasi/resolusi/rasio, dan harga yang berlaku saat migrasi. Jangan mendesain ulang atau mereset harga.
- Migrasi hosting tidak otomatis menyelesaikan login, penyimpanan permanen, pembayaran, atau koneksi API generasi.
- Jangan deploy, mengubah DNS, menimpa layanan produksi, atau membuat sumber daya berbayar sebelum pemilik menyetujui tindakan tersebut.

## 2. Kondisi awal yang perlu diperiksa lagi

Saat catatan ini dibuat, kode menunjukkan:

| Bagian | Kondisi | Implikasi migrasi |
| --- | --- | --- |
| Framework | React 19, TanStack Start/Router, Vite 8, Tailwind CSS 4 | Pertahankan framework; targetkan Workers dengan aset statis dan SSR, bukan upload file statis saja |
| Build | `vite.config.ts` memakai `@lovable.dev/vite-tanstack-config`; paket `nitro` terpasang | Ganti pembungkus build dengan plugin resmi; jangan menjalankan dua adapter deployment sekaligus |
| Server | `src/server.ts` membungkus handler SSR dan halaman error | Port penanganan error atau pastikan perilaku penggantinya setara |
| Pelaporan error | `src/routes/__root.tsx` memanggil `src/lib/lovable-error-reporting.ts` | Lepaskan hook Lovable tanpa menghapus halaman error dan terjemahannya |
| Aset desain | `src/assets/*.asset.json`; contoh URL gambar login memakai `/__l5e/assets-v1/...` | Pointer JSON bukan file gambar; salin berkas asli dan ganti URL ke hosting milik pemilik |
| Galeri, Aset, kendali model | State React di `src/components/studio/store.tsx` | Belum permanen atau global; bukan data yang otomatis ikut tersimpan di Cloudflare |
| Login | `src/components/studio/auth-dialog.tsx` menampilkan pemberitahuan fitur belum tersambung | Bukan login aktif; perlu implementasi terpisah jika akun dibutuhkan |
| Video Generator | Tombol generasi di `src/routes/video.tsx` menampilkan pemberitahuan API belum tersambung | Nama model di UI bukan bukti provider menyediakan model tersebut |
| Kendali model | Ditampilkan di Settings tanpa pemeriksaan peran admin | Jangan anggap hosting Cloudflare membuatnya khusus admin |
| Paket | `bun.lock` dan script `dev`, `build`, `preview`, `test` | Gunakan Bun dan lockfile; periksa versi yang kompatibel sebelum menambah adapter |

`roadmap.md` masih memuat rencana lama yang menyebut Lovable Cloud. Untuk **target migrasi mandiri**, acuan hosting adalah dokumen ini; rencana lama bukan kewajiban memasang Lovable Cloud.

## 3. Susunan layanan yang dituju

```text
Browser
  └─ Cloudflare Workers + Static Assets
       ├─ TanStack Start: halaman, SSR, endpoint server
       ├─ D1: data permanen, bila tahap ini disetujui
       ├─ R2: file upload/hasil dan aset desain
       └─ Provider langsung: login, AI, pembayaran sesuai kebutuhan
```

Workers + Static Assets adalah target hosting. D1 dan R2 untuk data pengguna merupakan rekomendasi tahap lanjutan, bukan layanan yang sudah dibuat. TanStack tetap menangani navigasi; jangan menggantinya dengan React Router atau menambahkan fallback SPA yang menutupi error SSR.

## 4. Urutan pekerjaan Muse AI

### A. Amankan versi yang disukai

1. Kerjakan migrasi di salinan repository atau branch khusus di lingkungan mandiri, bukan langsung mengganti preview Lovable.
2. Catat commit awal dan ambil screenshot desktop/mobile halaman utama, Video Generator, Settings, Galeri, Aset, serta dialog login.
3. Instal paket yang terkunci dengan `bun install --frozen-lockfile`. Jalankan tes awal dengan `bun run test --maxWorkers=2`.
4. Inventarisasi semua dependensi Lovable, koneksi eksternal, URL media, dan variabel konfigurasi. Jangan mencetak nilai secret.
5. Jika kode berubah sejak catatan ini dibuat, sesuaikan inventarisasi sebelum melakukan penggantian.

### B. Ganti build, bukan halaman

1. Ikuti panduan resmi Cloudflare untuk TanStack Start yang tercantum di bagian sumber.
2. Di salinan mandiri, lepas `@lovable.dev/vite-tanstack-config`. Lepas `nitro` setelah memastikan tidak ada pemakaian lain yang diperlukan.
3. Tambahkan `@cloudflare/vite-plugin` dan `wrangler` dengan Bun. Pilih versi yang mendukung Vite dan TanStack yang terpasang; jangan upgrade semua paket tanpa alasan.
4. Ganti konfigurasi dengan `defineConfig` dari Vite serta plugin Cloudflare, TanStack Start, React, Tailwind, dan alias TypeScript yang dibutuhkan proyek.
5. Pertahankan alias `@/`, styling, pemisahan kode, dan konfigurasi router. Jangan menggandakan plugin yang sebelumnya disediakan pembungkus Lovable.
6. Buat konfigurasi Wrangler sesuai panduan resmi. Tetapkan nama Worker milik pemilik dan tanggal kompatibilitas saat migrasi; nilai contoh di dokumentasi bukan konfigurasi produksi.
7. Putuskan entrypoint secara konsisten: port `src/server.ts` jika wrapper error dipertahankan, lalu arahkan Wrangler ke entry tersebut; atau gunakan entrypoint resmi TanStack setelah perilaku error diverifikasi setara.
8. Sesuaikan script build, preview, deploy, dan pembuatan tipe binding. Jangan menyunting file router atau tipe yang dihasilkan otomatis.

Panduan Cloudflare memakai plugin Cloudflare untuk lingkungan `ssr`. Jangan menyalin konfigurasi minimal dokumentasi lalu kehilangan Tailwind, alias, atau wrapper error proyek ini. Jangan menambah kompresi response manual.

### C. Lepaskan ketergantungan layanan Lovable

1. Ganti pelaporan error Lovable dengan pencatatan error independen, misalnya log Workers. Pertahankan layar error yang bisa dibaca pengguna.
2. Inventarisasi setiap `.asset.json` yang dipakai, bukan hanya gambar login. Unduh/salin berkas asli selagi masih bisa diakses, cek jenis/ukuran dan tampilannya, lalu simpan di R2 milik pemilik atau aset statis sesuai kebutuhan.
3. Ganti referensi `/__l5e/` dan URL layanan aset Lovable; jangan hanya mengubah nama pointer. Aset yang belum berhasil disalin adalah blocker migrasi.
4. Audit paket, impor, script injeksi, secret, endpoint, dan hasil build. Jika kelak ada AI Gateway, konektor, atau Lovable Cloud, inventarisasi dan ganti masing-masing dengan layanan mandiri sebelum menyebut hasilnya “tanpa Lovable”.
5. Setelah keluar dari pengembangan Lovable, sesuaikan instruksi agen di `AGENTS.md` pada salinan mandiri agar tidak mewajibkan gateway/konektor Lovable. Jangan menghapus blok yang dikelola platform di proyek yang masih aktif di Lovable.

### D. Jika fitur akun dan data permanen ikut diselesaikan

Pisahkan pekerjaan ini dari migrasi hosting, dan minta persetujuan pemilik untuk cakupannya:

- Login nyata dan sesi aman; bila memakai Google, siapkan kredensial serta callback untuk domain staging/produksi.
- Peran admin ditetapkan di server oleh pemilik, tidak melalui tombol atau data yang bisa diubah pengguna biasa.
- Pindahkan kendali model ke halaman admin, simpan pengaturan global di D1, dan verifikasi izin pada setiap endpoint perubahan. Menyembunyikan menu saja tidak cukup.
- User biasa hanya menerima status: model OFF bertuliskan Maintenance dan tidak bisa dipilih; opsi durasi/resolusi OFF bertitik merah dan tidak bisa dipilih. Server generasi juga harus menolak pilihan OFF.
- Simpan metadata galeri/aset per pengguna di D1 dan berkasnya di R2 privat. Verifikasi kepemilikan saat membaca, mengunduh, atau menghapus.
- Ganti penyimpanan pada lapisan store/akses data; pertahankan halaman dan pusat konfigurasi model di `src/lib/studio.ts`.
- API AI dipanggil dari server langsung ke provider yang benar-benar mendukung model yang dipilih. Kunci privat dan kredensial pembayaran tidak boleh masuk kode browser atau repository.
- Bila proses generasi harus berlanjut setelah tab ditutup, gunakan proses tahan lama yang sesuai, bukan timer browser atau pekerjaan lepas setelah response.

Hosting saja boleh diuji di staging dengan keterbatasan sekarang, tetapi jangan meluncurkannya sebagai layanan multi-user dengan kendali admin dan penyimpanan permanen yang diklaim sudah aktif.

### E. Verifikasi sebelum meminta izin deploy

- Build dan seluruh tes lolos. Tambahkan tes untuk aturan izin/data baru jika tahap D dikerjakan.
- Preview produksi lokal berjalan di runtime Workers, bukan hanya Vite dev.
- Halaman `/`, `/video`, dan `/settings` bisa dibuka langsung dan direfresh tanpa 404/500.
- Cocokkan screenshot dengan versi awal; uji desktop/mobile dan kelima bahasa, termasuk arah kanan-ke-kiri bahasa Arab.
- Semua gambar, logo, font, dan layar error tetap tampil; tidak ada error console atau request gagal yang belum dijelaskan.
- UI tetap mengenali model dan pilihan terbaru; jangan menimpa daftar atau harga dari kode dengan nilai lama dalam catatan.
- Browser dan Worker tidak mengirim request ke Lovable untuk menjalankan aplikasi atau mengambil media.
- Audit hasil build: tidak ada modul runtime/build Lovable atau secret privat dalam bundle. Kemunculan kata “Lovable” dalam catatan sejarah tidak sama dengan ketergantungan runtime.
- Jika akun/data diterapkan: user biasa tidak bisa mengubah kendali lewat URL/API, data user lain tidak bisa diakses, pengaturan bertahan setelah refresh dan berlaku lintas akun/perangkat.
- Berikan laporan perubahan, tes, biaya/sumber daya yang diperlukan, dan blocker kepada pemilik. Jangan menyebut deploy berhasil sebelum URL tujuan benar-benar diuji.

### F. Deploy hanya setelah disetujui

Setelah konfigurasi mandiri selesai dan pemilik mengizinkan, alur perintah dasarnya:

```sh
bunx wrangler login
bun run build
bun run preview
# Jalankan pemeriksaan lokal, lalu hentikan preview sebelum melanjutkan.
bunx wrangler deploy
```

Gunakan script proyek yang sudah disesuaikan jika script deploy juga menjalankan build. Jangan menjalankan `wrangler deploy` pada konfigurasi Lovable sekarang dengan asumsi semuanya otomatis mandiri. Auto-configuration Wrangler dapat membantu, tetapi perubahan yang dihasilkannya harus ditinjau sebelum publikasi.

Uji URL `workers.dev` dahulu, kemudian hubungkan domain milik pemilik setelah mendapat izin. Siapkan secret melalui Cloudflare, bukan Lovable. Catat versi deployment untuk rollback; perubahan D1/R2 membutuhkan strategi pemulihan tersendiri, bukan sekadar rollback kode.

## 5. Instruksi siap salin untuk Muse AI

```text
Saya ingin memigrasikan AFA Tech dari pengembangan Lovable ke Cloudflare
Workers + Static Assets, tanpa layanan atau dependensi build/runtime Lovable.

Baca DEPLOY-CLOUDFLARE.md, README.md, AGENTS.md, package.json, vite.config.ts,
src/server.ts, src/router.tsx, serta kode terbaru sebelum mengubah apa pun.
Dokumen adalah acuan, bukan bukti migrasi sudah selesai.

Pertahankan tampilan dan fitur yang sekarang saya sukai. Jangan mendesain
ulang, mengganti router, mengubah harga/model, atau menambah Lovable Cloud.
Kerjakan di salinan/branch khusus. Gunakan Bun dan lockfile yang tersedia.

Audit lalu ganti pembungkus build Lovable dengan konfigurasi resmi
TanStack Start dan Cloudflare Vite Plugin. Port error handling dan semua
aset yang memakai pointer/URL Lovable ke hosting milik saya. Jangan hanya
menghapus pelaporan error atau menganggap pointer JSON adalah gambar.

Pisahkan migrasi hosting dari implementasi login, admin, data permanen,
AI dan pembayaran. Laporkan keterbatasan yang masih ada. Jika tahap fitur
tersebut diperlukan, minta persetujuan cakupannya dan verifikasi izin di server.

Jalankan tes, build, preview Workers, pemeriksaan halaman langsung/refresh,
mobile, bahasa Arab, aset, dan request jaringan. Laporkan hasil serta blocker.
Jangan deploy, mengubah DNS, atau membuat layanan berbayar tanpa izin saya.
Setelah saya menyetujui, deploy ke staging workers.dev, uji, lalu minta izin
sebelum menghubungkan domain produksi. Berikan langkah rollback.
```

## 6. Sumber resmi

Untuk fitur impor tautan YouTube/TikTok pada Genjutsu dan Motion Control, baca juga [VPS-VIDEO-IMPORT.md](./VPS-VIDEO-IMPORT.md). Pengunduhan akan dikerjakan VPS pemilik; kontrak endpoint sudah disiapkan, tetapi sambungan dan pengunduh nyata belum tersedia.

- [TanStack Start di Cloudflare Workers](https://developers.cloudflare.com/workers/framework-guides/web-apps/tanstack-start/) — konfigurasi plugin, Wrangler, entrypoint, binding, preview, dan deployment.
- [Konfigurasi otomatis proyek yang sudah ada](https://developers.cloudflare.com/workers/framework-guides/automatic-configuration/) — bantuan Wrangler, bukan jaminan penghapusan dependensi Lovable.
- [Migrasi adapter Nitro ke Cloudflare Vite Plugin](https://developers.cloudflare.com/workers/static-assets/migration-guides/vercel-to-workers/tanstack-start/) — referensi pergantian adapter; proyek ini bukan proyek Vercel, jadi jangan menyalin langkah khusus Vercel yang tidak relevan.

Jika dokumentasi resmi berubah, ikuti API yang kompatibel dengan versi proyek dan catat penyesuaiannya tanpa mengubah desain yang sudah disetujui.

## 7. Akun, panel admin, dan affiliate di studio.afatech.sbs

Bagian ini adalah syarat dari pemilik untuk server (VPS/Cloudflare). Tampilan sudah siap; yang belum ada adalah login asli dan penyimpanan.

- Alamat produksi: `https://studio.afatech.sbs`. Daftarkan alamat ini (dan alamat staging) sebagai asal dan callback di kredensial Google yang dipakai untuk login.
- Admin hanya satu: akun Google dengan email terverifikasi `afatechsupport@gmail.com` (konstanta `ADMIN_EMAIL` di `src/lib/studio.ts`). Server menentukan admin dari email pada sesi yang sudah diverifikasi, bukan dari data yang dikirim browser.
- Tampilan membaca akun dari `user` di `src/components/studio/store.tsx` (`StudioProvider initialUser`). Setelah login tersambung, isi nilai itu dari sesi server dan sambungkan `signOut` ke penghapusan sesi; halaman Settings dan `/admin` tidak perlu diubah.
- `/admin` hanya menyembunyikan kendali di tampilan. Status maintenance (model, resolusi, durasi, Genjutsu, Motion Control) harus disimpan global di server, dan setiap permintaan yang mengubahnya harus memeriksa ulang bahwa pemanggilnya admin. Permintaan generate juga harus menolak model/alat yang sedang maintenance.
- Affiliate: komisi hanya dari top up pertama yang berhasil dari tiap orang yang diundang. Catat pengundang saat pendaftaran lewat `?ref=`, dan beri komisi sekali saja per akun undangan (tahan terhadap notifikasi pembayaran yang terkirim ganda); top up berikutnya tidak menghasilkan komisi.

## 8. Upload media dengan loading 0–100% (R2)

Tampilan sudah siap dan berlaku sama di Video Generator, Genjutsu, Motion Control, dan Aset. Yang belum ada hanya endpoint server yang memberi alamat upload ke R2.

### Perilaku yang sudah ada di tampilan (jangan diubah)

- Setiap file yang dipilih (gambar, video, audio) langsung muncul sebagai aset dengan loading 0–100% di atas thumbnail. Angka berasal dari byte yang benar-benar terkirim, bukan animasi.
- 100% baru tampil setelah penyimpanan menjawab berhasil; selama pengiriman angka berhenti di 99%.
- Tombol Generate mati selama ada referensi yang belum selesai atau gagal diunggah.
- Upload yang gagal atau diam tanpa kemajuan selama 60 detik diulang otomatis; total 3 percobaan, tiap percobaan meminta alamat upload baru ke endpoint. Penolakan dari endpoint (kode 4xx selain 408/429, misalnya file terlalu besar atau sesi habis) tidak diulang. Angkanya ada di `UPLOAD` pada `src/lib/upload.ts`.
- Jika tetap gagal, thumbnail menampilkan tanda seru merah dan tombol "Coba lagi" yang mengirim ulang file yang sama; pengguna juga bisa menghapusnya.
- File yang masih diunggah tidak muncul di pemilih "Pilih dari Aset".
- Memilih dari Aset **tidak mengunggah ulang**: file sudah ada di R2, jadi referensi cukup memakai alamat file yang tersimpan dan langsung siap dipakai.
- Menghapus aset yang masih diunggah membatalkan pengirimannya.
- Kode: `src/lib/upload.ts` (pengiriman), `src/components/studio/store.tsx` (`uploadAssets`, `uploads`), `src/components/studio/upload-progress.tsx` (tampilan loading), `useUploading`/`UploadNotice`/`useGenerate` di `src/components/studio/generator.tsx` (kunci tombol Generate).

### Yang harus dibuat di server

1. Buat bucket R2 privat untuk file pengguna.
2. Buat endpoint `POST` (misalnya `/api/uploads`) di Worker. Browser mengirim JSON `{ "name": string, "type": string, "size": number }`.
3. Endpoint wajib: memeriksa sesi login, memeriksa ulang jenis file (image/video/audio) dan ukuran maksimal di server, membuat nama objek sendiri (jangan memakai nama dari browser sebagai kunci), lalu menjawab JSON:

```json
{
  "uploadUrl": "https://<alamat presigned PUT ke R2>",
  "url": "https://<alamat untuk membaca file setelah tersimpan>",
  "headers": { "Content-Type": "image/png" }
}
```

4. `uploadUrl` adalah presigned URL S3 (metode PUT) ke R2 dengan masa berlaku pendek. `url` boleh alamat `https://` atau alamat di situs sendiri yang diawali `/`; alamat lain ditolak oleh tampilan. `headers` harus sama persis dengan header yang ikut ditandatangani.
5. Atur CORS bucket R2: izinkan asal `https://studio.afatech.sbs` (dan staging), metode `PUT`, dan header `Content-Type`. Tanpa ini browser menolak pengiriman dan file tampil "Gagal diunggah".
6. Pasang alamat endpoint sebagai variabel build `VITE_UPLOAD_ENDPOINT`. Nilai ini publik; kunci akses R2 hanya disimpan sebagai secret Worker dan tidak boleh memakai awalan `VITE_`.
7. Setelah upload berhasil, simpan metadata aset per pengguna (D1) agar daftar Aset bertahan setelah refresh; `url` yang dijawab endpoint menjadi alamat aset. Hapus otomatis mengikuti aturan masa simpan yang berlaku.
8. Permintaan generate di server harus menolak referensi yang bukan alamat penyimpanan milik pengguna tersebut (misalnya alamat `blob:`), karena kunci di tampilan bukan pengaman.

Selama `VITE_UPLOAD_ENDPOINT` kosong, file hanya dibaca di browser dan tidak dikirim ke mana pun, sehingga loading selesai hampir seketika.

### Pemeriksaan setelah tersambung

- Unggah gambar, video, dan audio dari keempat halaman dengan koneksi lambat: angka naik bertahap sampai 100%, dan Generate baru menyala setelah semuanya selesai.
- Putuskan koneksi di tengah upload: setelah percobaan otomatis habis, file menampilkan tanda seru dan "Coba lagi", dan Generate tetap mati. Sambungkan lagi lalu tekan "Coba lagi": upload selesai tanpa memilih file ulang.
- Endpoint harus aman dipanggil berulang untuk file yang sama (objek dari percobaan yang gagal tidak boleh menjadi aset ganda).
- Pilih file dari Aset: tidak ada permintaan upload baru di tab jaringan.

## 9. Pembaruan 1 Januari 2027: Live generate, Genjutsu per server, alat potong, filter maintenance

Bagian ini untuk memasang pembaruan terbaru ke situs yang sudah berjalan di Cloudflare dan VPS pemilik.

### Kondisi situs live saat dicatat

Dari arsip `studio-afatech-sbs-live.zip` (diunduh 1 Januari 2027) dan `DEPLOYMENT-MANIFEST.json` di dalamnya:

- Situs live adalah proyek Cloudflare Pages `afa-tech-studio` di `studio.afatech.sbs`, berupa file statis (`index.html` + folder `assets/`), deployment tertanggal 29 Desember 2026.
- Kode live sudah memanggil server pemilik lewat alamat `/api/...` di domain yang sama (antara lain `/api/me`, `/api/controls`, `/api/admin/controls`, `/api/generate`, `/api/jobs`, `/api/job/`, `/api/history`, `/api/library`, `/api/library/upload`, `/api/pay/*`, `/api/aff`). Sambungan itu ada di salinan kode live, bukan di proyek Lovable ini.
- Arsip live belum memuat halaman Live generate maupun alat potong video. Simpan arsip itu sebagai cadangan untuk kembali ke versi lama.

Cara membangun versi statis dan cara `/api` diteruskan ke VPS tidak tercatat di proyek ini; ikuti cara yang dipakai pada salinan kode live, jangan menebak.

### Urutan memasang pembaruan

1. Di salinan kode live (branch khusus), bawa masuk perubahan dari proyek ini. File yang berubah untuk pembaruan ini: `src/lib/studio.ts` (aturan `GENJUTSU`), `src/lib/trim.ts`, `src/lib/live-generate.ts`, `src/lib/i18n.tsx`, `src/routes/genjutsu.tsx`, `src/routes/admin_.live.tsx`, `src/routes/settings.tsx`, `src/components/studio/{video-trimmer,live-generate,job-card,video-controls,tool-controls,confirm-delete,gallery-card}.tsx`, `src/routes/aset.tsx` (pop-up hapus bertema, menggantikan kotak konfirmasi bawaan browser). Pertahankan sambungan `/api` yang sudah ada di salinan live.
2. Pasang paket yang terkunci: `bun install --frozen-lockfile`. Alat potong memerlukan `mediabunny` dan `@mediabunny/aac-encoder`.
3. Jalankan tes: `bun run test --maxWorkers=2`.
4. Siapkan endpoint di VPS (lihat di bawah), lalu isi variabel build `VITE_LIVE_GENERATE_ENDPOINT`. Variabel berawalan `VITE_` bersifat publik; jangan taruh kunci rahasia di sana.
5. Build dengan perintah build salinan live, lalu unggah dulu sebagai pratinjau:
   ```sh
   bunx wrangler pages deploy <folder-hasil-build> --project-name afa-tech-studio --branch staging
   ```
6. Uji alamat pratinjau (daftar pemeriksaan di bawah). Setelah pemilik setuju, unggah ke produksi dengan perintah yang sama memakai branch produksi proyek Pages tersebut.
7. Kembali ke versi lama: pilih deployment sebelumnya di dasbor Cloudflare Pages (Rollback), atau unggah ulang isi arsip cadangan.

### Live generate (khusus admin)

Tampilan: menu "Live generate" di Pengaturan hanya muncul untuk `ADMIN_EMAIL`, halaman `/admin/live`. Tiap baris menampilkan model, email pengguna, lama proses (menit dan detik), dan biaya; diklik menampilkan prompt, pengaturan, referensi, waktu mulai/selesai, ID, dan alasan gagal.

Yang harus dibuat di VPS: satu endpoint `GET` yang dipasang sebagai `VITE_LIVE_GENERATE_ENDPOINT`.

- Gunakan alamat di domain yang sama, misalnya `/api/admin/live`. Browser memanggil dengan `credentials: "same-origin"`, jadi cookie sesi tidak ikut terkirim ke domain lain.
- Server wajib memeriksa sendiri bahwa sesi adalah admin (`afatechsupport@gmail.com`, email terverifikasi). Selain admin dijawab 403/404 tanpa data. Menu yang tersembunyi di tampilan bukan pengaman.
- Tampilan mengambil ulang setiap 5 detik; jawab cepat dan batasi jumlah data (misalnya generate terbaru saja).
- Bentuk jawaban:

```json
{
  "items": [
    {
      "id": "job_123",
      "email": "user@gmail.com",
      "tool": "video",
      "modelId": "muse-2",
      "prompt": "...",
      "settings": { "mode": "text-to-video", "ratio": "16:9", "resolution": "1080p", "duration": 10, "server": 2 },
      "refs": [{ "kind": "image", "name": "foto.png", "url": "https://..." }],
      "credits": 500,
      "startedAt": 1798800000000,
      "finishedAt": 1798800252000,
      "status": "done",
      "error": null
    }
  ]
}
```

- Ringkasan di atas daftar (Live sekarang, Total hari ini, Total minggu ini, Total bulan ini, masing-masing dengan jumlah berhasil dan gagal) dihitung dari `items`. Kalau server hanya mengirim generate terbaru, tambahkan `totals` di samping `items` agar angkanya tetap benar; tampilan memakai `totals` bila ada:

```json
{
  "totals": {
    "today": { "total": 40, "done": 30, "failed": 8, "running": 2 },
    "week": { "total": 300, "done": 250, "failed": 45, "running": 2 },
    "month": { "total": 1200, "done": 1000, "failed": 190, "running": 2 }
  },
  "items": []
}
```

- Hitung `totals` dari waktu mulai generate dengan zona waktu WIB: hari ini sejak 00.00, minggu ini sejak Senin 00.00, bulan ini sejak tanggal 1. `running` boleh tidak dikirim. Angka "Live sekarang" selalu dihitung dari `items`, jadi semua generate yang masih berjalan harus ada di `items`.
- Menekan kartu total menyaring daftar ke periode itu; daftar hanya bisa menampilkan entri yang ada di `items`.
- `tool`: `video`, `genjutsu`, atau `motion`. `modelId` harus sama dengan ID di `src/lib/studio.ts` (Genjutsu memakai `genjutsu` dan nomor server di `settings.server`), supaya nama model dan tulisan "Dibuat menggunakan ..." tampil benar.
- `status`: `running`, `done`, atau `failed`. `startedAt`/`finishedAt` dalam milidetik; `finishedAt` kosong selama masih berjalan. Lama proses dihitung dari keduanya.
- `error`: alasan gagal yang boleh dibaca admin (teks biasa). Jangan masukkan kunci API atau data rahasia penyedia.
- `credits`: biaya yang benar-benar dipotong server.
- `url` referensi harus `https://` atau diawali `/`. Entri yang bentuknya salah dilewati tampilan, tidak menggagalkan daftar.
- `email`, `prompt`, `settings`, `refs`, `finishedAt`, `error` boleh kosong.

Selama variabel itu kosong, halaman hanya menampilkan generate dari browser admin sendiri dan memberi tahu bahwa server belum tersambung.

### Genjutsu per server

Angka ada di `GENJUTSU` pada `src/lib/studio.ts`. Server generate harus menolak permintaan yang melanggar, karena pemeriksaan di tampilan bisa dilewati:

| | Server 1 | Server 2 | Server 3 |
| --- | --- | --- | --- |
| Video referensi | 1 video, 3–15 detik | 1 video, 3–30 detik | 1 video, maks 30 detik |
| Gambar referensi | maks 10 | maks 5 | maks 10 |
| Resolusi hasil | 1080p | 1080p | 720p / 1080p |
| Rasio | 21:9, 16:9, 9:16, 4:3, 3:4, 1:1 | sama | mengikuti video |
| Durasi hasil | mengikuti video referensi | mengikuti video referensi | mengikuti video referensi |
| Harga (kredit, flat) | 250 | 500 | 400 / 500 |

Prompt maksimal 10.000 karakter untuk semua server. Server 1 dan 2 menampilkan keterangan "Minimal video referensi resolusi 720p"; jika penyedia menolak video di bawah itu, server harus menolaknya juga dengan alasan yang jelas agar tampil di Live generate.

### Alat potong video

- Berjalan sepenuhnya di browser pengguna (`src/lib/trim.ts`); VPS tidak perlu alat tambahan dan video asli yang terlalu panjang tidak dikirim ke server. Yang diunggah hanya hasil potongan (MP4).
- Muncul otomatis saat video lebih panjang dari batas server yang dipilih, juga saat pengguna pindah ke server yang batasnya lebih pendek. Hasil potongan tidak pernah melebihi batas (15,00 atau 30,00 detik).
- Video sumber boleh sampai 1 GB untuk dipotong; hasil yang diunggah tetap mengikuti batas ukuran upload.
- Server tetap harus mengukur durasi file yang diterima dan menolak yang di luar batas.

### Filter maintenance

Hanya tampilan di `/admin` (cari nama model, pilih Semua/Aktif/Maintenance). Tidak perlu perubahan server; penyimpanan status tetap lewat endpoint kendali yang sudah ada.

### Pemeriksaan di pratinjau sebelum produksi

- Genjutsu Server 1: unggah video lebih dari 15 detik, alat potong muncul, hasil 15,00 detik, biaya 250. Server 2: hasil 30,00 detik, biaya 500.
- Kartu proses generate bertuliskan "Dibuat menggunakan <nama model>" termasuk "Genjutsu · Server 2".
- Masuk sebagai admin: menu Live generate ada, data dari akun lain tampil, yang gagal menampilkan alasannya. Masuk sebagai akun biasa: menu tidak ada, `/admin/live` menampilkan halaman tidak ditemukan, dan endpoint menjawab tanpa data.
- Filter di panel admin menemukan model dan status tersimpan setelah refresh.
- Live generate: kartu Live sekarang, Total hari ini, minggu ini, bulan ini menampilkan angka dari server, dan menekannya menyaring daftar.
- Hapus aset dan hapus hasil di Galeri memunculkan pop-up bertema (bukan kotak "studio.afatech.sbs says"); Batal tidak menghapus, Hapus menghapus di server juga.

### Yang belum bisa dipastikan dari proyek ini

- Arsip live hanya berisi hasil build (file yang sudah dipadatkan), bukan kode sumber. Pembaruan tidak bisa ditempelkan langsung ke file-file itu; harus lewat kode sumber salinan live lalu di-build ulang.
- Sambungan `/api` di salinan live (login, generate, galeri, aset, pembayaran) tidak ada di proyek ini. Saat membawa masuk file di atas, bagian yang di salinan live sudah disambungkan ke server harus dipertahankan, terutama `store.tsx`, halaman generate, Galeri, dan Aset.
- Penghapusan aset dan hasil di salinan live memanggil server; pop-up baru hanya mengganti tampilan konfirmasinya, jadi sambungkan tombol Hapus ke pemanggilan yang sudah ada.
