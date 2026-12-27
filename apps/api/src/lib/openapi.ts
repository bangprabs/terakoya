const bearer = [{ bearerAuth: [] }];

function jsonResponse(description: string, dataSchema?: Record<string, unknown>) {
  return {
    description,
    content: {
      "application/json": {
        schema: {
          type: "object",
          required: ["success", "data"],
          properties: {
            success: { type: "boolean", enum: [true] },
            data: dataSchema ?? { type: "object", additionalProperties: true },
            meta: { $ref: "#/components/schemas/PaginationMeta" },
          },
        },
      },
    },
  };
}

const errResponses = {
  "400": {
    description: "Validasi gagal",
    content: {
      "application/json": {
        schema: { $ref: "#/components/schemas/ApiFailure" },
      },
    },
  },
  "401": {
    description: "Belum terautentikasi",
    content: {
      "application/json": {
        schema: { $ref: "#/components/schemas/ApiFailure" },
      },
    },
  },
  "403": {
    description: "Akses ditolak",
    content: {
      "application/json": {
        schema: { $ref: "#/components/schemas/ApiFailure" },
      },
    },
  },
  "404": {
    description: "Data tidak ditemukan",
    content: {
      "application/json": {
        schema: { $ref: "#/components/schemas/ApiFailure" },
      },
    },
  },
};

export const openApiDocument = {
  openapi: "3.0.3",
  info: {
    title: "Terakoya REST API",
    version: "1.0.0",
    description:
      "API terpusat Terakoya Phase 1 (siap konsumsi Web App dan Flutter Phase 2). Semua endpoint mengembalikan amplop standar `{ success, data, meta? }` atau `{ success: false, error: { code, message, details? } }`.",
  },
  servers: [
    {
      url: "http://localhost:4000",
      description: "Server lokal development",
    },
  ],
  tags: [
    { name: "Health" },
    { name: "Auth" },
    { name: "Children" },
    { name: "Discovery" },
    { name: "Provider" },
    { name: "Scheduling" },
    { name: "Bookings" },
    { name: "Payments" },
    { name: "Sessions" },
    { name: "Monitoring" },
    { name: "Reviews" },
    { name: "Notifications" },
    { name: "Admin" },
  ],
  components: {
    securitySchemes: {
      bearerAuth: {
        type: "http",
        scheme: "bearer",
        bearerFormat: "JWT",
        description: "Token akses JWT dari /api/v1/auth/login atau /api/v1/auth/register",
      },
    },
    schemas: {
      PaginationMeta: {
        type: "object",
        properties: {
          page: { type: "integer", example: 1 },
          limit: { type: "integer", example: 20 },
          total: { type: "integer", example: 42 },
        },
      },
      ApiFailure: {
        type: "object",
        required: ["success", "error"],
        properties: {
          success: { type: "boolean", enum: [false] },
          error: {
            type: "object",
            required: ["code", "message"],
            properties: {
              code: { type: "string", example: "VALIDATION_ERROR" },
              message: { type: "string" },
              details: { nullable: true },
            },
          },
        },
      },
      AuthUser: {
        type: "object",
        properties: {
          id: { type: "string" },
          email: { type: "string", format: "email" },
          name: { type: "string" },
          role: {
            type: "string",
            enum: ["PARENT", "PROVIDER_OWNER", "TUTOR", "PLATFORM_ADMIN"],
          },
          providerId: { type: "string", nullable: true },
          tutorId: { type: "string", nullable: true },
        },
      },
      Child: {
        type: "object",
        properties: {
          id: { type: "string" },
          parentId: { type: "string" },
          fullName: { type: "string" },
          birthDate: { type: "string", nullable: true },
          level: {
            type: "string",
            enum: ["PAUD_TK", "SD", "SMP", "SMA", "UMUM"],
          },
          schoolName: { type: "string", nullable: true },
          notes: { type: "string", nullable: true },
        },
      },
      Review: {
        type: "object",
        properties: {
          id: { type: "string" },
          providerId: { type: "string" },
          rating: { type: "integer", minimum: 1, maximum: 5 },
          comment: { type: "string", nullable: true },
          isHidden: { type: "boolean" },
          createdAt: { type: "string", format: "date-time" },
          updatedAt: { type: "string", format: "date-time" },
        },
      },
      Notification: {
        type: "object",
        properties: {
          id: { type: "string" },
          userId: { type: "string" },
          type: { type: "string" },
          title: { type: "string" },
          body: { type: "string" },
          link: { type: "string", nullable: true },
          isRead: { type: "boolean" },
          readAt: { type: "string", format: "date-time", nullable: true },
          createdAt: { type: "string", format: "date-time" },
        },
      },
    },
  },
  paths: {
    "/api/v1/health": {
      get: {
        tags: ["Health"],
        summary: "Cek kesehatan API dan koneksi database",
        responses: { "200": jsonResponse("API siap") },
      },
    },
    "/api/v1/openapi.json": {
      get: {
        tags: ["Health"],
        summary: "Spesifikasi OpenAPI 3.0.3 Terakoya",
        responses: { "200": { description: "Dokumen OpenAPI JSON" } },
      },
    },
    "/api/v1/auth/register": {
      post: {
        tags: ["Auth"],
        summary: "Daftar akun Orang Tua atau Pemilik Penyedia Les",
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["fullName", "email", "password", "role"],
                properties: {
                  fullName: { type: "string" },
                  email: { type: "string", format: "email" },
                  password: { type: "string", minLength: 8 },
                  phone: { type: "string" },
                  role: { type: "string", enum: ["PARENT", "PROVIDER_OWNER"] },
                  providerName: { type: "string" },
                  city: { type: "string" },
                  district: { type: "string" },
                },
              },
            },
          },
        },
        responses: { "201": jsonResponse("Akun terdaftar"), ...errResponses },
      },
    },
    "/api/v1/auth/login": {
      post: {
        tags: ["Auth"],
        summary: "Masuk dengan email dan kata sandi",
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["email", "password"],
                properties: {
                  email: { type: "string", format: "email" },
                  password: { type: "string" },
                },
              },
            },
          },
        },
        responses: { "200": jsonResponse("Berhasil masuk"), ...errResponses },
      },
    },
    "/api/v1/auth/refresh": {
      post: {
        tags: ["Auth"],
        summary: "Rotasi refresh token untuk memperoleh accessToken baru",
        responses: { "200": jsonResponse("Token diperbarui"), ...errResponses },
      },
    },
    "/api/v1/auth/logout": {
      post: {
        tags: ["Auth"],
        summary: "Cabut refresh token saat keluar",
        responses: { "200": jsonResponse("Berhasil keluar") },
      },
    },
    "/api/v1/auth/me": {
      get: {
        tags: ["Auth"],
        summary: "Profil akun aktif beserta konteks penyedia/tutor",
        security: bearer,
        responses: {
          "200": jsonResponse("Data akun", {
            $ref: "#/components/schemas/AuthUser",
          }),
          ...errResponses,
        },
      },
    },
    "/api/v1/children": {
      get: {
        tags: ["Children"],
        summary: "Daftar anak milik orang tua",
        security: bearer,
        responses: {
          "200": jsonResponse("Daftar anak", {
            type: "array",
            items: { $ref: "#/components/schemas/Child" },
          }),
          ...errResponses,
        },
      },
      post: {
        tags: ["Children"],
        summary: "Tambah data anak",
        security: bearer,
        responses: { "201": jsonResponse("Anak dibuat"), ...errResponses },
      },
    },
    "/api/v1/children/{id}": {
      patch: {
        tags: ["Children"],
        summary: "Perbarui data anak",
        security: bearer,
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
        responses: { "200": jsonResponse("Anak diperbarui"), ...errResponses },
      },
      delete: {
        tags: ["Children"],
        summary: "Hapus data anak",
        security: bearer,
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
        responses: { "200": jsonResponse("Anak dihapus"), ...errResponses },
      },
    },
    "/api/v1/children/{id}/monitoring": {
      get: {
        tags: ["Monitoring"],
        summary: "Dashboard dan linimasa belajar anak (Orang Tua pemilik atau Admin)",
        security: bearer,
        parameters: [
          { name: "id", in: "path", required: true, schema: { type: "string" } },
          { name: "programId", in: "query", schema: { type: "string" } },
          { name: "month", in: "query", schema: { type: "string", pattern: "^\\d{4}-\\d{2}$" } },
        ],
        responses: { "200": jsonResponse("Data pemantauan anak"), ...errResponses },
      },
    },
    "/api/v1/subjects": {
      get: {
        tags: ["Discovery"],
        summary: "Daftar mata pelajaran aktif",
        responses: { "200": jsonResponse("Daftar mapel") },
      },
    },
    "/api/v1/discovery/providers": {
      get: {
        tags: ["Discovery"],
        summary: "Cari & filter penyedia les lokal",
        parameters: [
          { name: "q", in: "query", schema: { type: "string" } },
          { name: "city", in: "query", schema: { type: "string" } },
          { name: "district", in: "query", schema: { type: "string" } },
          { name: "subjectId", in: "query", schema: { type: "string" } },
          { name: "level", in: "query", schema: { type: "string" } },
          { name: "type", in: "query", schema: { type: "string", enum: ["GROUP", "PRIVATE"] } },
          { name: "minPrice", in: "query", schema: { type: "integer" } },
          { name: "maxPrice", in: "query", schema: { type: "integer" } },
          { name: "verifiedOnly", in: "query", schema: { type: "boolean" } },
          { name: "sort", in: "query", schema: { type: "string" } },
        ],
        responses: { "200": jsonResponse("Daftar penyedia les") },
      },
    },
    "/api/v1/public/providers/{slug}": {
      get: {
        tags: ["Discovery"],
        summary: "Halaman publik penyedia les siap-share",
        parameters: [{ name: "slug", in: "path", required: true, schema: { type: "string" } }],
        responses: { "200": jsonResponse("Detail publik penyedia"), ...errResponses },
      },
    },
    "/api/v1/public/programs/{id}/sessions": {
      get: {
        tags: ["Scheduling"],
        summary: "Daftar sesi kelas grup mendatang beserta sisa kursi",
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
        responses: { "200": jsonResponse("Sesi grup tersedia"), ...errResponses },
      },
    },
    "/api/v1/public/programs/{id}/private-slots": {
      get: {
        tags: ["Scheduling"],
        summary: "Slot waktu tersedia untuk program privat",
        parameters: [
          { name: "id", in: "path", required: true, schema: { type: "string" } },
          { name: "from", in: "query", required: true, schema: { type: "string" } },
          { name: "to", in: "query", required: true, schema: { type: "string" } },
        ],
        responses: { "200": jsonResponse("Slot privat tersedia"), ...errResponses },
      },
    },
    "/api/v1/provider/profile": {
      get: {
        tags: ["Provider"],
        summary: "Profil penyedia les milik owner",
        security: bearer,
        responses: { "200": jsonResponse("Profil penyedia"), ...errResponses },
      },
      patch: {
        tags: ["Provider"],
        summary: "Perbarui profil & publikasi penyedia les",
        security: bearer,
        responses: { "200": jsonResponse("Profil diperbarui"), ...errResponses },
      },
    },
    "/api/v1/provider/photos": {
      post: {
        tags: ["Provider"],
        summary: "Unggah foto ruang belajar",
        security: bearer,
        responses: { "201": jsonResponse("Foto tersimpan"), ...errResponses },
      },
    },
    "/api/v1/provider/verification-documents": {
      post: {
        tags: ["Provider"],
        summary: "Unggah dokumen verifikasi kredensial",
        security: bearer,
        responses: { "201": jsonResponse("Dokumen tersimpan"), ...errResponses },
      },
    },
    "/api/v1/verification-documents/{docId}/file": {
      get: {
        tags: ["Provider"],
        summary: "Unduh dokumen verifikasi terproteksi",
        security: bearer,
        parameters: [{ name: "docId", in: "path", required: true, schema: { type: "string" } }],
        responses: { "200": { description: "Stream file dokumen" }, ...errResponses },
      },
    },
    "/api/v1/provider/tutors": {
      get: {
        tags: ["Provider"],
        summary: "Daftar tutor penyedia les",
        security: bearer,
        responses: { "200": jsonResponse("Daftar tutor"), ...errResponses },
      },
      post: {
        tags: ["Provider"],
        summary: "Tambah tutor baru",
        security: bearer,
        responses: { "201": jsonResponse("Tutor dibuat"), ...errResponses },
      },
    },
    "/api/v1/provider/tutors/{tutorId}": {
      patch: {
        tags: ["Provider"],
        summary: "Perbarui data atau status tutor",
        security: bearer,
        parameters: [{ name: "tutorId", in: "path", required: true, schema: { type: "string" } }],
        responses: { "200": jsonResponse("Tutor diperbarui"), ...errResponses },
      },
    },
    "/api/v1/provider/programs": {
      get: {
        tags: ["Provider"],
        summary: "Daftar program milik penyedia les",
        security: bearer,
        responses: { "200": jsonResponse("Daftar program"), ...errResponses },
      },
      post: {
        tags: ["Provider"],
        summary: "Buat program kelas grup atau privat",
        security: bearer,
        responses: { "201": jsonResponse("Program dibuat"), ...errResponses },
      },
    },
    "/api/v1/provider/programs/{id}": {
      patch: {
        tags: ["Provider"],
        summary: "Perbarui program",
        security: bearer,
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
        responses: { "200": jsonResponse("Program diperbarui"), ...errResponses },
      },
      delete: {
        tags: ["Provider"],
        summary: "Nonaktifkan/hapus program",
        security: bearer,
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
        responses: { "200": jsonResponse("Program dihapus"), ...errResponses },
      },
    },
    "/api/v1/tutors/{tutorId}/availability": {
      get: {
        tags: ["Scheduling"],
        summary: "Ketersediaan mingguan tutor",
        security: bearer,
        parameters: [{ name: "tutorId", in: "path", required: true, schema: { type: "string" } }],
        responses: { "200": jsonResponse("Daftar ketersediaan"), ...errResponses },
      },
      put: {
        tags: ["Scheduling"],
        summary: "Simpan ketersediaan mingguan tutor",
        security: bearer,
        parameters: [{ name: "tutorId", in: "path", required: true, schema: { type: "string" } }],
        responses: { "200": jsonResponse("Ketersediaan diperbarui"), ...errResponses },
      },
    },
    "/api/v1/tutors/{tutorId}/blackouts": {
      get: {
        tags: ["Scheduling"],
        summary: "Daftar tanggal libur tutor",
        security: bearer,
        parameters: [{ name: "tutorId", in: "path", required: true, schema: { type: "string" } }],
        responses: { "200": jsonResponse("Daftar tanggal libur"), ...errResponses },
      },
      post: {
        tags: ["Scheduling"],
        summary: "Tambah tanggal libur tutor",
        security: bearer,
        parameters: [{ name: "tutorId", in: "path", required: true, schema: { type: "string" } }],
        responses: { "201": jsonResponse("Tanggal libur ditambah"), ...errResponses },
      },
    },
    "/api/v1/tutors/{tutorId}/blackouts/{blackoutId}": {
      delete: {
        tags: ["Scheduling"],
        summary: "Hapus tanggal libur tutor",
        security: bearer,
        parameters: [
          { name: "tutorId", in: "path", required: true, schema: { type: "string" } },
          { name: "blackoutId", in: "path", required: true, schema: { type: "string" } },
        ],
        responses: { "200": jsonResponse("Tanggal libur dihapus"), ...errResponses },
      },
    },
    "/api/v1/bookings/group": {
      post: {
        tags: ["Bookings"],
        summary: "Booking kelas grup bergulir atau trial",
        security: bearer,
        responses: { "201": jsonResponse("Booking grup dibuat"), ...errResponses },
      },
    },
    "/api/v1/bookings/private": {
      post: {
        tags: ["Bookings"],
        summary: "Booking paket privat 1-on-1 atau trial",
        security: bearer,
        responses: { "201": jsonResponse("Booking privat dibuat"), ...errResponses },
      },
    },
    "/api/v1/enrollments": {
      get: {
        tags: ["Bookings"],
        summary: "Daftar pendaftaran sesuai peran",
        security: bearer,
        responses: { "200": jsonResponse("Daftar pendaftaran"), ...errResponses },
      },
    },
    "/api/v1/enrollments/{id}/renew": {
      post: {
        tags: ["Bookings"],
        summary: "Perpanjang paket pendaftaran",
        security: bearer,
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
        responses: { "201": jsonResponse("Perpanjangan dibuat"), ...errResponses },
      },
    },
    "/api/v1/enrollments/{id}/cancel": {
      post: {
        tags: ["Bookings"],
        summary: "Batalkan pendaftaran",
        security: bearer,
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
        responses: { "200": jsonResponse("Pendaftaran dibatalkan"), ...errResponses },
      },
    },
    "/api/v1/invoices": {
      get: {
        tags: ["Payments"],
        summary: "Daftar tagihan",
        security: bearer,
        responses: { "200": jsonResponse("Daftar tagihan"), ...errResponses },
      },
    },
    "/api/v1/invoices/{id}": {
      get: {
        tags: ["Payments"],
        summary: "Detail tagihan & kuitansi",
        security: bearer,
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
        responses: { "200": jsonResponse("Detail tagihan"), ...errResponses },
      },
    },
    "/api/v1/invoices/{id}/pay": {
      post: {
        tags: ["Payments"],
        summary: "Pilih metode pembayaran (VA, QRIS, E-Wallet, Transfer Manual, Tunai)",
        security: bearer,
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
        responses: { "200": jsonResponse("Instruksi pembayaran dibuat"), ...errResponses },
      },
    },
    "/api/v1/invoices/{id}/transfer-proof": {
      get: {
        tags: ["Payments"],
        summary: "Unduh bukti transfer manual terproteksi",
        security: bearer,
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
        responses: { "200": { description: "Stream bukti transfer" }, ...errResponses },
      },
    },
    "/api/v1/invoices/{id}/sandbox-simulate": {
      post: {
        tags: ["Payments"],
        summary: "Simulasikan hasil pembayaran sandbox (PAID/FAILED/EXPIRED)",
        security: bearer,
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
        responses: { "200": jsonResponse("Simulasi diproses"), ...errResponses },
      },
    },
    "/api/v1/webhooks/payments/{provider}": {
      post: {
        tags: ["Payments"],
        summary: "Webhook pembayaran bertanda tangan HMAC-SHA256",
        parameters: [{ name: "provider", in: "path", required: true, schema: { type: "string" } }],
        responses: { "200": jsonResponse("Webhook diterima"), ...errResponses },
      },
    },
    "/api/v1/provider/invoices/{id}/verify-manual": {
      post: {
        tags: ["Payments"],
        summary: "Verifikasi atau tolak bukti transfer manual",
        security: bearer,
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
        responses: { "200": jsonResponse("Keputusan tersimpan"), ...errResponses },
      },
    },
    "/api/v1/provider/invoices/{id}/confirm-cash": {
      post: {
        tags: ["Payments"],
        summary: "Konfirmasi penerimaan pembayaran tunai di tempat",
        security: bearer,
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
        responses: { "200": jsonResponse("Pembayaran tunai dikonfirmasi"), ...errResponses },
      },
    },
    "/api/v1/provider/finance/summary": {
      get: {
        tags: ["Payments"],
        summary: "Ringkasan saldo, ledger, dan riwayat payout penyedia les",
        security: bearer,
        responses: { "200": jsonResponse("Ringkasan keuangan"), ...errResponses },
      },
    },
    "/api/v1/provider/finance/payouts": {
      post: {
        tags: ["Payments"],
        summary: "Ajukan penarikan dana (khusus penyedia terverifikasi)",
        security: bearer,
        responses: { "201": jsonResponse("Pengajuan payout dibuat"), ...errResponses },
      },
    },
    "/api/v1/tutor/sessions": {
      get: {
        tags: ["Sessions"],
        summary: "Jadwal mengajar tutor beserta roster siswa siap lapor",
        security: bearer,
        parameters: [
          { name: "scope", in: "query", schema: { type: "string", enum: ["mine", "provider"] } },
          { name: "from", in: "query", schema: { type: "string" } },
          { name: "to", in: "query", schema: { type: "string" } },
          { name: "status", in: "query", schema: { type: "string" } },
        ],
        responses: { "200": jsonResponse("Daftar sesi beserta roster"), ...errResponses },
      },
    },
    "/api/v1/sessions/{id}/report": {
      post: {
        tags: ["Sessions"],
        summary: "Simpan atau perbarui laporan belajar & absensi per sesi",
        security: bearer,
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
        responses: { "200": jsonResponse("Laporan sesi tersimpan"), ...errResponses },
      },
    },
    "/api/v1/sessions/{id}/cancel": {
      post: {
        tags: ["Sessions"],
        summary: "Batalkan sesi tanpa memotong kuota murid",
        security: bearer,
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
        responses: { "200": jsonResponse("Sesi dibatalkan"), ...errResponses },
      },
    },
    "/api/v1/sessions/{id}/reschedule": {
      post: {
        tags: ["Sessions"],
        summary: "Jadwal ulang sesi privat (H-12 untuk orang tua) atau grup (non-blokir)",
        security: bearer,
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
        responses: { "200": jsonResponse("Sesi dijadwalkan ulang"), ...errResponses },
      },
    },
    "/api/v1/providers/{providerId}/reviews": {
      get: {
        tags: ["Reviews"],
        summary: "Daftar ulasan terverifikasi penyedia les (publik)",
        parameters: [{ name: "providerId", in: "path", required: true, schema: { type: "string" } }],
        responses: { "200": jsonResponse("Daftar ulasan"), ...errResponses },
      },
      post: {
        tags: ["Reviews"],
        summary: "Kirim atau perbarui ulasan terverifikasi oleh orang tua",
        security: bearer,
        parameters: [{ name: "providerId", in: "path", required: true, schema: { type: "string" } }],
        responses: { "201": jsonResponse("Ulasan tersimpan"), ...errResponses },
      },
    },
    "/api/v1/notifications": {
      get: {
        tags: ["Notifications"],
        summary: "Daftar notifikasi dalam aplikasi beserta jumlah belum dibaca",
        security: bearer,
        responses: { "200": jsonResponse("Daftar notifikasi"), ...errResponses },
      },
    },
    "/api/v1/notifications/{id}/read": {
      patch: {
        tags: ["Notifications"],
        summary: "Tandai satu notifikasi sudah dibaca",
        security: bearer,
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
        responses: { "200": jsonResponse("Notifikasi dibaca"), ...errResponses },
      },
    },
    "/api/v1/notifications/read-all": {
      post: {
        tags: ["Notifications"],
        summary: "Tandai seluruh notifikasi sudah dibaca",
        security: bearer,
        responses: { "200": jsonResponse("Semua notifikasi dibaca"), ...errResponses },
      },
    },
    "/api/v1/admin/verifications": {
      get: {
        tags: ["Admin"],
        summary: "Antrean verifikasi kredensial penyedia les",
        security: bearer,
        responses: { "200": jsonResponse("Daftar verifikasi"), ...errResponses },
      },
    },
    "/api/v1/admin/verifications/{providerId}/decision": {
      post: {
        tags: ["Admin"],
        summary: "Setujui atau tolak verifikasi penyedia les",
        security: bearer,
        parameters: [{ name: "providerId", in: "path", required: true, schema: { type: "string" } }],
        responses: { "200": jsonResponse("Keputusan verifikasi disimpan"), ...errResponses },
      },
    },
    "/api/v1/admin/subjects": {
      get: {
        tags: ["Admin"],
        summary: "Master seluruh mata pelajaran",
        security: bearer,
        responses: { "200": jsonResponse("Daftar mapel"), ...errResponses },
      },
      post: {
        tags: ["Admin"],
        summary: "Tambah mata pelajaran baru",
        security: bearer,
        responses: { "201": jsonResponse("Mapel dibuat"), ...errResponses },
      },
    },
    "/api/v1/admin/subjects/{id}": {
      patch: {
        tags: ["Admin"],
        summary: "Perbarui mata pelajaran",
        security: bearer,
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
        responses: { "200": jsonResponse("Mapel diperbarui"), ...errResponses },
      },
    },
    "/api/v1/admin/settings": {
      get: {
        tags: ["Admin"],
        summary: "Pengaturan platform (biaya layanan, kedaluwarsa invoice)",
        security: bearer,
        responses: { "200": jsonResponse("Pengaturan platform"), ...errResponses },
      },
      patch: {
        tags: ["Admin"],
        summary: "Perbarui pengaturan platform",
        security: bearer,
        responses: { "200": jsonResponse("Pengaturan diperbarui"), ...errResponses },
      },
    },
    "/api/v1/admin/payouts": {
      get: {
        tags: ["Admin"],
        summary: "Daftar pengajuan penarikan dana",
        security: bearer,
        responses: { "200": jsonResponse("Daftar payout"), ...errResponses },
      },
    },
    "/api/v1/admin/payouts/{id}/decision": {
      post: {
        tags: ["Admin"],
        summary: "Selesaikan atau tolak pengajuan penarikan dana",
        security: bearer,
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
        responses: { "200": jsonResponse("Keputusan payout disimpan"), ...errResponses },
      },
    },
    "/api/v1/admin/invoices/{id}/refund": {
      post: {
        tags: ["Admin"],
        summary: "Proses full refund tagihan sebelum sesi terpakai",
        security: bearer,
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
        responses: { "200": jsonResponse("Refund diproses"), ...errResponses },
      },
    },
    "/api/v1/admin/reviews": {
      get: {
        tags: ["Admin"],
        summary: "Daftar seluruh ulasan untuk moderasi admin",
        security: bearer,
        responses: { "200": jsonResponse("Daftar ulasan admin"), ...errResponses },
      },
    },
    "/api/v1/admin/reviews/{id}/moderate": {
      patch: {
        tags: ["Admin"],
        summary: "Sembunyikan atau tampilkan kembali ulasan",
        security: bearer,
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
        responses: { "200": jsonResponse("Moderasi ulasan disimpan"), ...errResponses },
      },
    },
  },
} as const;
