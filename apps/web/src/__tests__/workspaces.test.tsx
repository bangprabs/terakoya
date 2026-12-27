import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { SessionReportModal } from "@/components/monitoring/SessionReportModal";
import { FinancePayoutSection } from "@/components/workspace/FinancePayoutSection";
import { ProviderProgramForm } from "@/components/workspace/ProviderProgramForm";
import type {
  ProviderFinanceSummary,
  ProviderTutorItem,
  SubjectItem,
  TutorSessionItem,
} from "@/lib/types";

const sampleSession: TutorSessionItem = {
  id: "sess-101",
  programId: "prog-1",
  tutorId: "tutor-1",
  enrollmentId: null,
  startAt: "2026-12-28T09:00:00.000Z",
  endAt: "2026-12-28T10:30:00.000Z",
  status: "SCHEDULED",
  topicSummary: null,
  classNotes: null,
  cancelReason: null,
  rescheduleReason: null,
  completedAt: null,
  program: {
    id: "prog-1",
    title: "Matematika Ceria Kelas 5",
    type: "GROUP",
    level: "SD",
    durationMinutes: 90,
    maxStudents: 8,
    subject: { id: "sub-1", name: "Matematika", slug: "matematika" },
    provider: {
      id: "prov-1",
      name: "Rumah Belajar Ibu Sari",
      slug: "rumah-belajar-ibu-sari",
    },
  },
  tutor: { id: "tutor-1", displayName: "Ibu Sari" },
  attendanceReports: [],
  roster: [
    {
      childId: "child-1",
      childName: "Nadia Putri",
      childLevel: "SD",
      enrollmentId: "enr-1",
      enrollmentStatus: "ACTIVE",
      isTrial: false,
      totalSessions: 8,
      consumedSessions: 2,
      parentId: "parent-1",
      parentName: "Budi Santoso",
      parentPhone: "081234567890",
      report: null,
    },
    {
      childId: "child-2",
      childName: "Raka Pratama",
      childLevel: "SD",
      enrollmentId: "enr-2",
      enrollmentStatus: "ACTIVE",
      isTrial: true,
      totalSessions: 1,
      consumedSessions: 0,
      parentId: "parent-2",
      parentName: "Dewi Lestari",
      parentPhone: "081298765432",
      report: null,
    },
  ],
};

const baseFinanceSummary: ProviderFinanceSummary = {
  verificationStatus: "PENDING_VERIFICATION",
  canRequestPayout: false,
  bankAccount: {
    bankName: "BCA",
    bankAccountNumber: "1234567890",
    bankAccountHolder: "Sari Wijaya",
  },
  availableBalance: 475000,
  pendingPayout: 100000,
  totalOnlineRevenue: 600000,
  totalOfflineRevenue: 320000,
  totalPlatformFees: 25000,
  totalWithdrawn: 0,
  ledgerEntries: [],
  payoutRequests: [
    {
      id: "pay-1",
      providerId: "prov-1",
      amount: 100000,
      bankName: "BCA",
      bankAccountNumber: "1234567890",
      bankAccountHolder: "Sari Wijaya",
      status: "PENDING",
      transferReference: null,
      rejectionReason: null,
      processedById: null,
      processedAt: null,
      createdAt: "2026-12-26T04:00:00.000Z",
      updatedAt: "2026-12-26T04:00:00.000Z",
    },
  ],
};

const sampleTutors: ProviderTutorItem[] = [
  {
    id: "tutor-1",
    providerId: "prov-1",
    userId: "user-1",
    displayName: "Ibu Sari",
    bio: null,
    education: "S1 Pendidikan Matematika",
    specialties: "Matematika SD",
    isOwnerTutor: true,
    canManageAvailability: true,
    isActive: true,
    email: "sari@example.com",
    fullName: "Sari Wijaya",
    phone: "081234567890",
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
  },
];

const sampleSubjects: SubjectItem[] = [
  {
    id: "sub-1",
    name: "Matematika",
    slug: "matematika",
    description: null,
    isActive: true,
  },
  {
    id: "sub-2",
    name: "Bahasa Inggris",
    slug: "bahasa-inggris",
    description: null,
    isActive: true,
  },
];

describe("SessionReportModal", () => {
  it("renders roster, fills report fields, and submits exact payload", async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    const onClose = vi.fn();

    render(
      <SessionReportModal
        open={true}
        onClose={onClose}
        session={sampleSession}
        onSubmit={onSubmit}
      />
    );

    expect(screen.getByText("Nadia Putri")).toBeInTheDocument();
    expect(screen.getByText("Raka Pratama")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Ringkasan Materi/i), {
      target: { value: "Perkalian Pecahan" },
    });
    fireEvent.change(screen.getByLabelText(/Catatan Umum Kelas/i), {
      target: { value: "Kelas berjalan tertib dan fokus." },
    });

    // Raka: select Terlambat (LATE), score 5, homework, parentNote
    fireEvent.click(
      screen.getByRole("button", { name: /Raka Pratama: Terlambat/i })
    );
    fireEvent.click(
      screen.getByRole("button", { name: /Nadia Putri: Skor pemahaman 4/i })
    );
    fireEvent.change(screen.getByLabelText(/Tugas \/ PR untuk Nadia Putri/i), {
      target: { value: "Latihan halaman 15" },
    });
    fireEvent.change(
      screen.getByLabelText(/Catatan Orang Tua untuk Nadia Putri/i),
      { target: { value: "Sangat teliti saat berhitung." } }
    );

    fireEvent.click(
      screen.getByRole("button", { name: /Simpan Laporan Sesi/i })
    );

    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalledTimes(1);
    });

    expect(onSubmit).toHaveBeenCalledWith({
      topicSummary: "Perkalian Pecahan",
      classNotes: "Kelas berjalan tertib dan fokus.",
      reports: [
        {
          childId: "child-1",
          enrollmentId: "enr-1",
          attendance: "PRESENT",
          comprehensionScore: 4,
          homework: "Latihan halaman 15",
          parentNote: "Sangat teliti saat berhitung.",
        },
        {
          childId: "child-2",
          enrollmentId: "enr-2",
          attendance: "LATE",
          comprehensionScore: null,
          homework: null,
          parentNote: null,
        },
      ],
    });
  });
});

describe("FinancePayoutSection", () => {
  it("disables payout submission and shows notice when provider is not verified", () => {
    const onRequestPayout = vi.fn().mockResolvedValue(undefined);

    render(
      <FinancePayoutSection
        summary={baseFinanceSummary}
        onRequestPayout={onRequestPayout}
      />
    );

    expect(
      screen.getByText(/Verifikasi akun terlebih dahulu untuk menarik dana/i)
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Ajukan Penarikan Dana/i })
    ).toBeDisabled();
    expect(screen.getByText("Diproses")).toBeInTheDocument();
  });

  it("enables payout submission when verified and availableBalance > 0", async () => {
    const onRequestPayout = vi.fn().mockResolvedValue(undefined);

    render(
      <FinancePayoutSection
        summary={{
          ...baseFinanceSummary,
          verificationStatus: "VERIFIED",
          canRequestPayout: true,
        }}
        onRequestPayout={onRequestPayout}
      />
    );

    const submitButton = screen.getByRole("button", {
      name: /Ajukan Penarikan Dana/i,
    });
    expect(submitButton).not.toBeDisabled();

    fireEvent.change(screen.getByLabelText(/Nominal Penarikan/i), {
      target: { value: "250000" },
    });
    fireEvent.click(submitButton);

    await waitFor(() => {
      expect(onRequestPayout).toHaveBeenCalledWith({
        amount: 250000,
        bankName: "BCA",
        bankAccountNumber: "1234567890",
        bankAccountHolder: "Sari Wijaya",
      });
    });
    await waitFor(() => {
      expect(screen.getByLabelText(/Nominal Penarikan/i)).toHaveValue(null);
    });
  });

  it("keeps entered payout amount when onRequestPayout rejects", async () => {
    const onRequestPayout = vi
      .fn()
      .mockRejectedValue(new Error("Saldo belum sinkron"));

    render(
      <FinancePayoutSection
        summary={{
          ...baseFinanceSummary,
          verificationStatus: "VERIFIED",
          canRequestPayout: true,
        }}
        onRequestPayout={onRequestPayout}
      />
    );

    const amountInput = screen.getByLabelText(/Nominal Penarikan/i);
    fireEvent.change(amountInput, { target: { value: "250000" } });
    fireEvent.click(
      screen.getByRole("button", { name: /Ajukan Penarikan Dana/i })
    );

    await waitFor(() => {
      expect(onRequestPayout).toHaveBeenCalledTimes(1);
    });
    expect(amountInput).toHaveValue(250000);
  });

  it("renders PLATFORM_FEE and REFUND_REVERSAL_FEE neutrally without green + balance styling", () => {
    render(
      <FinancePayoutSection
        summary={{
          ...baseFinanceSummary,
          ledgerEntries: [
            {
              id: "led-credit",
              providerId: "prov-1",
              invoiceId: "inv-1",
              payoutRequestId: null,
              type: "NET_PROVIDER_CREDIT",
              amount: 475000,
              description: "Pendapatan bersih tagihan TRK-001",
              createdAt: "2026-12-26T05:00:00.000Z",
              invoice: { id: "inv-1", invoiceNumber: "TRK-001" },
              payoutRequest: null,
            },
            {
              id: "led-fee",
              providerId: "prov-1",
              invoiceId: "inv-1",
              payoutRequestId: null,
              type: "PLATFORM_FEE",
              amount: 25000,
              description: "Komisi platform 5%",
              createdAt: "2026-12-26T05:00:00.000Z",
              invoice: { id: "inv-1", invoiceNumber: "TRK-001" },
              payoutRequest: null,
            },
            {
              id: "led-fee-rev",
              providerId: "prov-1",
              invoiceId: "inv-2",
              payoutRequestId: null,
              type: "REFUND_REVERSAL_FEE",
              amount: -15000,
              description: "Pengembalian komisi refund",
              createdAt: "2026-12-26T06:00:00.000Z",
              invoice: { id: "inv-2", invoiceNumber: "TRK-002" },
              payoutRequest: null,
            },
          ],
        }}
        onRequestPayout={vi.fn()}
      />
    );

    const creditCell = screen.getByRole("cell", { name: "+Rp 475.000" });
    expect(creditCell).toHaveClass("text-matcha-ink");

    const feeCell = screen.getByRole("cell", { name: "Rp 25.000" });
    expect(feeCell).toHaveClass("text-sumi-muted");
    expect(feeCell).not.toHaveClass("text-matcha-ink");
    expect(screen.queryByRole("cell", { name: "+Rp 25.000" })).not.toBeInTheDocument();

    const revFeeCell = screen.getByRole("cell", { name: "-Rp 15.000" });
    expect(revFeeCell).toHaveClass("text-sumi-muted");
    expect(revFeeCell).not.toHaveClass("text-danger");

    expect(
      screen.getAllByText(/Non-saldo \(komisi platform\)/i)
    ).toHaveLength(2);
  });
});

describe("ProviderProgramForm", () => {
  it("switches cleanly between GROUP and PRIVATE fields and submits valid payloads", async () => {
    const onSubmitGroup = vi.fn().mockResolvedValue(undefined);
    const { unmount } = render(
      <ProviderProgramForm
        tutors={sampleTutors}
        subjects={sampleSubjects}
        onSubmit={onSubmitGroup}
        onCancel={vi.fn()}
      />
    );

    // Defaults to GROUP
    expect(screen.getByLabelText(/Kapasitas Maksimal/i)).toBeInTheDocument();
    expect(screen.getByText(/Jadwal Mingguan/i)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Nama Program/i), {
      target: { value: "Matematika SD Kelas 6" },
    });
    fireEvent.change(screen.getByLabelText(/Harga Paket/i), {
      target: { value: "360000" },
    });
    fireEvent.change(screen.getByLabelText(/Kapasitas Maksimal/i), {
      target: { value: "10" },
    });
    fireEvent.change(screen.getByLabelText(/Jumlah Sesi per Paket/i), {
      target: { value: "8" },
    });

    fireEvent.click(screen.getByRole("button", { name: /Simpan Program/i }));

    await waitFor(() => {
      expect(onSubmitGroup).toHaveBeenCalledTimes(1);
    });

    expect(onSubmitGroup.mock.calls[0][0]).toMatchObject({
      type: "GROUP",
      title: "Matematika SD Kelas 6",
      tutorId: "tutor-1",
      subjectId: "sub-1",
      maxStudents: 10,
      sessionsPerPackage: 8,
      packagePrice: 360000,
    });
    expect(onSubmitGroup.mock.calls[0][0].scheduleRules.length).toBeGreaterThan(
      0
    );
    expect(onSubmitGroup.mock.calls[0][0].packageOptions).toBeUndefined();

    unmount();

    const onSubmitPrivate = vi.fn().mockResolvedValue(undefined);
    render(
      <ProviderProgramForm
        tutors={sampleTutors}
        subjects={sampleSubjects}
        onSubmit={onSubmitPrivate}
        onCancel={vi.fn()}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: /Privat 1-on-1/i }));
    expect(screen.queryByLabelText(/Kapasitas Maksimal/i)).not.toBeInTheDocument();
    expect(screen.getByText(/Pilihan Paket Privat/i)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Nama Program/i), {
      target: { value: "Privat Bahasa Inggris" },
    });
    fireEvent.change(screen.getByLabelText(/Mata Pelajaran/i), {
      target: { value: "sub-2" },
    });

    // Enable 1x & 4x presets and set price for 4x
    fireEvent.click(screen.getByRole("button", { name: /Tambah Paket 1x/i }));
    fireEvent.change(screen.getByLabelText(/Harga Paket 4x Pertemuan/i), {
      target: { value: "400000" },
    });

    fireEvent.click(screen.getByRole("button", { name: /Simpan Program/i }));

    await waitFor(() => {
      expect(onSubmitPrivate).toHaveBeenCalledTimes(1);
    });

    expect(onSubmitPrivate.mock.calls[0][0]).toMatchObject({
      type: "PRIVATE",
      title: "Privat Bahasa Inggris",
      subjectId: "sub-2",
    });
    expect(onSubmitPrivate.mock.calls[0][0].scheduleRules).toBeUndefined();
    expect(onSubmitPrivate.mock.calls[0][0].packageOptions).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ sessionCount: 4, price: 400000 }),
        expect.objectContaining({ sessionCount: 1 }),
      ])
    );
  });
});
