import fs from "fs/promises";
import path from "path";
import bcrypt from "bcryptjs";
import { env } from "../src/config/env";
import { prisma } from "../src/lib/prisma";
import { recalculateProviderRating } from "../src/modules/reviews/reviews.service";
import {
  addDaysToDateKey,
  dayOfWeekOfDateKey,
  jakartaDateTimeToUtc,
  schedulingService,
  toJakartaDateKey,
} from "../src/modules/scheduling/scheduling.service";

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
const BCRYPT_COST = 10;

const TINY_PDF = Buffer.from(
  "%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n"
);

const TINY_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/p9sAAAAASUVORK5CYII=",
  "base64"
);

async function ensureSeedFile(relativeKey: string, content: Buffer) {
  const baseDir = path.resolve(env.UPLOAD_DIR);
  const fullPath = path.resolve(baseDir, relativeKey);
  await fs.mkdir(path.dirname(fullPath), { recursive: true });
  await fs.writeFile(fullPath, content);
}

function recentWeekdayDateKey(targetDayOfWeek: number, weeksAgo: number): string {
  const baseKey = addDaysToDateKey(toJakartaDateKey(new Date()), -weeksAgo * 7);
  const dow = dayOfWeekOfDateKey(baseKey);
  const delta = (targetDayOfWeek - dow + 7) % 7;
  const candidate = addDaysToDateKey(baseKey, delta);
  if (candidate >= toJakartaDateKey(new Date())) {
    return addDaysToDateKey(candidate, -7);
  }
  return candidate;
}

function nextWeekdayDateKey(targetDayOfWeek: number, minDaysAhead = 2): string {
  const baseKey = addDaysToDateKey(toJakartaDateKey(new Date()), minDaysAhead);
  const dow = dayOfWeekOfDateKey(baseKey);
  const delta = (targetDayOfWeek - dow + 7) % 7;
  return addDaysToDateKey(baseKey, delta);
}

async function upsertUser(data: {
  id: string;
  email: string;
  passwordHash: string;
  fullName: string;
  phone: string;
  role: string;
}) {
  return prisma.user.upsert({
    where: { email: data.email },
    update: {
      fullName: data.fullName,
      phone: data.phone,
      role: data.role,
      passwordHash: data.passwordHash,
      isActive: true,
    },
    create: {
      id: data.id,
      email: data.email,
      passwordHash: data.passwordHash,
      fullName: data.fullName,
      phone: data.phone,
      role: data.role,
      isActive: true,
    },
  });
}

async function seedLedgerPair(
  providerId: string,
  invoiceId: string,
  invoiceNumber: string,
  grossAmount: number,
  feePercent: number
) {
  const existing = await prisma.ledgerEntry.findMany({
    where: { invoiceId },
    select: { type: true },
  });
  const types = new Set(existing.map((e) => e.type));
  const feeAmount = Math.round((grossAmount * feePercent) / 100);
  const netAmount = grossAmount - feeAmount;

  if (!types.has("NET_PROVIDER_CREDIT")) {
    await prisma.ledgerEntry.create({
      data: {
        providerId,
        invoiceId,
        type: "NET_PROVIDER_CREDIT",
        amount: netAmount,
        description: `Pendapatan bersih pembayaran online ${invoiceNumber}`,
      },
    });
  }
  if (!types.has("PLATFORM_FEE") && feeAmount > 0) {
    await prisma.ledgerEntry.create({
      data: {
        providerId,
        invoiceId,
        type: "PLATFORM_FEE",
        amount: feeAmount,
        description: `Biaya layanan platform ${feePercent}% (${invoiceNumber})`,
      },
    });
  }
  return { feePercent, feeAmount, netAmount };
}

async function ensureScheduleRules(
  programId: string,
  rules: Array<{ dayOfWeek: number; startMinute: number; endMinute: number }>
) {
  const existing = await prisma.programScheduleRule.count({
    where: { programId },
  });
  if (existing === 0 && rules.length > 0) {
    await prisma.programScheduleRule.createMany({
      data: rules.map((r) => ({ programId, ...r })),
    });
  }
}

async function ensureTutorAvailability(
  tutorId: string,
  slots: Array<{ dayOfWeek: number; startMinute: number; endMinute: number }>
) {
  const existing = await prisma.tutorAvailability.count({
    where: { tutorId },
  });
  if (existing === 0 && slots.length > 0) {
    await prisma.tutorAvailability.createMany({
      data: slots.map((s) => ({ tutorId, ...s, isActive: true })),
    });
  }
}

async function seed() {
  console.log("Mulai mengisi data awal Terakoya (seed idempoten)...");

  // 1. Platform Settings
  await prisma.platformSetting.upsert({
    where: { id: "default" },
    update: {},
    create: {
      id: "default",
      platformFeePercent: 5,
      invoiceExpiryHours: 24,
      manualVerificationHours: 48,
    },
  });

  // 2. Subjects (Bahasa Indonesia)
  const subjectDefs = [
    {
      slug: "matematika",
      name: "Matematika",
      description: "Berhitung, aljabar, geometri, dan persiapan ujian sekolah.",
    },
    {
      slug: "bahasa-inggris",
      name: "Bahasa Inggris",
      description: "Speaking, reading, grammar, dan TOEFL Junior.",
    },
    {
      slug: "calistung",
      name: "Calistung",
      description: "Membaca, menulis, dan berhitung ceria untuk PAUD & TK.",
    },
    {
      slug: "ipa",
      name: "IPA",
      description: "Sains terpadu, fisika dasar, dan biologi SD–SMP.",
    },
    {
      slug: "bahasa-indonesia",
      name: "Bahasa Indonesia",
      description: "Literasi membaca, menulis efektif, dan pemahaman teks.",
    },
    {
      slug: "bimbel-umum",
      name: "Bimbel Umum",
      description: "Pendampingan PR harian dan persiapan ulangan seluruh mapel.",
    },
  ];

  const subjects: Record<string, { id: string; name: string; slug: string }> = {};
  for (const s of subjectDefs) {
    const row = await prisma.subject.upsert({
      where: { slug: s.slug },
      update: { name: s.name, description: s.description, isActive: true },
      create: { slug: s.slug, name: s.name, description: s.description, isActive: true },
    });
    subjects[s.slug] = row;
  }

  // 3. Password hashes
  const [adminHash, providerHash, tutorHash, parentHash] = await Promise.all([
    bcrypt.hash("Admin123!", BCRYPT_COST),
    bcrypt.hash("Provider123!", BCRYPT_COST),
    bcrypt.hash("Tutor123!", BCRYPT_COST),
    bcrypt.hash("Parent123!", BCRYPT_COST),
  ]);

  // 4. Users
  const adminUser = await upsertUser({
    id: "seed-user-admin",
    email: "admin@terakoya.id",
    passwordHash: adminHash,
    fullName: "Admin Terakoya",
    phone: "08111000222",
    role: "PLATFORM_ADMIN",
  });

  const sariOwnerUser = await upsertUser({
    id: "seed-user-sari",
    email: "sari.les@terakoya.id",
    passwordHash: providerHash,
    fullName: "Sari Wulandari, S.Pd",
    phone: "081227700101",
    role: "PROVIDER_OWNER",
  });

  const hendroOwnerUser = await upsertUser({
    id: "seed-user-hendro",
    email: "hendro.english@terakoya.id",
    passwordHash: providerHash,
    fullName: "Hendro Wijaya",
    phone: "081320001202",
    role: "PROVIDER_OWNER",
  });

  const nadiaTutorUser = await upsertUser({
    id: "seed-user-tutor-nadia",
    email: "tutor.nadia@terakoya.id",
    passwordHash: tutorHash,
    fullName: "Nadia Kartika, S.Hum",
    phone: "081320001299",
    role: "TUTOR",
  });

  const agusOwnerUser = await upsertUser({
    id: "seed-user-agus",
    email: "agus.bimbel@terakoya.id",
    passwordHash: providerHash,
    fullName: "Agus Setiawan",
    phone: "081511100303",
    role: "PROVIDER_OWNER",
  });

  const budiParent = await upsertUser({
    id: "seed-user-parent-budi",
    email: "budi.ortu@terakoya.id",
    passwordHash: parentHash,
    fullName: "Budi Santoso",
    phone: "081299001122",
    role: "PARENT",
  });

  const rinaParent = await upsertUser({
    id: "seed-user-parent-rina",
    email: "rina.ortu@terakoya.id",
    passwordHash: parentHash,
    fullName: "Rina Marlina",
    phone: "081288003344",
    role: "PARENT",
  });

  // 5. Children
  const childAlya = await prisma.child.upsert({
    where: { id: "seed-child-alya" },
    update: {
      fullName: "Alya Putri Santoso",
      level: "SD",
      schoolName: "SD Negeri Depok 1",
    },
    create: {
      id: "seed-child-alya",
      parentId: budiParent.id,
      fullName: "Alya Putri Santoso",
      birthDate: new Date("2015-04-12T00:00:00.000Z"),
      level: "SD",
      schoolName: "SD Negeri Depok 1",
      notes: "Cepat memahami contoh visual, perlu latihan soal cerita.",
    },
  });

  const childRaka = await prisma.child.upsert({
    where: { id: "seed-child-raka" },
    update: {
      fullName: "Raka Pratama Santoso",
      level: "SMP",
      schoolName: "SMP Negeri 2 Depok",
    },
    create: {
      id: "seed-child-raka",
      parentId: budiParent.id,
      fullName: "Raka Pratama Santoso",
      birthDate: new Date("2012-09-20T00:00:00.000Z"),
      level: "SMP",
      schoolName: "SMP Negeri 2 Depok",
      notes: "Sedang persiapan ulangan harian aljabar.",
    },
  });

  const childAisyah = await prisma.child.upsert({
    where: { id: "seed-child-aisyah" },
    update: {
      fullName: "Aisyah Kirana",
      level: "SD",
      schoolName: "SD Muhammadiyah 5 Bandung",
    },
    create: {
      id: "seed-child-aisyah",
      parentId: rinaParent.id,
      fullName: "Aisyah Kirana",
      birthDate: new Date("2014-11-05T00:00:00.000Z"),
      level: "SD",
      schoolName: "SD Muhammadiyah 5 Bandung",
      notes: "Senang bercerita dalam Bahasa Inggris.",
    },
  });

  // 6. Providers & Verification Docs
  const now = new Date();
  const sariProvider = await prisma.provider.upsert({
    where: { slug: "rumah-belajar-ibu-sari" },
    update: {
      name: "Rumah Belajar Ibu Sari",
      verificationStatus: "VERIFIED",
      isPublished: true,
      city: "Sleman",
      district: "Depok",
    },
    create: {
      id: "seed-provider-sari",
      ownerId: sariOwnerUser.id,
      name: "Rumah Belajar Ibu Sari",
      slug: "rumah-belajar-ibu-sari",
      description:
        "Les rumahan yang hangat dan fokus di pendampingan Matematika SD/SMP serta Calistung ceria. Setiap sesi diakhiri laporan singkat untuk orang tua.",
      educationBackground: "S.Pd Pendidikan Matematika, Universitas Negeri Yogyakarta",
      teachingMethod:
        "Pendekatan bertahap dengan alat peraga sederhana, latihan soal kontekstual, dan kelompok kecil maksimal 6 anak.",
      city: "Sleman",
      district: "Depok",
      address: "Jl. Kaliurang KM 6, Gang Kenanga No. 14, Condongcatur",
      mapsUrl: "https://maps.google.com/?q=-7.7568,110.3792",
      whatsappNumber: "081227700101",
      photosJson: "[]",
      bankName: "BCA",
      bankAccountNumber: "0371234567",
      bankAccountHolder: "Sari Wulandari",
      verificationStatus: "VERIFIED",
      verifiedAt: new Date(now.getTime() - 14 * DAY_MS),
      verifiedById: adminUser.id,
      isPublished: true,
    },
  });

  const koyaProvider = await prisma.provider.upsert({
    where: { slug: "koya-english-corner" },
    update: {
      name: "Koya English Corner",
      verificationStatus: "VERIFIED",
      isPublished: true,
      city: "Bandung",
      district: "Coblong",
    },
    create: {
      id: "seed-provider-koya",
      ownerId: hendroOwnerUser.id,
      name: "Koya English Corner",
      slug: "koya-english-corner",
      description:
        "Ruang belajar Bahasa Inggris komunitas dengan suasana santai, fokus pada keberanian berbicara (speaking) dan persiapan TOEFL Junior.",
      educationBackground: "Tim pengajar lulusan Sastra Inggris & Pendidikan Bahasa Inggris",
      teachingMethod:
        "Praktik percakapan harian, permainan kosakata, serta evaluasi pelafalan dan tata bahasa setiap pekan.",
      city: "Bandung",
      district: "Coblong",
      address: "Jl. Tubagus Ismail Dalam No. 22, Dago",
      mapsUrl: "https://maps.google.com/?q=-6.8852,107.6138",
      whatsappNumber: "081320001202",
      photosJson: "[]",
      bankName: "Mandiri",
      bankAccountNumber: "1300098765432",
      bankAccountHolder: "Hendro Wijaya",
      verificationStatus: "VERIFIED",
      verifiedAt: new Date(now.getTime() - 10 * DAY_MS),
      verifiedById: adminUser.id,
      isPublished: true,
    },
  });

  const cendekiaProvider = await prisma.provider.upsert({
    where: { slug: "bimbel-cendekia-kampung" },
    update: {
      name: "Bimbel Cendekia Kampung",
      verificationStatus: "PENDING_VERIFICATION",
      isPublished: true,
      city: "Bekasi",
      district: "Tambun Selatan",
    },
    create: {
      id: "seed-provider-cendekia",
      ownerId: agusOwnerUser.id,
      name: "Bimbel Cendekia Kampung",
      slug: "bimbel-cendekia-kampung",
      description:
        "Bimbingan belajar umum untuk anak SD dan SMP di lingkungan Tambun Selatan. Fokus pada pendampingan PR harian dan persiapan ulangan sekolah.",
      educationBackground: "S.Si Fisika, pengalaman mendampingi siswa kampung 4 tahun",
      teachingMethod:
        "Diskusi santai, latihan soal terarah, dan ringkasan materi mingguan.",
      city: "Bekasi",
      district: "Tambun Selatan",
      address: "Perumahan Griya Asri Blok C2 No. 8, Tambun Selatan",
      mapsUrl: "https://maps.google.com/?q=-6.2588,107.0537",
      whatsappNumber: "081511100303",
      photosJson: "[]",
      bankName: "BRI",
      bankAccountNumber: "042101009876501",
      bankAccountHolder: "Agus Setiawan",
      verificationStatus: "PENDING_VERIFICATION",
      isPublished: true,
    },
  });

  // Seed real files on disk for verification docs & transfer proof
  await ensureSeedFile("verification-docs/seed-ijazah-sari.pdf", TINY_PDF);
  await ensureSeedFile("verification-docs/seed-ijazah-cendekia.pdf", TINY_PDF);
  await ensureSeedFile("transfer-proofs/seed-bukti-transfer.png", TINY_PNG);

  await prisma.verificationDocument.upsert({
    where: { id: "seed-verdoc-sari" },
    update: {},
    create: {
      id: "seed-verdoc-sari",
      providerId: sariProvider.id,
      docType: "IJAZAH",
      fileKey: "verification-docs/seed-ijazah-sari.pdf",
      fileUrl: "/api/v1/verification-documents/seed-verdoc-sari/file",
      originalName: "Ijazah-S1-Pendidikan-Matematika-Sari.pdf",
      mimeType: "application/pdf",
      sizeBytes: TINY_PDF.length,
    },
  });

  await prisma.verificationDocument.upsert({
    where: { id: "seed-verdoc-cendekia" },
    update: {},
    create: {
      id: "seed-verdoc-cendekia",
      providerId: cendekiaProvider.id,
      docType: "IJAZAH",
      fileKey: "verification-docs/seed-ijazah-cendekia.pdf",
      fileUrl: "/api/v1/verification-documents/seed-verdoc-cendekia/file",
      originalName: "Ijazah-Agus-Setiawan.pdf",
      mimeType: "application/pdf",
      sizeBytes: TINY_PDF.length,
    },
  });

  // 7. Tutors
  const sariTutor = await prisma.tutor.upsert({
    where: { userId: sariOwnerUser.id },
    update: { isActive: true, displayName: "Ibu Sari, S.Pd" },
    create: {
      id: "seed-tutor-sari",
      providerId: sariProvider.id,
      userId: sariOwnerUser.id,
      displayName: "Ibu Sari, S.Pd",
      bio: "Pengajar Matematika dan Calistung yang sabar serta berpengalaman membimbing siswa SD–SMP selama 6 tahun.",
      education: "S.Pd Pendidikan Matematika",
      specialties: "Matematika SD, Matematika SMP, Calistung",
      isOwnerTutor: true,
      canManageAvailability: true,
      isActive: true,
    },
  });

  const hendroTutor = await prisma.tutor.upsert({
    where: { userId: hendroOwnerUser.id },
    update: { isActive: true, displayName: "Pak Hendro" },
    create: {
      id: "seed-tutor-hendro",
      providerId: koyaProvider.id,
      userId: hendroOwnerUser.id,
      displayName: "Pak Hendro",
      bio: "Founder Koya English Corner, fokus pada kurikulum percakapan praktis dan pembinaan tutor.",
      education: "S.Pd Bahasa Inggris",
      specialties: "Kurikulum Speaking & Coaching",
      isOwnerTutor: true,
      canManageAvailability: true,
      isActive: true,
    },
  });

  const nadiaTutor = await prisma.tutor.upsert({
    where: { userId: nadiaTutorUser.id },
    update: { isActive: true, displayName: "Miss Nadia" },
    create: {
      id: "seed-tutor-nadia",
      providerId: koyaProvider.id,
      userId: nadiaTutorUser.id,
      displayName: "Miss Nadia",
      bio: "Mentor Bahasa Inggris yang ceria, terbiasa membimbing anak SD hingga persiapan TOEFL Junior.",
      education: "S.Hum Sastra Inggris",
      specialties: "English Speaking, Grammar, TOEFL Junior",
      isOwnerTutor: false,
      canManageAvailability: true,
      isActive: true,
    },
  });

  const agusTutor = await prisma.tutor.upsert({
    where: { userId: agusOwnerUser.id },
    update: { isActive: true, displayName: "Kak Agus" },
    create: {
      id: "seed-tutor-agus",
      providerId: cendekiaProvider.id,
      userId: agusOwnerUser.id,
      displayName: "Kak Agus",
      bio: "Pengajar Bimbel Umum & IPA yang ramah untuk anak-anak lingkungan sekitar.",
      education: "S.Si Fisika",
      specialties: "Bimbel Umum SD, IPA & Matematika SMP",
      isOwnerTutor: true,
      canManageAvailability: true,
      isActive: true,
    },
  });

  // Tutor availabilities (for private booking slots)
  await ensureTutorAvailability(sariTutor.id, [
    { dayOfWeek: 1, startMinute: 18 * 60, endMinute: 21 * 60 },
    { dayOfWeek: 3, startMinute: 18 * 60, endMinute: 21 * 60 },
    { dayOfWeek: 5, startMinute: 15 * 60, endMinute: 20 * 60 },
    { dayOfWeek: 6, startMinute: 9 * 60, endMinute: 12 * 60 },
  ]);
  await ensureTutorAvailability(hendroTutor.id, [
    { dayOfWeek: 6, startMinute: 9 * 60, endMinute: 15 * 60 },
  ]);
  await ensureTutorAvailability(nadiaTutor.id, [
    { dayOfWeek: 1, startMinute: 15 * 60, endMinute: 20 * 60 },
    { dayOfWeek: 3, startMinute: 15 * 60, endMinute: 20 * 60 },
    { dayOfWeek: 5, startMinute: 15 * 60, endMinute: 20 * 60 },
    { dayOfWeek: 6, startMinute: 10 * 60, endMinute: 15 * 60 },
  ]);
  await ensureTutorAvailability(agusTutor.id, [
    { dayOfWeek: 2, startMinute: 17 * 60, endMinute: 21 * 60 },
    { dayOfWeek: 4, startMinute: 17 * 60, endMinute: 21 * 60 },
    { dayOfWeek: 6, startMinute: 13 * 60, endMinute: 17 * 60 },
  ]);

  // 8. Programs
  // Ibu Sari: Group Math SD, Group Calistung, Private Math SMP
  const sariGroupMath = await prisma.program.upsert({
    where: { id: "seed-prog-sari-math-sd" },
    update: { isActive: true },
    create: {
      id: "seed-prog-sari-math-sd",
      providerId: sariProvider.id,
      tutorId: sariTutor.id,
      subjectId: subjects["matematika"].id,
      title: "Kelas Grup Matematika SD (Kelas 4–6)",
      description:
        "Belajar pecahan, bangun datar, dan soal cerita secara seru bersama maksimal 6 murid.",
      syllabus: "Pecahan & Desimal • Operasi Hitung Campuran • Soal Cerita • Persiapan PTS/PAS",
      level: "SD",
      type: "GROUP",
      maxStudents: 6,
      durationMinutes: 60,
      packagePrice: 280000,
      sessionsPerPackage: 8,
      trialEnabled: true,
      trialPrice: 0,
      isActive: true,
    },
  });
  await ensureScheduleRules(sariGroupMath.id, [
    { dayOfWeek: 1, startMinute: 15 * 60 + 30, endMinute: 16 * 60 + 30 },
    { dayOfWeek: 4, startMinute: 15 * 60 + 30, endMinute: 16 * 60 + 30 },
  ]);

  const sariGroupCalistung = await prisma.program.upsert({
    where: { id: "seed-prog-sari-calistung" },
    update: { isActive: true },
    create: {
      id: "seed-prog-sari-calistung",
      providerId: sariProvider.id,
      tutorId: sariTutor.id,
      subjectId: subjects["calistung"].id,
      title: "Calistung Ceria PAUD & TK",
      description:
        "Pengenalan huruf, suku kata, menulis rapi, dan berhitung dasar dengan metode bermain.",
      syllabus: "Mengenal Huruf Vokal/Konsonan • Membaca Suku Kata • Menulis Halus • Berhitung 1–50",
      level: "PAUD_TK",
      type: "GROUP",
      maxStudents: 5,
      durationMinutes: 60,
      packagePrice: 240000,
      sessionsPerPackage: 8,
      trialEnabled: true,
      trialPrice: 25000,
      isActive: true,
    },
  });
  await ensureScheduleRules(sariGroupCalistung.id, [
    { dayOfWeek: 2, startMinute: 15 * 60, endMinute: 16 * 60 },
    { dayOfWeek: 5, startMinute: 13 * 60 + 30, endMinute: 14 * 60 + 30 },
  ]);

  const sariPrivateSmp = await prisma.program.upsert({
    where: { id: "seed-prog-sari-priv-smp" },
    update: { isActive: true },
    create: {
      id: "seed-prog-sari-priv-smp",
      providerId: sariProvider.id,
      tutorId: sariTutor.id,
      subjectId: subjects["matematika"].id,
      title: "Privat Matematika SMP Intensif",
      description:
        "Pendampingan 1-on-1 untuk penguasaan aljabar, persamaan linear, dan persiapan ujian SMP.",
      syllabus: "Aljabar & PLSV • Pertidaksamaan • Perbandingan • Geometri Dasar",
      level: "SMP",
      type: "PRIVATE",
      maxStudents: 1,
      durationMinutes: 60,
      packagePrice: 360000,
      sessionsPerPackage: 4,
      trialEnabled: true,
      trialPrice: 50000,
      isActive: true,
    },
  });
  await prisma.programPackageOption.upsert({
    where: { id: "seed-pkg-sari-1" },
    update: { isActive: true },
    create: { id: "seed-pkg-sari-1", programId: sariPrivateSmp.id, label: "1 Sesi Lepas", sessionCount: 1, price: 95000, isActive: true },
  });
  const sariPkg4 = await prisma.programPackageOption.upsert({
    where: { id: "seed-pkg-sari-4" },
    update: { isActive: true },
    create: { id: "seed-pkg-sari-4", programId: sariPrivateSmp.id, label: "Paket 4 Sesi", sessionCount: 4, price: 360000, isActive: true },
  });
  await prisma.programPackageOption.upsert({
    where: { id: "seed-pkg-sari-8" },
    update: { isActive: true },
    create: { id: "seed-pkg-sari-8", programId: sariPrivateSmp.id, label: "Paket 8 Sesi", sessionCount: 8, price: 680000, isActive: true },
  });

  // Koya English Corner: Group Speaking, Private TOEFL Junior
  const koyaGroupSpeaking = await prisma.program.upsert({
    where: { id: "seed-prog-koya-speaking" },
    update: { isActive: true },
    create: {
      id: "seed-prog-koya-speaking",
      providerId: koyaProvider.id,
      tutorId: nadiaTutor.id,
      subjectId: subjects["bahasa-inggris"].id,
      title: "English Speaking Club SD–SMP",
      description:
        "Latihan berbicara Bahasa Inggris dengan percaya diri melalui role-play dan diskusi harian.",
      syllabus: "Daily Routines • Describing Places • Storytelling • Mini Presentation",
      level: "SD",
      type: "GROUP",
      maxStudents: 8,
      durationMinutes: 60,
      packagePrice: 320000,
      sessionsPerPackage: 8,
      trialEnabled: true,
      trialPrice: 35000,
      isActive: true,
    },
  });
  await ensureScheduleRules(koyaGroupSpeaking.id, [
    { dayOfWeek: 2, startMinute: 16 * 60, endMinute: 17 * 60 },
    { dayOfWeek: 4, startMinute: 16 * 60, endMinute: 17 * 60 },
  ]);

  const koyaPrivateToefl = await prisma.program.upsert({
    where: { id: "seed-prog-koya-toefl" },
    update: { isActive: true },
    create: {
      id: "seed-prog-koya-toefl",
      providerId: koyaProvider.id,
      tutorId: nadiaTutor.id,
      subjectId: subjects["bahasa-inggris"].id,
      title: "Privat TOEFL Junior & Grammar",
      description:
        "Program intensif 1-on-1 untuk penguatan grammar, listening comprehension, dan reading.",
      syllabus: "Tenses Review • Reading Strategies • Listening Practice • Mock Test",
      level: "SMP",
      type: "PRIVATE",
      maxStudents: 1,
      durationMinutes: 60,
      packagePrice: 440000,
      sessionsPerPackage: 4,
      trialEnabled: true,
      trialPrice: 60000,
      isActive: true,
    },
  });
  const koyaPkg4 = await prisma.programPackageOption.upsert({
    where: { id: "seed-pkg-koya-4" },
    update: { isActive: true },
    create: { id: "seed-pkg-koya-4", programId: koyaPrivateToefl.id, label: "Paket 4 Sesi", sessionCount: 4, price: 440000, isActive: true },
  });
  await prisma.programPackageOption.upsert({
    where: { id: "seed-pkg-koya-8" },
    update: { isActive: true },
    create: { id: "seed-pkg-koya-8", programId: koyaPrivateToefl.id, label: "Paket 8 Sesi", sessionCount: 8, price: 840000, isActive: true },
  });

  // Bimbel Cendekia Kampung: Group Bimbel Umum SD, Private Pendampingan Ujian SMP
  const cendekiaGroupUmum = await prisma.program.upsert({
    where: { id: "seed-prog-cendekia-umum" },
    update: { isActive: true },
    create: {
      id: "seed-prog-cendekia-umum",
      providerId: cendekiaProvider.id,
      tutorId: agusTutor.id,
      subjectId: subjects["bimbel-umum"].id,
      title: "Bimbel Umum & PR Harian SD",
      description:
        "Pendampingan seluruh mata pelajaran sekolah dasar serta persiapan ulangan harian.",
      syllabus: "Matematika • Bahasa Indonesia • IPA • Latihan PR Terbimbing",
      level: "SD",
      type: "GROUP",
      maxStudents: 10,
      durationMinutes: 90,
      packagePrice: 200000,
      sessionsPerPackage: 8,
      trialEnabled: true,
      trialPrice: 0,
      isActive: true,
    },
  });
  await ensureScheduleRules(cendekiaGroupUmum.id, [
    { dayOfWeek: 1, startMinute: 16 * 60, endMinute: 17 * 60 + 30 },
    { dayOfWeek: 3, startMinute: 16 * 60, endMinute: 17 * 60 + 30 },
  ]);

  const cendekiaPrivateSmp = await prisma.program.upsert({
    where: { id: "seed-prog-cendekia-priv-smp" },
    update: { isActive: true },
    create: {
      id: "seed-prog-cendekia-priv-smp",
      providerId: cendekiaProvider.id,
      tutorId: agusTutor.id,
      subjectId: subjects["ipa"].id,
      title: "Privat Pendampingan Ujian SMP",
      description:
        "Belajar terarah menghadapi PTS/PAS SMP mata pelajaran IPA dan Matematika.",
      syllabus: "Bank Soal IPA • Pembahasan Rumus Cepat • Simulasi Ujian",
      level: "SMP",
      type: "PRIVATE",
      maxStudents: 1,
      durationMinutes: 90,
      packagePrice: 380000,
      sessionsPerPackage: 4,
      trialEnabled: false,
      trialPrice: 0,
      isActive: true,
    },
  });
  const cendekiaPkg4 = await prisma.programPackageOption.upsert({
    where: { id: "seed-pkg-cendekia-4" },
    update: { isActive: true },
    create: { id: "seed-pkg-cendekia-4", programId: cendekiaPrivateSmp.id, label: "Paket 4 Sesi", sessionCount: 4, price: 380000, isActive: true },
  });
  await prisma.programPackageOption.upsert({
    where: { id: "seed-pkg-cendekia-8" },
    update: { isActive: true },
    create: { id: "seed-pkg-cendekia-8", programId: cendekiaPrivateSmp.id, label: "Paket 8 Sesi", sessionCount: 8, price: 720000, isActive: true },
  });

  // 9. Generate rolling group sessions for all active GROUP programs
  await Promise.all([
    schedulingService.ensureRollingGroupSessions(prisma, sariGroupMath.id, 8),
    schedulingService.ensureRollingGroupSessions(prisma, sariGroupCalistung.id, 8),
    schedulingService.ensureRollingGroupSessions(prisma, koyaGroupSpeaking.id, 8),
    schedulingService.ensureRollingGroupSessions(prisma, cendekiaGroupUmum.id, 8),
  ]);

  // 10. Enrollments, Completed Sessions, Reports, Invoices, Receipts & Ledger
  const sariPast1Start = jakartaDateTimeToUtc(recentWeekdayDateKey(1, 2), 15 * 60 + 30);
  const sariPast2Start = jakartaDateTimeToUtc(recentWeekdayDateKey(4, 2), 15 * 60 + 30);
  const sariPast3Start = jakartaDateTimeToUtc(recentWeekdayDateKey(1, 1), 15 * 60 + 30);

  // Enrollment 1: Alya (ACTIVE GROUP Matematika SD, 3/8 consumed)
  const enrAlyaMath = await prisma.enrollment.upsert({
    where: { id: "seed-enr-alya-math" },
    update: { status: "ACTIVE", consumedSessions: 3 },
    create: {
      id: "seed-enr-alya-math",
      providerId: sariProvider.id,
      programId: sariGroupMath.id,
      parentId: budiParent.id,
      childId: childAlya.id,
      status: "ACTIVE",
      isTrial: false,
      totalSessions: 8,
      consumedSessions: 3,
      price: 280000,
      startAt: sariPast1Start,
    },
  });

  const inv1 = await prisma.invoice.upsert({
    where: { invoiceNumber: "TRK-INV-SEED-0001" },
    update: {},
    create: {
      id: "seed-inv-1",
      invoiceNumber: "TRK-INV-SEED-0001",
      enrollmentId: enrAlyaMath.id,
      providerId: sariProvider.id,
      parentId: budiParent.id,
      amount: 280000,
      platformFeePercent: 5,
      platformFeeAmount: 14000,
      netProviderAmount: 266000,
      status: "PAID",
      paymentMethod: "QRIS",
      gatewayProvider: "sandbox",
      externalReference: "SBX-SEED-REF-0001",
      expiresAt: new Date(now.getTime() - 13 * DAY_MS),
      paidAt: new Date(now.getTime() - 14 * DAY_MS),
    },
  });
  await prisma.receipt.upsert({
    where: { receiptNumber: "TRK-RCP-SEED-0001" },
    update: {},
    create: {
      id: "seed-rcp-1",
      receiptNumber: "TRK-RCP-SEED-0001",
      invoiceId: inv1.id,
      amount: 280000,
      paymentMethod: "QRIS",
      issuedAt: new Date(now.getTime() - 14 * DAY_MS),
      notes: "Pembayaran online QRIS terverifikasi otomatis.",
    },
  });
  await seedLedgerPair(sariProvider.id, inv1.id, inv1.invoiceNumber, 280000, 5);

  // Completed group sessions & rich Indonesian learning reports for Alya
  const alyaPastSessions = [
    {
      id: "seed-sess-sari-grp-past-1",
      startAt: sariPast1Start,
      topicSummary: "Mengenal pecahan senilai dan menyederhanakan pecahan",
      classNotes: "Semua peserta aktif mencoba kartu pecahan di papan tulis.",
      attendance: "PRESENT",
      score: 5,
      homework: "Latihan halaman 14 nomor 1–5 di buku tulis.",
      parentNote:
        "Alya sangat antusias dan langsung paham cara mencari pecahan senilai dengan perkalian.",
    },
    {
      id: "seed-sess-sari-grp-past-2",
      startAt: sariPast2Start,
      topicSummary: "Operasi hitung campuran penjumlahan dan pengurangan pecahan",
      classNotes: "Latihan menyamakan penyebut dengan KPK.",
      attendance: "PRESENT",
      score: 4,
      homework: "Kerjakan 4 soal menyamakan penyebut dari lembar latihan.",
      parentNote:
        "Langkah pengerjaan Alya sudah rapi, hanya perlu teliti saat menyederhanakan hasil akhir.",
    },
    {
      id: "seed-sess-sari-grp-past-3",
      startAt: sariPast3Start,
      topicSummary: "Soal cerita pengukuran panjang dan berat dalam pecahan",
      classNotes: "Anak-anak berlatih mengubah soal cerita menjadi kalimat matematika.",
      attendance: "LATE",
      score: 4,
      homework: "Review kembali contoh soal nomor 3 untuk kuis ringan pekan depan.",
      parentNote:
        "Alya datang terlambat 8 menit, tetapi cepat mengejar materi. Pemahaman soal cerita sudah jauh lebih baik.",
    },
  ];

  for (const s of alyaPastSessions) {
    const endAt = new Date(s.startAt.getTime() + HOUR_MS);
    await prisma.classSession.upsert({
      where: { id: s.id },
      update: {},
      create: {
        id: s.id,
        programId: sariGroupMath.id,
        tutorId: sariTutor.id,
        startAt: s.startAt,
        endAt,
        status: "COMPLETED",
        topicSummary: s.topicSummary,
        classNotes: s.classNotes,
        completedAt: endAt,
      },
    });
    await prisma.sessionAttendanceReport.upsert({
      where: {
        sessionId_childId: {
          sessionId: s.id,
          childId: childAlya.id,
        },
      },
      update: {},
      create: {
        id: `seed-rep-${s.id}`,
        sessionId: s.id,
        enrollmentId: enrAlyaMath.id,
        childId: childAlya.id,
        attendance: s.attendance,
        comprehensionScore: s.score,
        homework: s.homework,
        parentNote: s.parentNote,
      },
    });
  }

  // Enrollment 2: Raka (ACTIVE PRIVATE Matematika SMP, 2/4 consumed)
  const rakaPast1Start = jakartaDateTimeToUtc(recentWeekdayDateKey(3, 2), 18 * 60 + 30);
  const rakaPast2Start = jakartaDateTimeToUtc(recentWeekdayDateKey(3, 1), 18 * 60 + 30);
  const rakaFut1Start = jakartaDateTimeToUtc(nextWeekdayDateKey(3, 2), 18 * 60 + 30);
  const rakaFut2Start = new Date(rakaFut1Start.getTime() + 7 * DAY_MS);

  const enrRakaPriv = await prisma.enrollment.upsert({
    where: { id: "seed-enr-raka-priv" },
    update: { status: "ACTIVE", consumedSessions: 2 },
    create: {
      id: "seed-enr-raka-priv",
      providerId: sariProvider.id,
      programId: sariPrivateSmp.id,
      parentId: budiParent.id,
      childId: childRaka.id,
      packageOptionId: sariPkg4.id,
      status: "ACTIVE",
      isTrial: false,
      totalSessions: 4,
      consumedSessions: 2,
      price: 360000,
      startAt: rakaPast1Start,
    },
  });

  const inv2 = await prisma.invoice.upsert({
    where: { invoiceNumber: "TRK-INV-SEED-0002" },
    update: {},
    create: {
      id: "seed-inv-2",
      invoiceNumber: "TRK-INV-SEED-0002",
      enrollmentId: enrRakaPriv.id,
      providerId: sariProvider.id,
      parentId: budiParent.id,
      amount: 360000,
      platformFeePercent: 5,
      platformFeeAmount: 18000,
      netProviderAmount: 342000,
      status: "PAID",
      paymentMethod: "VA_BCA",
      gatewayProvider: "sandbox",
      externalReference: "SBX-SEED-REF-0002",
      expiresAt: new Date(now.getTime() - 12 * DAY_MS),
      paidAt: new Date(now.getTime() - 13 * DAY_MS),
    },
  });
  await prisma.receipt.upsert({
    where: { receiptNumber: "TRK-RCP-SEED-0002" },
    update: {},
    create: {
      id: "seed-rcp-2",
      receiptNumber: "TRK-RCP-SEED-0002",
      invoiceId: inv2.id,
      amount: 360000,
      paymentMethod: "VA_BCA",
      issuedAt: new Date(now.getTime() - 13 * DAY_MS),
      notes: "Pembayaran Virtual Account BCA terverifikasi otomatis.",
    },
  });
  await seedLedgerPair(sariProvider.id, inv2.id, inv2.invoiceNumber, 360000, 5);

  for (const s of [
    {
      id: "seed-sess-raka-past-1",
      startAt: rakaPast1Start,
      topicSummary: "Persamaan linear satu variabel (PLSV)",
      attendance: "PRESENT",
      score: 4,
      homework: "Selesaikan 5 soal PLSV dari buku paket halaman 42.",
      parentNote: "Raka mulai lancar memindahkan suku antar ruas dengan tanda yang tepat.",
    },
    {
      id: "seed-sess-raka-past-2",
      startAt: rakaPast2Start,
      topicSummary: "Pertidaksamaan linear dan gambar garis bilangan",
      attendance: "PRESENT",
      score: 5,
      homework: "Latihan menggambar 3 grafik pertidaksamaan untuk sesi berikutnya.",
      parentNote: "Perkembangan sangat pesat! Raka berhasil menjawab seluruh latihan mandiri tanpa bantuan.",
    },
  ]) {
    const endAt = new Date(s.startAt.getTime() + HOUR_MS);
    await prisma.classSession.upsert({
      where: { id: s.id },
      update: {},
      create: {
        id: s.id,
        programId: sariPrivateSmp.id,
        tutorId: sariTutor.id,
        enrollmentId: enrRakaPriv.id,
        startAt: s.startAt,
        endAt,
        status: "COMPLETED",
        topicSummary: s.topicSummary,
        classNotes: "Sesi privat fokus pada pemahaman konsep dan latihan soal.",
        completedAt: endAt,
      },
    });
    await prisma.sessionAttendanceReport.upsert({
      where: { sessionId_childId: { sessionId: s.id, childId: childRaka.id } },
      update: {},
      create: {
        id: `seed-rep-${s.id}`,
        sessionId: s.id,
        enrollmentId: enrRakaPriv.id,
        childId: childRaka.id,
        attendance: s.attendance,
        comprehensionScore: s.score,
        homework: s.homework,
        parentNote: s.parentNote,
      },
    });
  }

  for (const [id, startAt] of [
    ["seed-sess-raka-fut-1", rakaFut1Start],
    ["seed-sess-raka-fut-2", rakaFut2Start],
  ] as const) {
    await prisma.classSession.upsert({
      where: { id },
      update: {},
      create: {
        id,
        programId: sariPrivateSmp.id,
        tutorId: sariTutor.id,
        enrollmentId: enrRakaPriv.id,
        startAt,
        endAt: new Date(startAt.getTime() + HOUR_MS),
        status: "SCHEDULED",
      },
    });
  }

  // Enrollment 3: Aisyah (ACTIVE GROUP English Speaking, 2/8 consumed)
  const koyaPast1Start = jakartaDateTimeToUtc(recentWeekdayDateKey(2, 1), 16 * 60);
  const koyaPast2Start = jakartaDateTimeToUtc(recentWeekdayDateKey(4, 1), 16 * 60);

  const enrAisyahEnglish = await prisma.enrollment.upsert({
    where: { id: "seed-enr-aisyah-eng" },
    update: { status: "ACTIVE", consumedSessions: 2 },
    create: {
      id: "seed-enr-aisyah-eng",
      providerId: koyaProvider.id,
      programId: koyaGroupSpeaking.id,
      parentId: rinaParent.id,
      childId: childAisyah.id,
      status: "ACTIVE",
      isTrial: false,
      totalSessions: 8,
      consumedSessions: 2,
      price: 320000,
      startAt: koyaPast1Start,
    },
  });

  const inv3 = await prisma.invoice.upsert({
    where: { invoiceNumber: "TRK-INV-SEED-0003" },
    update: {},
    create: {
      id: "seed-inv-3",
      invoiceNumber: "TRK-INV-SEED-0003",
      enrollmentId: enrAisyahEnglish.id,
      providerId: koyaProvider.id,
      parentId: rinaParent.id,
      amount: 320000,
      platformFeePercent: 5,
      platformFeeAmount: 16000,
      netProviderAmount: 304000,
      status: "PAID",
      paymentMethod: "EWALLET_GOPAY",
      gatewayProvider: "sandbox",
      externalReference: "SBX-SEED-REF-0003",
      expiresAt: new Date(now.getTime() - 9 * DAY_MS),
      paidAt: new Date(now.getTime() - 10 * DAY_MS),
    },
  });
  await prisma.receipt.upsert({
    where: { receiptNumber: "TRK-RCP-SEED-0003" },
    update: {},
    create: {
      id: "seed-rcp-3",
      receiptNumber: "TRK-RCP-SEED-0003",
      invoiceId: inv3.id,
      amount: 320000,
      paymentMethod: "EWALLET_GOPAY",
      issuedAt: new Date(now.getTime() - 10 * DAY_MS),
      notes: "Pembayaran GoPay terverifikasi otomatis.",
    },
  });
  await seedLedgerPair(koyaProvider.id, inv3.id, inv3.invoiceNumber, 320000, 5);

  for (const s of [
    {
      id: "seed-sess-koya-past-1",
      startAt: koyaPast1Start,
      topicSummary: "Daily routines and self-introduction role play",
      classNotes: "Latihan perkenalan berpasangan dengan kartu topik.",
      attendance: "PRESENT",
      score: 5,
      homework: "Rekam suara 1 menit menceritakan kegiatan pagi di rumah.",
      parentNote:
        "Aisyah sangat percaya diri berbicara di depan teman-teman, pelafalan kosakata sudah jelas.",
    },
    {
      id: "seed-sess-koya-past-2",
      startAt: koyaPast2Start,
      topicSummary: "Describing favorite places with adjectives",
      classNotes: "Permainan tebak tempat favorit menggunakan kata sifat.",
      attendance: "PRESENT",
      score: 5,
      homework: "Tulis 5 kalimat tentang tempat wisata favorit di Bandung.",
      parentNote:
        "Kosakata baru seperti cozy, crowded, dan peaceful langsung dipakai dengan tepat oleh Aisyah.",
    },
  ]) {
    const endAt = new Date(s.startAt.getTime() + HOUR_MS);
    await prisma.classSession.upsert({
      where: { id: s.id },
      update: {},
      create: {
        id: s.id,
        programId: koyaGroupSpeaking.id,
        tutorId: nadiaTutor.id,
        startAt: s.startAt,
        endAt,
        status: "COMPLETED",
        topicSummary: s.topicSummary,
        classNotes: s.classNotes,
        completedAt: endAt,
      },
    });
    await prisma.sessionAttendanceReport.upsert({
      where: { sessionId_childId: { sessionId: s.id, childId: childAisyah.id } },
      update: {},
      create: {
        id: `seed-rep-${s.id}`,
        sessionId: s.id,
        enrollmentId: enrAisyahEnglish.id,
        childId: childAisyah.id,
        attendance: s.attendance,
        comprehensionScore: s.score,
        homework: s.homework,
        parentNote: s.parentNote,
      },
    });
  }

  // Enrollment 4: UNPAID invoice ready to test Sandbox VA/QRIS checkout
  const unpaidStart = jakartaDateTimeToUtc(nextWeekdayDateKey(5, 5), 16 * 60);
  const unpaidExpiresAt = new Date(now.getTime() + 24 * HOUR_MS);

  const enrUnpaid = await prisma.enrollment.upsert({
    where: { id: "seed-enr-unpaid-toefl" },
    update: { expiresAt: unpaidExpiresAt, status: "PENDING_PAYMENT" },
    create: {
      id: "seed-enr-unpaid-toefl",
      providerId: koyaProvider.id,
      programId: koyaPrivateToefl.id,
      parentId: rinaParent.id,
      childId: childAisyah.id,
      packageOptionId: koyaPkg4.id,
      status: "PENDING_PAYMENT",
      isTrial: false,
      totalSessions: 4,
      consumedSessions: 0,
      price: 440000,
      startAt: unpaidStart,
      expiresAt: unpaidExpiresAt,
    },
  });

  await prisma.invoice.upsert({
    where: { invoiceNumber: "TRK-INV-SEED-0004" },
    update: { status: "UNPAID", expiresAt: unpaidExpiresAt },
    create: {
      id: "seed-inv-4-unpaid",
      invoiceNumber: "TRK-INV-SEED-0004",
      enrollmentId: enrUnpaid.id,
      providerId: koyaProvider.id,
      parentId: rinaParent.id,
      amount: 440000,
      status: "UNPAID",
      expiresAt: unpaidExpiresAt,
    },
  });

  for (let i = 0; i < 4; i++) {
    const startAt = new Date(unpaidStart.getTime() + i * 7 * DAY_MS);
    await prisma.slotReservation.upsert({
      where: { id: `seed-res-unpaid-${i + 1}` },
      update: { startAt, endAt: new Date(startAt.getTime() + HOUR_MS), expiresAt: unpaidExpiresAt, status: "HELD" },
      create: {
        id: `seed-res-unpaid-${i + 1}`,
        enrollmentId: enrUnpaid.id,
        programId: koyaPrivateToefl.id,
        tutorId: nadiaTutor.id,
        childId: childAisyah.id,
        startAt,
        endAt: new Date(startAt.getTime() + HOUR_MS),
        status: "HELD",
        expiresAt: unpaidExpiresAt,
      },
    });
  }

  // Enrollment 5: AWAITING_VERIFICATION manual transfer invoice (Bimbel Cendekia)
  const manualStart = jakartaDateTimeToUtc(nextWeekdayDateKey(6, 5), 14 * 60);
  const manualExpiresAt = new Date(now.getTime() + 48 * HOUR_MS);

  const enrManual = await prisma.enrollment.upsert({
    where: { id: "seed-enr-manual-cendekia" },
    update: { expiresAt: manualExpiresAt, status: "PENDING_PAYMENT" },
    create: {
      id: "seed-enr-manual-cendekia",
      providerId: cendekiaProvider.id,
      programId: cendekiaPrivateSmp.id,
      parentId: budiParent.id,
      childId: childRaka.id,
      packageOptionId: cendekiaPkg4.id,
      status: "PENDING_PAYMENT",
      isTrial: false,
      totalSessions: 4,
      consumedSessions: 0,
      price: 380000,
      startAt: manualStart,
      expiresAt: manualExpiresAt,
    },
  });

  await prisma.invoice.upsert({
    where: { invoiceNumber: "TRK-INV-SEED-0005" },
    update: { status: "AWAITING_VERIFICATION", expiresAt: manualExpiresAt },
    create: {
      id: "seed-inv-5-manual",
      invoiceNumber: "TRK-INV-SEED-0005",
      enrollmentId: enrManual.id,
      providerId: cendekiaProvider.id,
      parentId: budiParent.id,
      amount: 380000,
      status: "AWAITING_VERIFICATION",
      paymentMethod: "MANUAL_TRANSFER",
      transferProofKey: "transfer-proofs/seed-bukti-transfer.png",
      transferProofUrl: "/api/v1/invoices/seed-inv-5-manual/transfer-proof",
      expiresAt: manualExpiresAt,
    },
  });

  for (let i = 0; i < 4; i++) {
    const startAt = new Date(manualStart.getTime() + i * 7 * DAY_MS);
    await prisma.slotReservation.upsert({
      where: { id: `seed-res-manual-${i + 1}` },
      update: { startAt, endAt: new Date(startAt.getTime() + 90 * 60 * 1000), expiresAt: manualExpiresAt, status: "HELD" },
      create: {
        id: `seed-res-manual-${i + 1}`,
        enrollmentId: enrManual.id,
        programId: cendekiaPrivateSmp.id,
        tutorId: agusTutor.id,
        childId: childRaka.id,
        startAt,
        endAt: new Date(startAt.getTime() + 90 * 60 * 1000),
        status: "HELD",
        expiresAt: manualExpiresAt,
      },
    });
  }

  // 11. Verified Reviews + Rating recalculation
  await prisma.review.upsert({
    where: {
      providerId_parentId: {
        providerId: sariProvider.id,
        parentId: budiParent.id,
      },
    },
    update: {
      rating: 5,
      comment:
        "Ibu Sari sangat telaten menjelaskan konsep dasar Matematika. Laporan belajar setelah kelas membuat kami tenang memantau perkembangan Alya dan Raka.",
      isHidden: false,
    },
    create: {
      id: "seed-rev-sari-budi",
      providerId: sariProvider.id,
      parentId: budiParent.id,
      rating: 5,
      comment:
        "Ibu Sari sangat telaten menjelaskan konsep dasar Matematika. Laporan belajar setelah kelas membuat kami tenang memantau perkembangan Alya dan Raka.",
      isHidden: false,
    },
  });

  await prisma.review.upsert({
    where: {
      providerId_parentId: {
        providerId: koyaProvider.id,
        parentId: rinaParent.id,
      },
    },
    update: {
      rating: 5,
      comment:
        "Aisyah jadi jauh lebih berani bicara Bahasa Inggris di rumah. Metode Miss Nadia menyenangkan dan catatan PR-nya sangat jelas.",
      isHidden: false,
    },
    create: {
      id: "seed-rev-koya-rina",
      providerId: koyaProvider.id,
      parentId: rinaParent.id,
      rating: 5,
      comment:
        "Aisyah jadi jauh lebih berani bicara Bahasa Inggris di rumah. Metode Miss Nadia menyenangkan dan catatan PR-nya sangat jelas.",
      isHidden: false,
    },
  });

  await recalculateProviderRating(prisma, sariProvider.id);
  await recalculateProviderRating(prisma, koyaProvider.id);
  await recalculateProviderRating(prisma, cendekiaProvider.id);

  // 12. Notifications
  const notifDefs = [
    {
      id: "seed-notif-budi-1",
      userId: budiParent.id,
      type: "SESSION_REPORT",
      title: "Laporan Belajar Baru",
      body: 'Laporan belajar Alya untuk "Kelas Grup Matematika SD (Kelas 4–6)" (Terlambat): Soal cerita pengukuran panjang dan berat dalam pecahan.',
      link: `/parent/children/${childAlya.id}`,
      isRead: false,
    },
    {
      id: "seed-notif-budi-2",
      userId: budiParent.id,
      type: "SESSION_REPORT",
      title: "Laporan Belajar Baru",
      body: 'Laporan belajar Raka untuk "Privat Matematika SMP Intensif" (Hadir): Pertidaksamaan linear dan gambar garis bilangan.',
      link: `/parent/children/${childRaka.id}`,
      isRead: true,
      readAt: new Date(now.getTime() - 2 * DAY_MS),
    },
    {
      id: "seed-notif-rina-1",
      userId: rinaParent.id,
      type: "INVOICE_CREATED",
      title: "Tagihan Pendaftaran Terbit",
      body: 'Tagihan TRK-INV-SEED-0004 untuk program "Privat TOEFL Junior & Grammar" menunggu pembayaran.',
      link: "/invoices/seed-inv-4-unpaid",
      isRead: false,
    },
    {
      id: "seed-notif-sari-1",
      userId: sariOwnerUser.id,
      type: "PAYMENT_CONFIRMED",
      title: "Tagihan Telah Lunas",
      body: "Tagihan TRK-INV-SEED-0002 sebesar Rp 360.000 telah lunas (VA_BCA).",
      link: "/provider/enrollments?tab=payments",
      isRead: true,
      readAt: new Date(now.getTime() - 10 * DAY_MS),
    },
    {
      id: "seed-notif-nadia-1",
      userId: nadiaTutorUser.id,
      type: "GENERAL",
      title: "Jadwal Mengajar Pekan Ini",
      body: "Kelas English Speaking Club SD–SMP dijadwalkan Selasa & Kamis pukul 16:00 WIB.",
      link: "/tutor",
      isRead: false,
    },
    {
      id: "seed-notif-agus-1",
      userId: agusOwnerUser.id,
      type: "GENERAL",
      title: "Bukti Transfer Menunggu Verifikasi",
      body: "Bukti transfer manual untuk tagihan TRK-INV-SEED-0005 telah diunggah orang tua.",
      link: "/provider/enrollments?tab=payments",
      isRead: false,
    },
    {
      id: "seed-notif-admin-1",
      userId: adminUser.id,
      type: "GENERAL",
      title: "Pengajuan Verifikasi Baru",
      body: "Bimbel Cendekia Kampung menunggu peninjauan dokumen ijazah.",
      link: "/admin?tab=verifications",
      isRead: false,
    },
  ];

  for (const n of notifDefs) {
    await prisma.notification.upsert({
      where: { id: n.id },
      update: { link: n.link },
      create: n,
    });
  }

  console.log("Seed Terakoya selesai dengan sukses!");
  console.log("Akun demo:");
  console.log("  Admin         : admin@terakoya.id / Admin123!");
  console.log("  Owner (Sari)  : sari.les@terakoya.id / Provider123!");
  console.log("  Owner (Hendro): hendro.english@terakoya.id / Provider123!");
  console.log("  Tutor (Nadia) : tutor.nadia@terakoya.id / Tutor123!");
  console.log("  Owner (Agus)  : agus.bimbel@terakoya.id / Provider123! (PENDING_VERIFICATION)");
  console.log("  Parent (Budi) : budi.ortu@terakoya.id / Parent123!");
  console.log("  Parent (Rina) : rina.ortu@terakoya.id / Parent123!");
}

seed()
  .catch((err) => {
    console.error("Gagal menjalankan seed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
