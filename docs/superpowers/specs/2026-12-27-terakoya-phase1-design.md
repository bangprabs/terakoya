# Terakoya — Phase 1 Design Document

**Date:** 2026-12-27  
**Project:** Terakoya (Platform Booking & Pemantauan Les Lokal)  
**Scope:** Phase 1 — Centralized Backend REST API + Responsive Web Application  
**Future Phase (Separate Project):** Phase 2 — Flutter Mobile App (Parent & Tutor) consuming the Phase 1 REST API

---

## 1. Intent & The Why

Di banyak kampung, desa, dan lingkungan sekitar di Indonesia, banyak pengajar independen dan lulusan sarjana pendidikan yang punya niat baik serta kemampuan mengajar untuk membuka tempat les (baik mapel spesifik seperti Matematika, Bahasa Inggris, Calistung, maupun bimbel umum). Namun mereka menghadapi dua hambatan besar yang tidak dialami guru sekolah aktif:

1. **Kesulitan pemasaran & akuisisi murid awal:** Mereka tidak memiliki akses langsung ke murid sekolah, sehingga warga sekitar sering tidak tahu keberadaan tempat les mereka.
2. **Defisit kepercayaan (*trust gap*):** Orang tua ragu mendaftarkan anak ke pengajar rumahan yang belum dikenal reputasinya, dan setelah mendaftar pun orang tua sering "buta" terhadap kehadiran dan perkembangan belajar anaknya karena info tercecer di chat WhatsApp.

**Terakoya** (terinspirasi dari *Terakoya / 寺子屋*, rumah belajar komunitas di Jepang tempat pengajar lokal mendidik anak-anak warga sekitar) hadir untuk menyelesaikan kedua sisi tersebut sekaligus:
- **Untuk Penyedia Les:** Menjadi mesin pemasaran lokal, pembuktian kredibilitas (verifikasi latar belakang + profil publik siap-share ke WhatsApp + ulasan terverifikasi), dan sistem operasional profesional (kelas, jadwal, kuota, tagihan, pembukuan).
- **Untuk Orang Tua:** Menjadi tempat menemukan les terdekat yang terpercaya, mendaftar (termasuk mencoba sesi trial), membayar dengan mudah (cashless VA/QRIS/e-wallet maupun lokal tunai/transfer), serta **memantau kehadiran, materi, dan perkembangan belajar anak** secara transparan setiap pertemuan.

---

## 2. Goals, Non-Goals, and Anti-Goals

### Goals (Phase 1)
- **Full 4-Role Ecosystem:** Mendukung `PARENT`, `PROVIDER_OWNER`, `TUTOR`, dan `PLATFORM_ADMIN` dengan hak akses ketat berbasis peran dan kepemilikan data (*tenant/provider scoping*).
- **Discovery & Trust Engine:** Pencarian tempat les berdasarkan wilayah administratif Indonesia (Kota/Kabupaten, Kecamatan), mapel, jenjang, tipe kelas (grup/privat), rentang harga, dan status terverifikasi; halaman publik penyedia les (`/p/[slug]`) yang optimal dibagikan ke grup/status WhatsApp; alur verifikasi kredensial oleh Admin; ulasan yang hanya bisa diisi orang tua dengan pendaftaran nyata.
- **Dual Class Model (Group + Private 1-on-1):** Mendukung **Kelas Grup Rutin** (jadwal mingguan tetap, sistem paket/bulanan, kuota kursi, opsi sesi trial) dan **Sesi Privat 1-on-1** (berbasis ketersediaan jam tutor, per sesi atau paket) dengan validasi anti-bentrok jadwal dan anti-overbooking.
- **Parent Monitoring Timeline:** Orang tua dapat mendaftarkan banyak anak, melihat jadwal mendatang, persentase kehadiran, tren pemahaman, dan linimasa laporan setiap pertemuan (absensi, ringkasan materi hari itu, skor pemahaman 1–5, PR/tugas, catatan tutor).
- **Hybrid Cashless + Local-Friendly Payments:** Invoice otomatis dengan batas waktu kunci kursi (24 jam), pembayaran online (**Virtual Account, QRIS, E-Wallet**) lewat `PaymentGatewayAdapter` + **Sandbox Simulator** yang menembakkan webhook bertanda tangan nyata, ditambah **Transfer Manual (unggah bukti)** dan **Bayar Tunai di Tempat**, kuitansi digital, ledger saldo penyedia les, potongan biaya layanan platform transparan, dan alur pengajuan tarik dana (*payout*).
- **API-First Contract (Phase 2 Ready):** Seluruh logika bisnis berada di `apps/api` dengan REST API berversi (`/api/v1/...`), autentikasi JWT (`accessToken` + `refreshToken`), format respons seragam, dan spesifikasi endpoint yang siap langsung dipakai aplikasi Flutter di Fase 2 tanpa rombak backend.
- **Identitas Visual Terakoya:** Desain UI berbahasa Indonesia yang hangat, bersih, responsif (mobile-first untuk Orang Tua/Tutor, workspace desktop lega untuk Pemilik Les/Admin), dan memiliki logo vektor SVG orisinal bertema *Terakoya* (siluet atap rumah belajar + buku terbuka).

### Non-Goals (Phase 1)
- **Aplikasi Mobile Native Flutter** — masuk ke Fase 2 (proyek terpisah setelah Fase 1 stabil).
- **Kredensial Merchant Produksi Midtrans/Xendit** — arsitektur adapter & webhook dibuat siap produksi, tetapi eksekusi lokal memakai Sandbox Simulator bawaan sampai pengguna mendaftarkan akun merchant.
- **Video Call / Live Streaming Kelas / Chat Real-Time WebSocket** — komunikasi di luar catatan sesi dan notifikasi terstruktur diarahkan melalui tombol kontak WhatsApp.
- **Disbursement Otomatis ke Bank (Bank Transfer API)** — pencairan dana (*payout*) menggunakan alur pengajuan penyedia les dan konfirmasi manual + nomor referensi transfer oleh Admin Platform.
- **Integrasi Peta Berbayar (Google Maps API) / Pelacakan GPS Live** — pencarian lokasi memakai wilayah administratif Indonesia terstruktur + alamat/patokan + tautan Google Maps opsional yang diisi penyedia les.

### Anti-Goals (Kegagalan Meski Secara Teknis Berjalan)
- Produk "kulit doang" / CRUD dangkal di mana aturan krusial (kuota kursi, jadwal bentrok, idempotensi webhook, verifikasi ulasan, isolasi data antar penyedia les) tidak benar-benar ditegakkan di backend.
- Antarmuka generik bergaya template AI yang kaku, penuh jargon teknis, atau membingungkan orang tua awam saat dibuka dari HP lewat link WhatsApp.
- Logika bisnis yang tercampur di server-component Next.js sehingga nanti harus ditulis ulang untuk Flutter Fase 2.
- Setup lokal yang menuntut Docker atau layanan berbayar eksternal agar bisa dijalankan dan diuji di mesin Windows pengguna.

---

## 3. Constraints & Environment

- **Mesin Pengembangan (terverifikasi):** Windows dengan **Node.js v24.16.0**, **npm 11.13.0**, **Git**, **Flutter**, dan **Android SDK**. **Docker tidak terpasang.**
- **Database Lokal:** **SQLite melalui Prisma ORM** agar nol hambatan setup di lokal, dengan desain skema yang kompatibel dengan PostgreSQL untuk migrasi produksi (menghindari ketergantungan fitur eksklusif SQLite; menggunakan transaksi Prisma dan tipe data portabel).
- **Penyimpanan File Lokal (Dev):** Unggahan dokumen verifikasi kredensial, foto tempat les, dan bukti transfer disimpan di disk lokal melalui `apps/api` (disajikan lewat endpoint/static path terproteksi sesuai kebutuhan) di balik abstraksi `StorageService` agar mudah dipindah ke S3/R2 saat produksi.
- **Bahasa Antarmuka & Data Awal:** Bahasa Indonesia alami dan ramah, dengan data *seed* realistis (beberapa penyedia les lokal beragam: pengajar solo sarjana pendidikan, kursus Bahasa Inggris multi-tutor, bimbel umum SD–SMP; beberapa akun orang tua dengan 1–2 anak; pendaftaran aktif, invoice lunas & tertunda, sesi selesai lengkap dengan laporan belajar, dan contoh ulasan).

---

## 4. Approaches Considered & Selected Decision

| Pendekatan | Ringkasan | Trade-off | Keputusan |
|------------|-----------|-----------|-----------|
| **1. API-First Bertahap (Monorepo: Backend API + Web di Fase 1, Flutter Mobile di Fase 2)** | 1 Backend REST API terpusat melayani Next.js Web App sekarang, lalu Flutter Mobile App pada proyek Fase 2 di atas API yang sama. | Nol duplikasi logika bisnis, langsung bisa dipakai penuh lewat link WA di HP maupun desktop sejak Fase 1, dan siap ekspansi ke Flutter tanpa rombak backend. Mobile native menyusul di Fase 2. | **Dipilih pengguna** |
| **2. Full-Stack Next.js + PWA Saja** | Satu codebase Next.js tanpa backend terpisah dan tanpa aplikasi mobile native. | Paling cepat dikerjakan, tetapi tidak memenuhi rencana punya aplikasi mobile terpisah. | Ditolak |
| **3. Backend + Web + Flutter Paralel dari Hari Pertama** | Membangun ketiganya sekaligus dalam satu siklus awal. | Permukaan kerja 2–3x lipat; setiap penyesuaian aturan bisnis harus diubah serentak di banyak klien sehingga berisiko menurunkan kedalaman kualitas. | Ditolak |

---

## 5. User Roles & Access Control

1. **`PARENT` (Orang Tua Murid)**
   - Mengelola profil diri dan daftar anak (`Child`: nama, tanggal lahir/usia, jenjang sekolah, nama sekolah, catatan kebutuhan belajar).
   - Menjelajah tempat les, melihat halaman publik penyedia les, melakukan booking trial/kelas grup/sesi privat, membayar tagihan, memantau linimasa belajar tiap anak, dan memberi ulasan terverifikasi.
2. **`PROVIDER_OWNER` (Pemilik Penyedia Les)**
   - Membangun dan memperbarui profil tempat les (nama, slug publik unik, deskripsi, alamat, wilayah administratif, tautan peta, foto ruang belajar, latar belakang pendidikan/pengalaman, rekening bank untuk transfer manual & pencairan).
   - Mengajukan verifikasi kredensial (unggah dokumen ijazah/sertifikat/identitas pengajar).
   - **Kemampuan Solo Otomatis *(our call)*:** Pemilik penyedia les secara otomatis memiliki profil tutor internal sehingga pengajar solo di kampung bisa langsung mengajar, membuat jadwal, mengisi absensi, dan menulis laporan anak tanpa perlu membuat akun kedua.
   - Dapat menambahkan/menonaktifkan akun **`TUTOR`** tambahan di bawah tempat lesnya.
   - Mengelola program kelas grup & sesi privat, kuota, konfirmasi pembayaran transfer manual/tunai, melihat laporan pemasukan & saldo, serta mengajukan pencairan dana (*payout*).
3. **`TUTOR` (Pengajar / Tutor)**
   - Terikat pada satu tempat les tertentu.
   - Melihat jadwal mengajar harian/mingguan yang ditugaskan kepadanya, mengatur ketersediaan slot privatnya (bila diizinkan pemilik), mengisi absensi cepat, dan menulis ringkasan materi + catatan perkembangan setiap anak per sesi.
   - Tidak dapat mengubah profil bisnis, rekening bank, atau menarik saldo tempat les.
4. **`PLATFORM_ADMIN` (Admin Platform Terakoya)**
   - Memverifikasi pengajuan penyedia les (`APPROVE` → lencana **Terverifikasi**, atau `REJECT` dengan alasan revisi).
   - Mengelola master kategori mata pelajaran & pengaturan platform (persentase biaya layanan online, durasi kedaluwarsa invoice).
   - Memproses pengajuan tarik dana (*payout*) penyedia les (`COMPLETED` + nomor referensi transfer, atau `REJECTED` + alasan).
   - Memoderasi ulasan yang dilaporkan/tidak pantas (menyembunyikan dengan catatan audit).

---

## 6. Core Domain Design & Workflows

### 6.1 Discovery, Trust & WhatsApp-First Local Marketing
- **Halaman Jelajah (`/explore`):** Pencarian kata kunci (nama tempat les/mapel/kecamatan) + filter terstruktur: Kota/Kabupaten, Kecamatan, Kategori Mapel, Jenjang (`PAUD_TK`, `SD`, `SMP`, `SMA`, `UMUM`), Tipe (`GROUP`, `PRIVATE`), Rentang Harga, dan toggle **Hanya Terverifikasi**. Urutkan berdasarkan: Terverifikasi & Rating Tertinggi, Harga Terendah, Terbaru.
- **Halaman Publik Siap-Share (`/p/[slug]`):**
  - Menampilkan identitas tempat les, lencana **Terverifikasi** (bila disetujui Admin), ringkasan latar belakang pendidikan & metode belajar, alamat/kecamatan, galeri foto ruang belajar, daftar kelas grup (dengan sisa kuota langsung) & paket privat, jadwal, dan ulasan terverifikasi.
  - Dilengkapi metadata OpenGraph (`og:title`, `og:description`) dan tombol **"Bagikan ke WhatsApp"** agar pemilik les mudah menyebarkan tautan ke grup WA RT/RW/wali murid.
- **Aturan Publikasi & Verifikasi *(our call)*:** Penyedia les baru dapat langsung menyusun profil, kelas, dan mempublikasikannya dengan status `UNVERIFIED` (terlihat jelas belum ber-lencana), dan dapat mengajukan verifikasi kapan saja (`PENDING_VERIFICATION` → `VERIFIED` / `REJECTED`). Penyedia berstatus `VERIFIED` mendapat lencana menonjol dan prioritas peringkat di pencarian. Ini mencegah penyedia baru terhambat saat hari pertama mencoba platform, sambil menjaga nilai kepercayaan lencana terverifikasi.

### 6.2 Programs, Scheduling & Conflict Prevention
Setiap penyedia les dapat membuat dua jenis penawaran (`Program`):

1. **Kelas Grup Rutin (`type = GROUP` — Model *Rolling Enrollment*):**
   - Atribut: judul, mapel, jenjang, deskripsi/silabus singkat, tutor penanggung jawab, kapasitas maksimal (`maxStudents`), harga paket (IDR), jumlah pertemuan per paket (misal 8 sesi), durasi per sesi (menit), jadwal mingguan tetap (`ProgramScheduleRule`: hari + jam mulai + jam selesai, bisa 1–3x seminggu), serta opsi **Sesi Trial** (`trialEnabled`, `trialPrice` — bisa `0` untuk gratis).
   - **Pendaftaran *Rolling* (gabung kapan saja):** Anak dapat bergabung ke kelas yang sedang berjalan kapan saja selama kuota masih tersedia. Setiap pendaftaran mencatat `totalSessions` (misal 8) dan `consumedSessions`, serta otomatis berstatus `COMPLETED` setelah seluruh *N* pertemuan terlaksana (dilengkapi tombol perpanjangan paket 1 klik).
   - **Generasi Sesi Bergulir *(our call)*:** Instansiasi `ClassSession` untuk kelas grup aktif digenerasi bergulir ke depan (misal cakrawala 8 minggu ke depan dan diperpanjang otomatis mengikuti pendaftaran/perpanjangan aktif).
   - **Akuntansi Kursi Trial *(our call)* & Anti-Overbooking:** Sesi trial kelas grup memilih **1 tanggal sesi mendatang tertentu** dan hanya memakai 1 kursi dari `maxStudents` **untuk tanggal sesi tersebut saja** (bukan mengunci kursi satu bulan penuh). Kapasitas dicek per sesi: `(enrollment aktif/tertahan pada rentang sesi tersebut + trial aktif/tertahan pada tanggal sesi tersebut) <= maxStudents`.
2. **Program Privat 1-on-1 (`type = PRIVATE` — Jadwal Rutin Mingguan + Opsi Paket):**
   - Atribut: judul, mapel, jenjang, silabus singkat, tutor penanggung jawab, durasi per sesi (misal 60/90 menit), opsi trial, serta **pilihan tier paket (`ProgramPackageOption`) *(our call)*** dalam satu program (misal 1x, 4x, atau 8x pertemuan dengan harga masing-masing) sehingga penyedia tidak perlu menduplikasi program.
   - Terhubung ke **Ketersediaan Mingguan Tutor (`TutorAvailability`)** (hari + rentang jam tersedia, misal Senin 14:00–20:00) dan **Pengecualian Tanggal (`TutorBlackoutDate`)**.
   - **Penjadwalan Paket Privat:** Saat checkout, orang tua memilih 1 tanggal mulai + slot jam mingguan dari ketersediaan tutor. Sistem secara atomik mengunci seluruh *N* slot mingguan berurutan ke depan (otomatis melompati tanggal `TutorBlackoutDate` ke minggu berikutnya agar anak tetap mendapat *N* sesi penuh) selama `PENDING_PAYMENT`, lalu mengonversinya menjadi `ClassSession` berstatus `SCHEDULED` saat `Invoice -> PAID`.
3. **Mesin Anti-Bentrok Jadwal (*Conflict Engine*):**
   - Sistem menolak pembuatan jadwal kelas grup atau booking privat yang bertabrakan waktunya untuk **tutor yang sama** (dicek dalam transaksi database untuk mencegah *race condition* booking bersamaan).
   - Sistem juga menolak booking jika **anak yang sama** sudah memiliki sesi aktif/terkunci pada rentang waktu yang tumpang tindih.

### 6.3 Booking, Trial & Enrollment Lifecycle
- **Status Pendaftaran (`EnrollmentStatus`):**
  - `PENDING_PAYMENT`: Kursi kelas grup atau *N* slot privat dikunci sementara hingga `invoice.expiresAt`.
  - `ACTIVE`: Aktif berjalan setelah invoice lunas (atau langsung `ACTIVE` jika booking adalah **Trial Gratis** dengan `price = 0`).
  - `COMPLETED`: Seluruh `totalSessions` dalam paket/trial telah terpenuhi.
  - `CANCELLED`: Dibatalkan oleh orang tua sebelum pembayaran, oleh penyedia les, atau akibat refund.
  - `EXPIRED`: Melewati batas waktu bayar tanpa pelunasan; kursi/slot otomatis dilepas kembali.
- **Aturan Kedaluwarsa Invoice & Kunci Kursi *(our call)*:**
  - `UNPAID` (online / belum memilih jalur manual): kedaluwarsa otomatis dalam **24 jam** menggunakan kombinasi **pemeriksaan malas (*lazy expiry check*)** saat endpoint ketersediaan/booking/invoice diakses + sweep periodik ringan di backend.
  - `AWAITING_VERIFICATION` via `MANUAL_TRANSFER` (bukti sudah diunggah): timer 24 jam dijeda dan berubah menjadi tenggat verifikasi penyedia les **48 jam**. Jika penyedia les menolak bukti transfer, status kembali ke `UNPAID` dengan **jendela tenggang baru +24 jam** agar orang tua dapat mengunggah ulang.
  - `AWAITING_VERIFICATION` via `CASH_ON_SITE`: `expiresAt` disetel ke **waktu mulai sesi pertama yang dibooking** (maksimal 7 hari ke depan) agar orang tua yang booking untuk minggu depan tidak otomatis dibatalkan di jam ke-24, namun tetap mencegah penahanan kursi tanpa batas waktu.
- **Aturan Sesi Trial *(our call)*:** Maksimal 1x sesi trial per kombinasi `(childId, programId)` untuk mencegah penyalahgunaan trial berulang. Setelah sesi trial selesai, orang tua melihat tombol pintas **"Lanjut Daftar Paket Penuh"** pada program tersebut.

### 6.4 Hybrid Payment System, Sandbox Simulator & Financial Ledger
- **Status Invoice (`InvoiceStatus`):**
  - `UNPAID`: Baru terbit, menunggu pemilihan/eksekusi pembayaran.
  - `AWAITING_VERIFICATION`: Orang tua memilih `MANUAL_TRANSFER` dan sudah mengunggah bukti transfer, atau memilih `CASH_ON_SITE` dan menunggu konfirmasi penerimaan uang oleh penyedia les.
  - `PAID`: Pembayaran terkonfirmasi (via webhook gateway atau konfirmasi penyedia les).
  - `EXPIRED`: Lewat batas waktu bayar.
  - `CANCELLED`: Dibatalkan.
  - `REFUNDED`: Dana dikembalikan penuh (sesuai kebijakan refund di bawah).
- **Metode Pembayaran yang Didukung:**
  - **Jalur Online Cashless (via `PaymentGatewayAdapter`):**
    - Virtual Account: `VA_BCA`, `VA_BRI`, `VA_BNI`, `VA_MANDIRI`
    - `QRIS` (menghasilkan payload QR dinamis yang dirender menjadi gambar QR di checkout)
    - E-Wallet: `EWALLET_GOPAY`, `EWALLET_DANA`, `EWALLET_OVO`, `EWALLET_SHOPEEPAY`
  - **Jalur Ramah Lokal (Offline/Manual):**
    - `MANUAL_TRANSFER`: Menampilkan rekening bank penyedia les + nominal eksak; orang tua unggah gambar bukti transfer → penyedia les memverifikasi (`APPROVE` → `PAID`, atau `REJECT` dengan alasan → kembali `UNPAID` dengan jendela +24 jam).
    - `CASH_ON_SITE`: Orang tua memilih bayar tunai di lokasi les → penyedia les menandai lunas saat uang diterima secara fisik.
- **Arsitektur Payment Adapter & Sandbox Simulator:**
  - Interface `PaymentGatewayAdapter` memisahkan kontrak `createCharge`, `getStatus`, `refund`, dan `verifyWebhookSignature`.
  - Implementasi default untuk development adalah **`SandboxPaymentAdapter`** (terpilih lewat env `PAYMENT_GATEWAY=sandbox`), dengan struktur folder siap menambah `MidtransAdapter` / `XenditAdapter` tanpa mengubah service bisnis.
  - Pada halaman checkout di mode sandbox, tampil panel khusus **"Simulasi Pembayaran (Mode Sandbox)"** dengan tombol **Simulasikan Bayar Berhasil**, **Simulasikan Gagal**, dan **Simulasikan Kedaluwarsa**. Menekan tombol tersebut memanggil endpoint simulator yang menandatangani payload dengan `HMAC-SHA256` (`X-Terakoya-Signature`) dan memprosesnya melalui alur **webhook nyata** (`/api/v1/webhooks/payments/sandbox`).
  - **Idempotensi & Atomisitas:** Setiap webhook dicatat dengan `externalEventId` unik; pemanggilan ulang dengan event yang sama tidak akan memproses ulang atau menggandakan saldo. Perubahan `Invoice -> PAID`, `Enrollment -> ACTIVE`, konversi reservasi slot menjadi `ClassSession`, pembuatan `Receipt`, dan pencatatan `LedgerEntry` dijalankan dalam **satu transaksi database atomik**.
- **Biaya Layanan, Kelayakan Pencairan, Ledger & Refund:**
  - **Kelayakan Pembayaran & Payout untuk Penyedia Belum Terverifikasi:** Penyedia les berstatus `UNVERIFIED` / `PENDING_VERIFICATION` **tetap boleh menerima pembayaran online cashless** sejak hari pertama agar onboarding tidak terhambat, **tetapi pengajuan Tarik Dana (`PayoutRequest`) dikunci ketat** hingga `verificationStatus === VERIFIED` disetujui oleh `PLATFORM_ADMIN`.
  - **Biaya Layanan & Ledger *(our call)*:** Biaya layanan platform dapat diatur Admin (default **5%** dari biaya les untuk pembayaran jalur **online cashless**, **0%** untuk jalur **manual/tunai**). Setiap pembayaran online berstatus `PAID` mencatat dua entri ledger: `NET_PROVIDER_CREDIT` (95% masuk ke `availableBalance` penyedia les) dan `PLATFORM_FEE` (5% pendapatan platform).
  - **Pencairan Dana (*Payout*):** Pemilik les terverifikasi dapat mengajukan `PayoutRequest` hingga sebesar `availableBalance` ke rekening terdaftar (saldo berpindah ke `pendingPayout` saat diajukan). Admin Platform memproses pencairan dengan menginput nomor referensi transfer (`COMPLETED`) atau menolak (`REJECTED` → saldo kembali ke `availableBalance`).
  - **Kebijakan Refund & Pembalikan Ledger *(our call)*:** Pada Fase 1, refund online mendukung **full refund** untuk pendaftaran yang belum menjalankan sesi belajar (`consumedSessions === 0`) dan hanya dapat dieksekusi oleh `PLATFORM_ADMIN` melalui `PaymentGatewayAdapter.refund()` (termasuk pada mode sandbox). Refund membalik penuh `NET_PROVIDER_CREDIT` dan `PLATFORM_FEE` lewat entri kompensasi (`REFUND_DEBIT_PROVIDER`, `REFUND_REVERSAL_FEE`), mengubah `Enrollment -> CANCELLED`, dan melepas seluruh sesi mendatang. Bila saldo tersedia penyedia kurang karena pencairan sebelumnya, debit kompensasi tetap tercatat sebagai saldo negatif yang otomatis terpotong dari pemasukan online berikutnya sebelum payout baru diizinkan. Refund pembayaran tunai/manual dicatat untuk pembukuan oleh `PROVIDER_OWNER` atau `PLATFORM_ADMIN`.
  - **Kuitansi Digital:** Setiap invoice berstatus `PAID` otomatis menerbitkan `Receipt` bernomor unik (`TRK-RCP-YYYYMMDD-XXXX`) dengan tampilan siap cetak (*print-friendly*).

### 6.5 Parent Monitoring, Session Lifecycle & Rescheduling
- **Sesi Pertemuan (`ClassSession`):**
  - Status sesi: `SCHEDULED`, `COMPLETED`, `CANCELLED`, `RESCHEDULED`.
  - **Aturan Sesi Batal & Pengganti *(our call)*:** Jika tutor/penyedia membatalkan suatu sesi (`CANCELLED`), sesi tersebut **tidak memotong jatah `totalSessions`** murid. Untuk kelas grup, jadwal bergulir otomatis memajukan sesi berikutnya agar anak tetap mendapat *N* sesi penuh; untuk kelas privat, slot pengganti (*makeup*) dijadwalkan ulang pada slot kosong tutor.
  - **Aturan Reschedule *(our call)*:**
    - **Kelas Grup:** Tutor/pemilik dapat menjadwal ulang sesi. Jika ada anak yang jadwalnya bentrok pada waktu baru, mesin konflik menampilkan **peringatan non-blokir** (agar 1 konflik tidak menyandera seluruh kelas), mengirim notifikasi ke orang tua terkait, dan menandai anak tersebut `EXCUSED` tanpa memotong jatah sesi berbayarnya.
    - **Privat 1-on-1:** Orang tua dapat melakukan *reschedule* satuan maksimal **H-12 jam sebelum sesi dimulai** ke slot kosong lain milik tutor yang sama (dengan validasi anti-bentrok); tutor/pemilik dapat menjadwal ulang kapan saja dengan notifikasi otomatis ke orang tua.
- **Alur Laporan Cepat Tutor (< 60 detik):**
  - Pada halaman **Jadwal Mengajar**, tutor memilih sesi hari ini lalu mengisi:
    1. **Ringkasan Materi Sesi** (topik yang dipelajari hari ini + catatan umum kelas).
    2. **Absensi & Evaluasi per Anak** (`SessionAttendanceReport`): status kehadiran (`PRESENT`, `LATE`, `EXCUSED`, `ABSENT`), skor pemahaman (`1`–`5`), PR/latihan lanjutan (opsional), dan catatan personal untuk orang tua.
  - Saat disimpan & diselesaikan, status sesi menjadi `COMPLETED`, dan seluruh orang tua terkait langsung menerima **notifikasi dalam aplikasi**.
- **Dashboard & Linimasa Pantau Anak (Orang Tua):**
  - Orang tua dapat berpindah antar anak (*child switcher*) dan melihat:
    - **Jadwal Terdekat:** kelas hari ini & minggu ini beserta lokasi/tutor.
    - **Ringkasan Performa:** persentase kehadiran, total pertemuan selesai, rata-rata skor pemahaman per mata pelajaran.
    - **Linimasa Belajar (*Learning Timeline*):** feed kronologis setiap sesi lengkap dengan badge kehadiran, materi yang diajarkan, rating pemahaman, PR yang perlu didampingi di rumah, dan catatan tutor (bisa difilter per anak/program/bulan).

### 6.6 Verified Reviews & Notifications
- **Ulasan Terverifikasi:** Hanya `PARENT` yang memiliki minimal 1 pendaftaran berstatus `ACTIVE` atau `COMPLETED` pada suatu penyedia les yang dapat mengirim ulasan (rating 1–5 + komentar, 1 ulasan per orang tua per penyedia les, dapat diperbarui). Rating rata-rata dan jumlah ulasan penyedia les diperbarui otomatis.
- **Notifikasi Dalam Aplikasi (`Notification`):** Daftar notifikasi per pengguna dengan status baca (*unread count badge*) untuk peristiwa penting: invoice baru/hampir kedaluwarsa, pembayaran dikonfirmasi/ditolak, booking aktif, laporan belajar anak baru masuk, status verifikasi penyedia les, dan status pencairan dana.

---

## 7. Technical Architecture (Phase 1 Monorepo)

```text
terakoya/
├── apps/
│   ├── api/                 # Backend REST API (Node.js + TypeScript + Prisma + SQLite)
│   └── web/                 # Responsive Web App (Next.js App Router + TypeScript + Tailwind CSS)
├── packages/
│   └── shared/              # Shared TypeScript DTOs, Zod schemas, enums, formatters (IDR/tanggal)
├── docs/
│   └── superpowers/specs/   # Design documents & implementation plans
└── package.json             # npm workspaces root
```

### API Contract Conventions (Phase 2 Flutter Compatibility)
- **Base Path:** `/api/v1`
- **Auth:** `Authorization: Bearer <accessToken>` (JWT masa hidup singkat, misal 15–30 menit) + endpoint `/api/v1/auth/refresh` menggunakan refresh token yang tersimpan aman (dan di web dapat dibungkus dengan cookie `HttpOnly` atau session handler rapi tanpa memaksa klien mobile memakai cookie).
- **Standard Envelope:**
  - Sukses: `{ "success": true, "data": ..., "meta": { "page": 1, "limit": 20, "total": 42 } }`
  - Error: `{ "success": false, "error": { "code": "SCHEDULE_CONFLICT", "message": "...", "details": [...] } }`
- **Dokumentasi Kontrak:** Endpoint spesifikasi OpenAPI/JSON atau dokumen kontrak API lengkap dihasilkan dan dijaga sinkron untuk konsumsi tim/Fase 2 Flutter.

### Visual Identity & UX Direction (Terakoya)
- **Logo:** Mark vektor SVG orisinal bertema *Terakoya* — menyatukan garis minimalis **atap rumah belajar Jepang** dengan **lembaran buku terbuka**, dipadukan tipografi bersih **Terakoya**.
- **Palet Warna:** Hangat, berwibawa, dan menenangkan (jauh dari template SaaS ungu/biru generik):
  - Latar utama: *Washi Cream* (`#FAF7F2`) & permukaan putih hangat (`#FFFFFF`) / pasir lembut (`#F2ECE1`).
  - Tinta utama: *Sumi Indigo* (`#1B2A4A`) untuk judul & kontras kuat.
  - Aksen utama: *Terracotta / Vermilion* (`#C84B31`) untuk CTA & sorotan hangat.
  - Status kepercayaan/hadir: *Matcha / Bamboo Green* (`#2D6A4F`) untuk lencana Terverifikasi, status Lunas, dan Hadir.
- **Tata Letak Responsif:**
  - **Publik, Orang Tua & Tutor:** Mobile-first dengan navigasi bawah (*bottom nav*) yang nyaman di layar HP dan navigasi atas rapi di desktop.
  - **Pemilik Penyedia Les & Admin Platform:** Layout sidebar workspace responsif (collapsible drawer di HP, sidebar penuh di desktop) dengan kepadatan informasi yang jelas untuk jadwal, pendaftaran, dan keuangan.

---

## 8. Decisions Made vs. Left to the Builder

### Decided with User
- Nama produk: **Terakoya** (konsep rumah belajar komunitas Jepang).
- Misi inti: memberdayakan penyedia les lokal/non-guru sekolah dalam pemasaran & kredibilitas sekaligus memberi pemantauan anak yang transparan bagi orang tua.
- Ekosistem penuh (Hybrid Discovery + Operasional + Pemantauan) dengan 4 peran (`PARENT`, `PROVIDER_OWNER`, `TUTOR`, `PLATFORM_ADMIN`).
- Model kelas ganda: **Kelas Grup Rutin (*Rolling Enrollment* — gabung kapan saja)** + **Sesi Privat 1-on-1 (jadwal rutin mingguan otomatis *N* minggu + reschedule satuan)** + opsi **Trial**.
- Pembayaran hybrid: **Cashless (VA, QRIS, E-Wallet)** via Payment Adapter + **Sandbox Simulator** (siap disambung Midtrans/Xendit nanti) **dan** jalur lokal (**Transfer Manual + Tunai di Tempat**).
- Keamanan penyedia belum terverifikasi: penyedia `UNVERIFIED` boleh langsung menerima pembayaran online sejak hari pertama, tetapi **pencairan dana (*payout*) terkunci** hingga `VERIFIED` oleh Admin.
- Pendekatan arsitektur: **Pendekatan 1 (API-First Bertahap)** — Fase 1 Backend REST API + Web App utuh, Fase 2 Flutter Mobile App di proyek terpisah.

### Our Calls (Disusun untuk Kelengkapan — Silakan Koreksi Saat Review)
- Pemilik penyedia les otomatis merangkap profil tutor internal agar pengajar solo tidak perlu 2 akun.
- Penyedia les baru bisa langsung tampil dengan label belum terverifikasi sambil menunggu persetujuan Admin untuk lencana **Terverifikasi** (agar tidak mandek di hari pertama).
- Trial kelas grup memilih 1 tanggal sesi mendatang dan hanya memakai 1 kursi di tanggal tersebut (maksimal 1x trial per anak per program); program privat memakai pilihan tier paket (1x / 4x / 8x) di dalam satu program.
- Aturan kedaluwarsa invoice: `UNPAID` 24 jam; `MANUAL_TRANSFER` dijeda dengan tenggat verifikasi 48 jam (+24 jam tenggang jika bukti ditolak); `CASH_ON_SITE` berlaku hingga sesi pertama dimulai (maks. 7 hari).
- Sesi yang dibatalkan tutor tidak memotong jatah *N* sesi berbayar murid; reschedule kelas grup memberi peringatan non-blokir + status `EXCUSED` bagi anak yang bentrok; orang tua bisa reschedule sesi privat maksimal H-12 jam.
- Biaya layanan platform default **5%** pada jalur online cashless (bisa diubah Admin) dan **0%** pada jalur tunai/transfer manual; refund online penuh (sebelum sesi pertama berjalan) dieksekusi Admin lewat `PaymentGatewayAdapter.refund()` dengan pembalikan penuh ledger & fee.
- Bahasa antarmuka & data awal menggunakan **Bahasa Indonesia**.
- Database lokal menggunakan **SQLite via Prisma** (skema siap PostgreSQL) karena Docker tidak terpasang di mesin lokal.

### Left to the Builder
- Pemilihan framework HTTP Node.js di `apps/api` (Express vs Fastify) dan struktur modul internalnya.
- Desain detail indeks database, pola migrasi Prisma, dan konfigurasi environment variables.
- Pilihan pustaka test (misal Vitest + Supertest + Testing Library) dan struktur test suite TDD.
- Desain detail komponen UI, animasi mikro, dan aset ilustrasi/SVG logo mengikuti prinsip aksesibilitas & anti-slop.
- Detail isi *seed data* realistis Indonesia selama mencakup seluruh 4 peran, kelas grup & privat, pembayaran online & manual, sesi selesai beserta laporan anak, dan verifikasi tertunda.
