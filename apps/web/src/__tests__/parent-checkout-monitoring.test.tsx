import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { SandboxSimulatorCard } from "@/components/payment/SandboxSimulatorCard";
import { ReceiptView } from "@/components/payment/ReceiptView";
import { ChildTimeline } from "@/components/monitoring/ChildTimeline";
import { AttendanceStats } from "@/components/monitoring/AttendanceStats";
import {
  TOKEN_STORAGE_KEY,
  apiClient,
  clearStoredTokens,
  setStoredTokens,
} from "@/lib/api-client";
import type {
  InvoiceDetail,
  MonitoringStats,
  MonitoringTimelineItem,
} from "@/lib/types";

const samplePaidInvoice: InvoiceDetail = {
  id: "inv-1",
  invoiceNumber: "TRK-INV-20261227-AB12",
  enrollmentId: "enr-1",
  providerId: "prov-1",
  parentId: "parent-1",
  amount: 320000,
  platformFeePercent: 5,
  platformFeeAmount: 16000,
  netProviderAmount: 304000,
  status: "PAID",
  paymentMethod: "VA_BCA",
  gatewayProvider: "sandbox",
  externalReference: "SBX-VA_BCA-TRK-INV-20261227-AB12-9F0A1B",
  paymentInstructions: null,
  transferProofUrl: null,
  rejectionReason: null,
  expiresAt: "2026-12-28T03:00:00.000Z",
  paidAt: "2026-12-27T04:15:00.000Z",
  refundedAt: null,
  refundReason: null,
  refundReference: null,
  createdAt: "2026-12-27T03:00:00.000Z",
  updatedAt: "2026-12-27T04:15:00.000Z",
  provider: {
    id: "prov-1",
    name: "Rumah Belajar Ibu Sari",
    slug: "rumah-belajar-ibu-sari",
    city: "Sleman",
    district: "Depok",
    verificationStatus: "VERIFIED",
  },
  enrollment: {
    id: "enr-1",
    status: "ACTIVE",
    isTrial: false,
    totalSessions: 4,
    consumedSessions: 0,
    startAt: "2026-12-30T09:00:00.000Z",
    expiresAt: null,
    child: {
      id: "child-1",
      fullName: "Nadia Putri",
      level: "SD",
    },
    program: {
      id: "prog-1",
      title: "Matematika Ceria Kelas 5",
      type: "GROUP",
      level: "SD",
      durationMinutes: 90,
      subject: { id: "sub-1", name: "Matematika", slug: "matematika" },
      tutor: { id: "tutor-1", displayName: "Ibu Sari" },
    },
    packageOption: null,
    trialSession: null,
  },
  receipt: {
    id: "rcp-1",
    receiptNumber: "TRK-RCP-20261227-0001",
    amount: 320000,
    paymentMethod: "VA_BCA",
    issuedAt: "2026-12-27T04:15:00.000Z",
    notes: "Pembayaran online terverifikasi otomatis.",
  },
};

const sampleTimelineItems: MonitoringTimelineItem[] = [
  {
    id: "rep-1",
    sessionId: "sess-1",
    enrollmentId: "enr-1",
    sessionDate: "2026-12-20T09:00:00.000Z",
    startAt: "2026-12-20T09:00:00.000Z",
    endAt: "2026-12-20T10:30:00.000Z",
    sessionStatus: "COMPLETED",
    attendance: "PRESENT",
    comprehensionScore: 4,
    homework: "Latihan pecahan halaman 12 nomor 1 sampai 5",
    parentNote: "Nadia aktif menjawab soal di papan tulis.",
    topicSummary: "Operasi Pecahan Campuran",
    classNotes: null,
    program: {
      id: "prog-1",
      title: "Matematika Ceria Kelas 5",
      type: "GROUP",
      level: "SD",
      subject: { id: "sub-1", name: "Matematika", slug: "matematika" },
      provider: {
        id: "prov-1",
        name: "Rumah Belajar Ibu Sari",
        slug: "rumah-belajar-ibu-sari",
        city: "Sleman",
        district: "Depok",
      },
    },
    tutor: { id: "tutor-1", displayName: "Ibu Sari" },
    createdAt: "2026-12-20T11:00:00.000Z",
    updatedAt: "2026-12-20T11:00:00.000Z",
  },
  {
    id: "rep-2",
    sessionId: "sess-2",
    enrollmentId: "enr-1",
    sessionDate: "2026-12-29T09:00:00.000Z",
    startAt: "2026-12-29T09:00:00.000Z",
    endAt: "2026-12-29T10:30:00.000Z",
    sessionStatus: "RESCHEDULED",
    attendance: "EXCUSED",
    comprehensionScore: null,
    homework: null,
    parentNote:
      "Izin otomatis karena bentrok jadwal saat kelas grup dijadwalkan ulang.",
    topicSummary: null,
    classNotes: null,
    program: {
      id: "prog-1",
      title: "Matematika Ceria Kelas 5",
      type: "GROUP",
      level: "SD",
      subject: { id: "sub-1", name: "Matematika", slug: "matematika" },
      provider: {
        id: "prov-1",
        name: "Rumah Belajar Ibu Sari",
        slug: "rumah-belajar-ibu-sari",
        city: "Sleman",
        district: "Depok",
      },
    },
    tutor: { id: "tutor-1", displayName: "Ibu Sari" },
    createdAt: "2026-12-21T08:00:00.000Z",
    updatedAt: "2026-12-21T08:00:00.000Z",
  },
  {
    id: "rep-3",
    sessionId: "sess-3",
    enrollmentId: "enr-1",
    sessionDate: "2026-12-13T09:00:00.000Z",
    startAt: "2026-12-13T09:00:00.000Z",
    endAt: "2026-12-13T10:30:00.000Z",
    sessionStatus: "COMPLETED",
    attendance: "ABSENT",
    comprehensionScore: null,
    homework: null,
    parentNote: "Tidak hadir tanpa keterangan sebelumnya.",
    topicSummary: "Bangun Ruang Sederhana",
    classNotes: null,
    program: {
      id: "prog-1",
      title: "Matematika Ceria Kelas 5",
      type: "GROUP",
      level: "SD",
      subject: { id: "sub-1", name: "Matematika", slug: "matematika" },
      provider: {
        id: "prov-1",
        name: "Rumah Belajar Ibu Sari",
        slug: "rumah-belajar-ibu-sari",
        city: "Sleman",
        district: "Depok",
      },
    },
    tutor: { id: "tutor-1", displayName: "Ibu Sari" },
    createdAt: "2026-12-13T11:00:00.000Z",
    updatedAt: "2026-12-13T11:00:00.000Z",
  },
];

const sampleStats: MonitoringStats = {
  attendanceRate: 87.5,
  totalRecordedSessions: 9,
  completedSessions: 8,
  avgComprehension: 4.25,
  bySubject: [
    {
      subjectId: "sub-1",
      subjectName: "Matematika",
      subjectSlug: "matematika",
      totalSessions: 5,
      attendanceRate: 80,
      avgComprehension: 4.2,
    },
    {
      subjectId: "sub-2",
      subjectName: "Bahasa Inggris",
      subjectSlug: "bahasa-inggris",
      totalSessions: 4,
      attendanceRate: 100,
      avgComprehension: 4.3,
    },
  ],
};

describe("SandboxSimulatorCard", () => {
  it("renders three simulation buttons and triggers callbacks with outcome", () => {
    const onSimulate = vi.fn();
    render(
      <SandboxSimulatorCard onSimulate={onSimulate} isSimulating={false} />
    );

    const paidBtn = screen.getByRole("button", {
      name: /Simulasikan Bayar Berhasil/i,
    });
    const failedBtn = screen.getByRole("button", {
      name: /Simulasikan Gagal/i,
    });
    const expiredBtn = screen.getByRole("button", {
      name: /Simulasikan Kedaluwarsa/i,
    });

    fireEvent.click(paidBtn);
    expect(onSimulate).toHaveBeenCalledWith("PAID");

    fireEvent.click(failedBtn);
    expect(onSimulate).toHaveBeenCalledWith("FAILED");

    fireEvent.click(expiredBtn);
    expect(onSimulate).toHaveBeenCalledWith("EXPIRED");
    expect(onSimulate).toHaveBeenCalledTimes(3);
  });

  it("disables all simulation buttons while isSimulating is true", () => {
    const onSimulate = vi.fn();
    render(
      <SandboxSimulatorCard onSimulate={onSimulate} isSimulating={true} />
    );

    expect(
      screen.getByRole("button", { name: /Simulasikan Bayar Berhasil/i })
    ).toBeDisabled();
    expect(
      screen.getByRole("button", { name: /Simulasikan Gagal/i })
    ).toBeDisabled();
    expect(
      screen.getByRole("button", { name: /Simulasikan Kedaluwarsa/i })
    ).toBeDisabled();
  });
});

describe("ReceiptView", () => {
  it("renders receipt number, formatted IDR amount, payment method label, and print button", () => {
    const printSpy = vi.spyOn(window, "print").mockImplementation(() => {});
    render(<ReceiptView invoice={samplePaidInvoice} />);

    expect(screen.getByText("TRK-RCP-20261227-0001")).toBeInTheDocument();
    expect(screen.getByText("Rp 320.000")).toBeInTheDocument();
    expect(screen.getByText(/Virtual Account BCA/i)).toBeInTheDocument();

    const printButton = screen.getByRole("button", {
      name: /Cetak Kwitansi/i,
    });
    fireEvent.click(printButton);
    expect(printSpy).toHaveBeenCalledTimes(1);

    printSpy.mockRestore();
  });
});

describe("ChildTimeline", () => {
  it("renders attendance badges, topic, comprehension score, homework, and teacher note", () => {
    render(<ChildTimeline items={sampleTimelineItems} />);

    expect(screen.getByText("Hadir")).toBeInTheDocument();
    expect(screen.getByText("Izin")).toBeInTheDocument();
    expect(screen.getByText("Alpha")).toBeInTheDocument();
    expect(screen.getByText("Operasi Pecahan Campuran")).toBeInTheDocument();
    expect(screen.getByText("4/5")).toBeInTheDocument();
    expect(
      screen.getByText("Latihan pecahan halaman 12 nomor 1 sampai 5")
    ).toBeInTheDocument();
    expect(
      screen.getByText("Nadia aktif menjawab soal di papan tulis.")
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "Izin otomatis karena bentrok jadwal saat kelas grup dijadwalkan ulang."
      )
    ).toBeInTheDocument();
  });

  it("renders empty state cleanly when timeline has no entries", () => {
    render(<ChildTimeline items={[]} />);

    expect(
      screen.getByText(/Belum ada laporan sesi/i)
    ).toBeInTheDocument();
  });
});

describe("AttendanceStats", () => {
  it("renders attendance rate percentage, completed sessions count, average comprehension, and subject breakdown", () => {
    render(<AttendanceStats stats={sampleStats} />);

    expect(screen.getByText(/87[,.]5%/)).toBeInTheDocument();
    expect(screen.getByText("8")).toBeInTheDocument();
    expect(screen.getByText(/4[,.]25\/5/)).toBeInTheDocument();
    expect(screen.getByText("Matematika")).toBeInTheDocument();
    expect(screen.getByText("Bahasa Inggris")).toBeInTheDocument();
  });
});

describe("apiClient.fetchBlob", () => {
  it("rejects cross-origin URLs without calling fetch or leaking Authorization", async () => {
    setStoredTokens({ accessToken: "old-token", refreshToken: "ref-token" });
    const fetchSpy = vi.spyOn(globalThis, "fetch");

    await expect(
      apiClient.fetchBlob("https://evil.example/api/v1/invoices/inv-1/transfer-proof")
    ).rejects.toMatchObject({
      code: "CROSS_ORIGIN_BLOCKED",
    });

    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
    clearStoredTokens();
  });

  it("refreshes token on 401 and retries same-origin /api/v1 blob request once", async () => {
    setStoredTokens({ accessToken: "expired-token", refreshToken: "valid-refresh" });
    const pngBytes = new Uint8Array([137, 80, 78, 71]);
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            success: false,
            error: { code: "UNAUTHORIZED", message: "Token kedaluwarsa." },
          }),
          { status: 401, headers: { "Content-Type": "application/json" } }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            success: true,
            data: { accessToken: "fresh-token", refreshToken: "fresh-refresh" },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        )
      )
      .mockResolvedValueOnce(
        new Response(pngBytes, {
          status: 200,
          headers: { "Content-Type": "image/png" },
        })
      );

    const blob = await apiClient.fetchBlob("/api/v1/invoices/inv-1/transfer-proof");
    expect(blob.type).toBe("image/png");
    expect(fetchSpy).toHaveBeenCalledTimes(3);

    const firstUrl = String(fetchSpy.mock.calls[0]?.[0]);
    expect(firstUrl).toMatch(/\/api\/v1\/invoices\/inv-1\/transfer-proof$/);
    expect(firstUrl).not.toContain("/api/v1/api/v1/");

    const retryHeaders = new Headers(fetchSpy.mock.calls[2]?.[1]?.headers);
    expect(retryHeaders.get("Authorization")).toBe("Bearer fresh-token");
    expect(window.localStorage.getItem(TOKEN_STORAGE_KEY)).toContain("fresh-token");

    fetchSpy.mockRestore();
    clearStoredTokens();
  });
});
