"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2,
  Eye,
  EyeOff,
  FileText,
  Plus,
  RotateCcw,
  Save,
  Star,
  XCircle,
} from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { RoleGuard } from "@/components/layout/RoleGuard";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Input,
  LoadingState,
  Modal,
  StatusBadge,
  Textarea,
} from "@/components/ui";
import { BlobDocumentModal } from "@/components/workspace/BlobDocumentModal";
import { ApiClientError, apiClient } from "@/lib/api-client";
import {
  VERIFICATION_DOC_TYPE_LABELS,
  formatDateTimeWib,
  formatFileSize,
  formatIdr,
  getPaymentMethodLabel,
} from "@/lib/labels";
import type {
  AdminPayoutItem,
  AdminReviewItem,
  AdminVerificationItem,
  InvoiceDetail,
  InvoiceListItem,
  InvoiceStatus,
  PaginationMeta,
  PayoutStatus,
  PlatformSettings,
  SubjectItem,
  VerificationDocumentItem,
  VerificationStatus,
} from "@/lib/types";

type AdminTab =
  | "verifications"
  | "payouts"
  | "refunds"
  | "settings"
  | "reviews";

const PAGE_LIMIT = 20;

const TABS: Array<{ key: AdminTab; label: string }> = [
  { key: "verifications", label: "Verifikasi Penyedia" },
  { key: "payouts", label: "Pencairan Dana" },
  { key: "refunds", label: "Refund Tagihan" },
  { key: "settings", label: "Mapel & Pengaturan" },
  { key: "reviews", label: "Moderasi Ulasan" },
];

function AdminWorkspaceContent() {
  const [activeTab, setActiveTab] = useState<AdminTab>("verifications");

  useEffect(() => {
    if (typeof window === "undefined") return;
    const raw = new URLSearchParams(window.location.search).get("tab");
    if (
      raw === "verifications" ||
      raw === "payouts" ||
      raw === "refunds" ||
      raw === "settings" ||
      raw === "reviews"
    ) {
      setActiveTab(raw);
    }
  }, []);

  // Shared preview doc modal
  const [previewDoc, setPreviewDoc] = useState<{
    doc: VerificationDocumentItem;
    providerName: string;
  } | null>(null);

  // ---------------- TAB 1: VERIFICATIONS ----------------
  const [verifStatus, setVerifStatus] = useState<VerificationStatus | "ALL">(
    "PENDING_VERIFICATION"
  );
  const [verifPage, setVerifPage] = useState(1);
  const [verifMeta, setVerifMeta] = useState<PaginationMeta | null>(null);
  const [verifications, setVerifications] = useState<AdminVerificationItem[]>(
    []
  );
  const [loadingVerif, setLoadingVerif] = useState(true);
  const [verifError, setVerifError] = useState<string | null>(null);
  const [verifActionError, setVerifActionError] = useState<string | null>(null);
  const [verifFeedback, setVerifFeedback] = useState<string | null>(null);
  const [processingVerifId, setProcessingVerifId] = useState<string | null>(
    null
  );
  const [rejectVerifTarget, setRejectVerifTarget] =
    useState<AdminVerificationItem | null>(null);
  const [rejectVerifReason, setRejectVerifReason] = useState("");
  const [rejectVerifError, setRejectVerifError] = useState<string | null>(null);

  const loadVerifications = useCallback(async () => {
    setLoadingVerif(true);
    setVerifError(null);
    try {
      const { items, meta } = await apiClient.getPaginated<
        AdminVerificationItem[]
      >("/admin/verifications", {
        query: { status: verifStatus, page: verifPage, limit: PAGE_LIMIT },
      });
      setVerifications(items);
      setVerifMeta(
        meta ?? { page: verifPage, limit: PAGE_LIMIT, total: items.length }
      );
    } catch (err) {
      setVerifError(
        err instanceof ApiClientError
          ? err.message
          : "Gagal memuat daftar verifikasi penyedia."
      );
    } finally {
      setLoadingVerif(false);
    }
  }, [verifStatus, verifPage]);

  // ---------------- TAB 2: PAYOUTS ----------------
  const [payoutStatus, setPayoutStatus] = useState<PayoutStatus | "ALL">("ALL");
  const [payoutPage, setPayoutPage] = useState(1);
  const [payoutMeta, setPayoutMeta] = useState<PaginationMeta | null>(null);
  const [payouts, setPayouts] = useState<AdminPayoutItem[]>([]);
  const [loadingPayouts, setLoadingPayouts] = useState(false);
  const [payoutError, setPayoutError] = useState<string | null>(null);
  const [payoutFeedback, setPayoutFeedback] = useState<string | null>(null);
  const [completePayoutTarget, setCompletePayoutTarget] =
    useState<AdminPayoutItem | null>(null);
  const [transferRef, setTransferRef] = useState("");
  const [rejectPayoutTarget, setRejectPayoutTarget] =
    useState<AdminPayoutItem | null>(null);
  const [rejectPayoutReason, setRejectPayoutReason] = useState("");
  const [processingPayout, setProcessingPayout] = useState(false);
  const [payoutModalError, setPayoutModalError] = useState<string | null>(null);

  const loadPayouts = useCallback(async () => {
    setLoadingPayouts(true);
    setPayoutError(null);
    try {
      const { items, meta } = await apiClient.getPaginated<AdminPayoutItem[]>(
        "/admin/payouts",
        {
          query: { status: payoutStatus, page: payoutPage, limit: PAGE_LIMIT },
        }
      );
      setPayouts(items);
      setPayoutMeta(
        meta ?? { page: payoutPage, limit: PAGE_LIMIT, total: items.length }
      );
    } catch (err) {
      setPayoutError(
        err instanceof ApiClientError
          ? err.message
          : "Gagal memuat daftar pencairan dana."
      );
    } finally {
      setLoadingPayouts(false);
    }
  }, [payoutStatus, payoutPage]);

  // ---------------- TAB 3: REFUNDS ----------------
  const [invoiceFilter, setInvoiceFilter] = useState<InvoiceStatus | "ALL">(
    "PAID"
  );
  const [refundPage, setRefundPage] = useState(1);
  const [refundMeta, setRefundMeta] = useState<PaginationMeta | null>(null);
  const [invoices, setInvoices] = useState<InvoiceListItem[]>([]);
  const [loadingInvoices, setLoadingInvoices] = useState(false);
  const [refundError, setRefundError] = useState<string | null>(null);
  const [refundFeedback, setRefundFeedback] = useState<string | null>(null);
  const [refundModalInvoice, setRefundModalInvoice] =
    useState<InvoiceListItem | null>(null);
  const [refundDetail, setRefundDetail] = useState<InvoiceDetail | null>(null);
  const [loadingRefundDetail, setLoadingRefundDetail] = useState(false);
  const [refundReason, setRefundReason] = useState("");
  const [processingRefund, setProcessingRefund] = useState(false);
  const [refundModalError, setRefundModalError] = useState<string | null>(null);

  const loadInvoices = useCallback(async () => {
    setLoadingInvoices(true);
    setRefundError(null);
    try {
      const { items, meta } = await apiClient.getPaginated<InvoiceListItem[]>(
        "/invoices",
        {
          query: {
            page: refundPage,
            limit: PAGE_LIMIT,
            ...(invoiceFilter !== "ALL" ? { status: invoiceFilter } : {}),
          },
        }
      );
      setInvoices(items);
      setRefundMeta(
        meta ?? { page: refundPage, limit: PAGE_LIMIT, total: items.length }
      );
    } catch (err) {
      setRefundError(
        err instanceof ApiClientError
          ? err.message
          : "Gagal memuat daftar tagihan."
      );
    } finally {
      setLoadingInvoices(false);
    }
  }, [invoiceFilter, refundPage]);

  // ---------------- TAB 4: SUBJECTS & SETTINGS ----------------
  const [subjects, setSubjects] = useState<SubjectItem[]>([]);
  const [settings, setSettings] = useState<PlatformSettings | null>(null);
  const [loadingMaster, setLoadingMaster] = useState(false);
  const [masterError, setMasterError] = useState<string | null>(null);
  const [masterFeedback, setMasterFeedback] = useState<string | null>(null);

  const [feePercent, setFeePercent] = useState("5");
  const [expiryHours, setExpiryHours] = useState("24");
  const [manualHours, setManualHours] = useState("48");
  const [savingSettings, setSavingSettings] = useState(false);

  const [newSubjectName, setNewSubjectName] = useState("");
  const [newSubjectDesc, setNewSubjectDesc] = useState("");
  const [savingSubject, setSavingSubject] = useState(false);
  const [editingSubject, setEditingSubject] = useState<SubjectItem | null>(
    null
  );
  const [editSubjectName, setEditSubjectName] = useState("");
  const [editSubjectDesc, setEditSubjectDesc] = useState("");
  const [editSubjectActive, setEditSubjectActive] = useState(true);
  const [editSubjectError, setEditSubjectError] = useState<string | null>(null);

  const loadMasterData = useCallback(async () => {
    setLoadingMaster(true);
    setMasterError(null);
    try {
      const [subs, cfg] = await Promise.all([
        apiClient.get<SubjectItem[]>("/admin/subjects"),
        apiClient.get<PlatformSettings>("/admin/settings"),
      ]);
      setSubjects(subs);
      setSettings(cfg);
      setFeePercent(String(cfg.platformFeePercent));
      setExpiryHours(String(cfg.invoiceExpiryHours));
      setManualHours(String(cfg.manualVerificationHours));
    } catch (err) {
      setMasterError(
        err instanceof ApiClientError
          ? err.message
          : "Gagal memuat mata pelajaran dan pengaturan platform."
      );
    } finally {
      setLoadingMaster(false);
    }
  }, []);

  // ---------------- TAB 5: REVIEWS ----------------
  const [reviewVisibility, setReviewVisibility] = useState<
    "ALL" | "VISIBLE" | "HIDDEN"
  >("ALL");
  const [reviewPage, setReviewPage] = useState(1);
  const [reviewMeta, setReviewMeta] = useState<PaginationMeta | null>(null);
  const [reviews, setReviews] = useState<AdminReviewItem[]>([]);
  const [loadingReviews, setLoadingReviews] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [reviewFeedback, setReviewFeedback] = useState<string | null>(null);
  const [moderateTarget, setModerateTarget] = useState<AdminReviewItem | null>(
    null
  );
  const [moderateReason, setModerateReason] = useState("");
  const [moderating, setModerating] = useState(false);
  const [moderateError, setModerateError] = useState<string | null>(null);

  const loadReviews = useCallback(async () => {
    setLoadingReviews(true);
    setReviewError(null);
    try {
      const { items, meta } = await apiClient.getPaginated<AdminReviewItem[]>(
        "/admin/reviews",
        {
          query: {
            page: reviewPage,
            limit: PAGE_LIMIT,
            ...(reviewVisibility === "HIDDEN"
              ? { isHidden: true }
              : reviewVisibility === "VISIBLE"
                ? { isHidden: false }
                : {}),
          },
        }
      );
      setReviews(items);
      setReviewMeta(
        meta ?? { page: reviewPage, limit: PAGE_LIMIT, total: items.length }
      );
    } catch (err) {
      setReviewError(
        err instanceof ApiClientError
          ? err.message
          : "Gagal memuat daftar ulasan."
      );
    } finally {
      setLoadingReviews(false);
    }
  }, [reviewVisibility, reviewPage]);

  // Load data when active tab changes
  useEffect(() => {
    if (activeTab === "verifications") {
      loadVerifications();
    } else if (activeTab === "payouts") {
      loadPayouts();
    } else if (activeTab === "refunds") {
      loadInvoices();
    } else if (activeTab === "settings") {
      loadMasterData();
    } else if (activeTab === "reviews") {
      loadReviews();
    }
  }, [
    activeTab,
    loadVerifications,
    loadPayouts,
    loadInvoices,
    loadMasterData,
    loadReviews,
  ]);

  // Handlers: Verifications
  const handleApproveVerification = async (item: AdminVerificationItem) => {
    setProcessingVerifId(item.id);
    setVerifFeedback(null);
    setVerifActionError(null);
    try {
      await apiClient.post(`/admin/verifications/${item.id}/decision`, {
        decision: "APPROVE",
      });
      setVerifFeedback(`Penyedia "${item.name}" berhasil diverifikasi.`);
      await loadVerifications();
    } catch (err) {
      setVerifActionError(
        err instanceof ApiClientError
          ? err.message
          : "Gagal menyetujui verifikasi."
      );
    } finally {
      setProcessingVerifId(null);
    }
  };

  const handleRejectVerification = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectVerifTarget) return;
    if (!rejectVerifReason.trim()) {
      setRejectVerifError("Alasan penolakan wajib diisi.");
      return;
    }
    setProcessingVerifId(rejectVerifTarget.id);
    setRejectVerifError(null);
    setVerifFeedback(null);
    try {
      await apiClient.post(
        `/admin/verifications/${rejectVerifTarget.id}/decision`,
        {
          decision: "REJECT",
          reason: rejectVerifReason.trim(),
        }
      );
      setVerifFeedback(
        `Pengajuan verifikasi "${rejectVerifTarget.name}" ditolak dengan catatan revisi.`
      );
      setRejectVerifTarget(null);
      setRejectVerifReason("");
      await loadVerifications();
    } catch (err) {
      setRejectVerifError(
        err instanceof ApiClientError
          ? err.message
          : "Gagal menolak verifikasi."
      );
    } finally {
      setProcessingVerifId(null);
    }
  };

  // Handlers: Payouts
  const handleCompletePayout = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!completePayoutTarget) return;
    if (!transferRef.trim()) {
      setPayoutModalError("Nomor referensi transfer wajib diisi.");
      return;
    }
    setProcessingPayout(true);
    setPayoutModalError(null);
    setPayoutFeedback(null);
    try {
      await apiClient.post(
        `/admin/payouts/${completePayoutTarget.id}/decision`,
        {
          decision: "COMPLETED",
          transferReference: transferRef.trim(),
        }
      );
      setPayoutFeedback(
        `Pencairan dana ${formatIdr(completePayoutTarget.amount)} untuk ${completePayoutTarget.provider.name} selesai diproses.`
      );
      setCompletePayoutTarget(null);
      setTransferRef("");
      await loadPayouts();
    } catch (err) {
      setPayoutModalError(
        err instanceof ApiClientError
          ? err.message
          : "Gagal menyelesaikan pencairan dana."
      );
    } finally {
      setProcessingPayout(false);
    }
  };

  const handleRejectPayout = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectPayoutTarget) return;
    if (!rejectPayoutReason.trim()) {
      setPayoutModalError("Alasan penolakan wajib diisi.");
      return;
    }
    setProcessingPayout(true);
    setPayoutModalError(null);
    setPayoutFeedback(null);
    try {
      await apiClient.post(`/admin/payouts/${rejectPayoutTarget.id}/decision`, {
        decision: "REJECTED",
        reason: rejectPayoutReason.trim(),
      });
      setPayoutFeedback(
        `Permintaan pencairan dana ${rejectPayoutTarget.provider.name} ditolak dan saldo dikembalikan.`
      );
      setRejectPayoutTarget(null);
      setRejectPayoutReason("");
      await loadPayouts();
    } catch (err) {
      setPayoutModalError(
        err instanceof ApiClientError
          ? err.message
          : "Gagal menolak pencairan dana."
      );
    } finally {
      setProcessingPayout(false);
    }
  };

  // Handlers: Refunds
  const openRefundModal = async (inv: InvoiceListItem) => {
    setRefundModalInvoice(inv);
    setRefundDetail(null);
    setRefundReason("");
    setRefundModalError(null);
    setLoadingRefundDetail(true);
    try {
      const detail = await apiClient.get<InvoiceDetail>(`/invoices/${inv.id}`);
      setRefundDetail(detail);
    } catch (err) {
      setRefundModalError(
        err instanceof ApiClientError
          ? err.message
          : "Gagal memuat detail kelayakan refund."
      );
    } finally {
      setLoadingRefundDetail(false);
    }
  };

  const handleExecuteRefund = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!refundModalInvoice) return;
    if (!refundReason.trim()) {
      setRefundModalError("Alasan refund wajib diisi.");
      return;
    }
    setProcessingRefund(true);
    setRefundModalError(null);
    setRefundFeedback(null);
    try {
      await apiClient.post(`/admin/invoices/${refundModalInvoice.id}/refund`, {
        reason: refundReason.trim(),
      });
      setRefundFeedback(
        `Refund penuh untuk tagihan ${refundModalInvoice.invoiceNumber} berhasil diproses.`
      );
      setRefundModalInvoice(null);
      setRefundDetail(null);
      await loadInvoices();
    } catch (err) {
      setRefundModalError(
        err instanceof ApiClientError
          ? err.message
          : "Gagal memproses refund tagihan."
      );
    } finally {
      setProcessingRefund(false);
    }
  };

  // Handlers: Subjects & Settings
  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    setMasterError(null);
    setMasterFeedback(null);
    try {
      const updated = await apiClient.patch<PlatformSettings>(
        "/admin/settings",
        {
          platformFeePercent: Number(feePercent),
          invoiceExpiryHours: Math.round(Number(expiryHours)),
          manualVerificationHours: Math.round(Number(manualHours)),
        }
      );
      setSettings(updated);
      setFeePercent(String(updated.platformFeePercent));
      setExpiryHours(String(updated.invoiceExpiryHours));
      setManualHours(String(updated.manualVerificationHours));
      setMasterFeedback("Pengaturan platform berhasil disimpan.");
    } catch (err) {
      setMasterError(
        err instanceof ApiClientError
          ? err.message
          : "Gagal menyimpan pengaturan platform."
      );
    } finally {
      setSavingSettings(false);
    }
  };

  const handleCreateSubject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSubjectName.trim()) return;
    setSavingSubject(true);
    setMasterError(null);
    setMasterFeedback(null);
    try {
      const created = await apiClient.post<SubjectItem>("/admin/subjects", {
        name: newSubjectName.trim(),
        description: newSubjectDesc.trim() || null,
        isActive: true,
      });
      setSubjects((prev) =>
        [...prev, created].sort((a, b) => a.name.localeCompare(b.name, "id"))
      );
      setNewSubjectName("");
      setNewSubjectDesc("");
      setMasterFeedback(`Mata pelajaran "${created.name}" berhasil ditambahkan.`);
    } catch (err) {
      setMasterError(
        err instanceof ApiClientError
          ? err.message
          : "Gagal menambahkan mata pelajaran."
      );
    } finally {
      setSavingSubject(false);
    }
  };

  const handleUpdateSubject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingSubject) return;
    setSavingSubject(true);
    setEditSubjectError(null);
    setMasterFeedback(null);
    try {
      const updated = await apiClient.patch<SubjectItem>(
        `/admin/subjects/${editingSubject.id}`,
        {
          name: editSubjectName.trim(),
          description: editSubjectDesc.trim() || null,
          isActive: editSubjectActive,
        }
      );
      setSubjects((prev) =>
        prev
          .map((s) => (s.id === updated.id ? updated : s))
          .sort((a, b) => a.name.localeCompare(b.name, "id"))
      );
      setEditingSubject(null);
      setMasterFeedback(`Mata pelajaran "${updated.name}" diperbarui.`);
    } catch (err) {
      setEditSubjectError(
        err instanceof ApiClientError
          ? err.message
          : "Gagal memperbarui mata pelajaran."
      );
    } finally {
      setSavingSubject(false);
    }
  };

  // Handlers: Reviews
  const handleModerateReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!moderateTarget) return;
    setModerating(true);
    setModerateError(null);
    setReviewFeedback(null);
    const nextHidden = !moderateTarget.isHidden;
    try {
      await apiClient.patch(`/admin/reviews/${moderateTarget.id}/moderate`, {
        isHidden: nextHidden,
        reason: moderateReason.trim() || null,
      });
      setReviewFeedback(
        nextHidden
          ? "Ulasan disembunyikan dari publik dan rating penyedia dihitung ulang."
          : "Ulasan ditampilkan kembali dan rating penyedia dihitung ulang."
      );
      setModerateTarget(null);
      setModerateReason("");
      await loadReviews();
    } catch (err) {
      setModerateError(
        err instanceof ApiClientError
          ? err.message
          : "Gagal memoderasi ulasan."
      );
    } finally {
      setModerating(false);
    }
  };

  const refundEligible =
    refundDetail !== null &&
    refundDetail.status === "PAID" &&
    refundDetail.enrollment.consumedSessions === 0;

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6 md:py-10">
      <div className="space-y-1">
        <h1 className="font-serif text-3xl font-semibold text-sumi">
          Panel Admin Platform
        </h1>
        <p className="text-sm text-sumi-muted">
          Tinjau kredensial penyedia les, proses pencairan dana, kelola refund
          tagihan, atur master mata pelajaran, dan moderasi ulasan orang tua.
        </p>
      </div>

      {/* Tablist */}
      <div
        role="tablist"
        aria-label="Bagian administrasi platform"
        className="flex flex-wrap gap-2 border-b border-sand-line pb-3"
      >
        {TABS.map((tab) => {
          const active = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveTab(tab.key)}
              className={`min-h-[44px] rounded-lg border px-4 py-2 text-sm font-semibold transition-colors ${
                active
                  ? "border-sumi bg-sumi text-warm"
                  : "border-sand-border bg-warm text-sumi hover:bg-sand"
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: VERIFICATIONS */}
      {activeTab === "verifications" ? (
        <div role="tabpanel" className="space-y-4">
          <div className="flex flex-wrap gap-2">
            {(
              [
                { value: "PENDING_VERIFICATION", label: "Menunggu Verifikasi" },
                { value: "VERIFIED", label: "Terverifikasi" },
                { value: "REJECTED", label: "Perlu Revisi" },
                { value: "UNVERIFIED", label: "Belum Diajukan" },
                { value: "ALL", label: "Semua" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => {
                  setVerifStatus(opt.value);
                  setVerifPage(1);
                }}
                className={`min-h-[44px] rounded-lg border px-3.5 py-2 text-xs font-semibold ${
                  verifStatus === opt.value
                    ? "border-terracotta bg-terracotta text-warm"
                    : "border-sand-border bg-warm text-sumi hover:bg-sand"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {verifFeedback ? (
            <p
              role="status"
              className="rounded-lg border border-matcha/30 bg-matcha-tint px-4 py-3 text-sm font-medium text-matcha-ink"
            >
              {verifFeedback}
            </p>
          ) : null}
          {verifActionError ? (
            <p
              role="alert"
              className="rounded-lg border border-danger/30 bg-danger-tint px-4 py-3 text-sm font-medium text-danger"
            >
              {verifActionError}
            </p>
          ) : null}

          {loadingVerif ? (
            <LoadingState label="Memuat pengajuan verifikasi..." />
          ) : verifError ? (
            <ErrorState message={verifError} onRetry={loadVerifications} />
          ) : verifications.length === 0 ? (
            <EmptyState
              title="Tidak ada data verifikasi pada filter ini"
              description="Pengajuan dokumen dari pemilik tempat les akan muncul di sini."
            />
          ) : (
            <ul className="space-y-4">
              {verifications.map((item) => (
                <li key={item.id}>
                  <Card className="space-y-4">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <StatusBadge
                            status={item.verificationStatus}
                            domain="verification"
                          />
                          <Badge tone={item.isPublished ? "matcha" : "neutral"}>
                            {item.isPublished ? "Publik" : "Draft"}
                          </Badge>
                        </div>
                        <h2 className="font-serif text-xl font-semibold text-sumi">
                          {item.name}
                        </h2>
                        <p className="text-sm text-sumi-muted">
                          Pemilik: {item.owner.fullName} ({item.owner.email})
                          {item.owner.phone ? `, ${item.owner.phone}` : ""}
                        </p>
                        <p className="text-xs text-sumi-stone">
                          {item.district}, {item.city}
                          {item.educationBackground
                            ? ` / ${item.educationBackground}`
                            : ""}
                        </p>
                      </div>
                    </div>

                    {item.rejectionReason ? (
                      <p className="rounded-lg bg-danger-tint px-3.5 py-2 text-xs text-danger">
                        Alasan penolakan sebelumnya: {item.rejectionReason}
                      </p>
                    ) : null}

                    {/* Documents */}
                    <div className="space-y-2">
                      <p className="text-xs font-semibold text-sumi-stone">
                        Dokumen Kredensial ({item.verificationDocuments.length})
                      </p>
                      {item.verificationDocuments.length === 0 ? (
                        <p className="text-xs text-sumi-muted">
                          Belum ada dokumen yang diunggah.
                        </p>
                      ) : (
                        <div className="flex flex-wrap gap-2">
                          {item.verificationDocuments.map((doc) => (
                            <Button
                              key={doc.id}
                              variant="outline"
                              size="sm"
                              onClick={() =>
                                setPreviewDoc({ doc, providerName: item.name })
                              }
                            >
                              <FileText className="h-4 w-4" aria-hidden="true" />
                              <span>
                                {VERIFICATION_DOC_TYPE_LABELS[doc.docType]} (
                                {formatFileSize(doc.sizeBytes)})
                              </span>
                            </Button>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap gap-2.5 border-t border-sand-line pt-3">
                      <Button
                        size="sm"
                        loading={processingVerifId === item.id}
                        disabled={processingVerifId === item.id}
                        onClick={() => handleApproveVerification(item)}
                      >
                        <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                        Setujui Verifikasi
                      </Button>
                      <Button
                        variant="danger"
                        size="sm"
                        disabled={processingVerifId === item.id}
                        onClick={() => {
                          setRejectVerifTarget(item);
                          setRejectVerifReason("");
                          setRejectVerifError(null);
                        }}
                      >
                        <XCircle className="h-4 w-4" aria-hidden="true" />
                        Tolak dengan Alasan
                      </Button>
                    </div>
                  </Card>
                </li>
              ))}
            </ul>
          )}

          {!loadingVerif &&
          !verifError &&
          verifMeta &&
          verifMeta.total > verifMeta.limit ? (
            <div className="flex items-center justify-between border-t border-sand-line pt-4">
              <p className="text-xs text-sumi-stone">
                Halaman {verifMeta.page} dari{" "}
                {Math.max(1, Math.ceil(verifMeta.total / verifMeta.limit))}
              </p>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={verifPage <= 1}
                  onClick={() => setVerifPage((p) => Math.max(1, p - 1))}
                >
                  Sebelumnya
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={
                    verifPage >= Math.ceil(verifMeta.total / verifMeta.limit)
                  }
                  onClick={() => setVerifPage((p) => p + 1)}
                >
                  Berikutnya
                </Button>
              </div>
            </div>
          ) : null}
        </div>
      ) : null}

      {/* TAB 2: PAYOUTS */}
      {activeTab === "payouts" ? (
        <div role="tabpanel" className="space-y-4">
          <div className="flex flex-wrap gap-2">
            {(
              [
                { value: "ALL", label: "Semua" },
                { value: "PENDING", label: "Diproses" },
                { value: "COMPLETED", label: "Selesai" },
                { value: "REJECTED", label: "Ditolak" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => {
                  setPayoutStatus(opt.value);
                  setPayoutPage(1);
                }}
                className={`min-h-[44px] rounded-lg border px-3.5 py-2 text-xs font-semibold ${
                  payoutStatus === opt.value
                    ? "border-terracotta bg-terracotta text-warm"
                    : "border-sand-border bg-warm text-sumi hover:bg-sand"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {payoutFeedback ? (
            <p
              role="status"
              className="rounded-lg border border-matcha/30 bg-matcha-tint px-4 py-3 text-sm font-medium text-matcha-ink"
            >
              {payoutFeedback}
            </p>
          ) : null}

          {loadingPayouts ? (
            <LoadingState label="Memuat permintaan pencairan dana..." />
          ) : payoutError ? (
            <ErrorState message={payoutError} onRetry={loadPayouts} />
          ) : payouts.length === 0 ? (
            <EmptyState
              title="Belum ada permintaan pencairan dana"
              description="Pengajuan payout dari penyedia les terverifikasi akan tampil di sini."
            />
          ) : (
            <ul className="space-y-4">
              {payouts.map((item) => (
                <li key={item.id}>
                  <Card className="space-y-3">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <StatusBadge status={item.status} domain="payout" />
                          <StatusBadge
                            status={item.provider.verificationStatus}
                            domain="verification"
                          />
                        </div>
                        <h2 className="font-serif text-xl font-semibold text-sumi">
                          {item.provider.name}
                        </h2>
                        <p className="text-sm text-sumi-muted">
                          {item.bankName}, {item.bankAccountNumber} a.n.{" "}
                          <strong className="text-sumi">
                            {item.bankAccountHolder}
                          </strong>
                        </p>
                        <p className="text-xs text-sumi-stone">
                          Diajukan {formatDateTimeWib(item.createdAt)}
                        </p>
                      </div>

                      <p className="font-serif text-2xl font-bold text-sumi tabular-nums">
                        {formatIdr(item.amount)}
                      </p>
                    </div>

                    {item.transferReference ? (
                      <p className="rounded-lg bg-matcha-tint px-3.5 py-2 text-xs font-medium text-matcha-ink">
                        Referensi Transfer: {item.transferReference}
                      </p>
                    ) : null}
                    {item.rejectionReason ? (
                      <p className="rounded-lg bg-danger-tint px-3.5 py-2 text-xs font-medium text-danger">
                        Alasan penolakan: {item.rejectionReason}
                      </p>
                    ) : null}

                    {item.status === "PENDING" ? (
                      <div className="flex flex-wrap gap-2.5 border-t border-sand-line pt-3">
                        <Button
                          size="sm"
                          onClick={() => {
                            setCompletePayoutTarget(item);
                            setTransferRef("");
                            setPayoutModalError(null);
                          }}
                        >
                          <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                          Tandai Selesai Transfer
                        </Button>
                        <Button
                          variant="danger"
                          size="sm"
                          onClick={() => {
                            setRejectPayoutTarget(item);
                            setRejectPayoutReason("");
                            setPayoutModalError(null);
                          }}
                        >
                          <XCircle className="h-4 w-4" aria-hidden="true" />
                          Tolak Penarikan
                        </Button>
                      </div>
                    ) : null}
                  </Card>
                </li>
              ))}
            </ul>
          )}

          {!loadingPayouts &&
          !payoutError &&
          payoutMeta &&
          payoutMeta.total > payoutMeta.limit ? (
            <div className="flex items-center justify-between border-t border-sand-line pt-4">
              <p className="text-xs text-sumi-stone">
                Halaman {payoutMeta.page} dari{" "}
                {Math.max(1, Math.ceil(payoutMeta.total / payoutMeta.limit))}
              </p>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={payoutPage <= 1}
                  onClick={() => setPayoutPage((p) => Math.max(1, p - 1))}
                >
                  Sebelumnya
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={
                    payoutPage >= Math.ceil(payoutMeta.total / payoutMeta.limit)
                  }
                  onClick={() => setPayoutPage((p) => p + 1)}
                >
                  Berikutnya
                </Button>
              </div>
            </div>
          ) : null}
        </div>
      ) : null}

      {/* TAB 3: REFUNDS */}
      {activeTab === "refunds" ? (
        <div role="tabpanel" className="space-y-4">
          <div className="flex flex-wrap gap-2">
            {(
              [
                { value: "PAID", label: "Lunas (Cek Refund)" },
                { value: "REFUNDED", label: "Sudah Di-refund" },
                { value: "ALL", label: "Semua Tagihan" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => {
                  setInvoiceFilter(opt.value);
                  setRefundPage(1);
                }}
                className={`min-h-[44px] rounded-lg border px-3.5 py-2 text-xs font-semibold ${
                  invoiceFilter === opt.value
                    ? "border-terracotta bg-terracotta text-warm"
                    : "border-sand-border bg-warm text-sumi hover:bg-sand"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {refundFeedback ? (
            <p
              role="status"
              className="rounded-lg border border-matcha/30 bg-matcha-tint px-4 py-3 text-sm font-medium text-matcha-ink"
            >
              {refundFeedback}
            </p>
          ) : null}

          <p className="rounded-lg border border-sand-line bg-sand/35 px-4 py-2.5 text-xs text-sumi-muted">
            Untuk pembayaran online, refund membalikkan transaksi di gateway
            pembayaran dan buku besar platform. Untuk transfer manual atau tunai,
            refund hanya tercatat sebagai pembukuan dan pengembalian dana
            dilakukan di luar sistem.
          </p>

          {loadingInvoices ? (
            <LoadingState label="Memuat daftar tagihan..." />
          ) : refundError ? (
            <ErrorState message={refundError} onRetry={loadInvoices} />
          ) : invoices.length === 0 ? (
            <EmptyState
              title="Tidak ada tagihan pada filter ini"
              description="Tagihan lunas yang dapat diperiksa untuk refund penuh akan muncul di sini."
            />
          ) : (
            <ul className="space-y-3.5">
              {invoices.map((inv) => (
                <li key={inv.id}>
                  <Card className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <StatusBadge status={inv.status} domain="invoice" />
                        <Badge tone="neutral">
                          {getPaymentMethodLabel(inv.paymentMethod)}
                        </Badge>
                      </div>
                      <h2 className="font-serif text-lg font-semibold text-sumi">
                        {inv.enrollment.program.title}
                      </h2>
                      <p className="text-sm text-sumi-muted">
                        {inv.invoiceNumber}, {inv.enrollment.child.fullName} di{" "}
                        {inv.provider.name}
                      </p>
                      <p className="text-xs text-sumi-stone">
                        {inv.paidAt
                          ? `Lunas ${formatDateTimeWib(inv.paidAt)}`
                          : `Dibuat ${formatDateTimeWib(inv.createdAt)}`}
                      </p>
                    </div>
                    <div className="flex flex-col items-start gap-2 sm:items-end">
                      <p className="font-serif text-2xl font-bold text-sumi tabular-nums">
                        {formatIdr(inv.amount)}
                      </p>
                      {inv.status === "PAID" ? (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => openRefundModal(inv)}
                        >
                          <RotateCcw className="h-4 w-4" aria-hidden="true" />
                          Periksa & Refund
                        </Button>
                      ) : null}
                    </div>
                  </Card>
                </li>
              ))}
            </ul>
          )}

          {!loadingInvoices &&
          !refundError &&
          refundMeta &&
          refundMeta.total > refundMeta.limit ? (
            <div className="flex items-center justify-between border-t border-sand-line pt-4">
              <p className="text-xs text-sumi-stone">
                Halaman {refundMeta.page} dari{" "}
                {Math.max(1, Math.ceil(refundMeta.total / refundMeta.limit))}
              </p>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={refundPage <= 1}
                  onClick={() => setRefundPage((p) => Math.max(1, p - 1))}
                >
                  Sebelumnya
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={
                    refundPage >= Math.ceil(refundMeta.total / refundMeta.limit)
                  }
                  onClick={() => setRefundPage((p) => p + 1)}
                >
                  Berikutnya
                </Button>
              </div>
            </div>
          ) : null}
        </div>
      ) : null}

      {/* TAB 4: SUBJECTS & SETTINGS */}
      {activeTab === "settings" ? (
        <div role="tabpanel" className="space-y-6">
          {masterFeedback ? (
            <p
              role="status"
              className="rounded-lg border border-matcha/30 bg-matcha-tint px-4 py-3 text-sm font-medium text-matcha-ink"
            >
              {masterFeedback}
            </p>
          ) : null}
          {masterError ? (
            <p
              role="alert"
              className="rounded-lg border border-danger/30 bg-danger-tint px-4 py-3 text-sm font-medium text-danger"
            >
              {masterError}
            </p>
          ) : null}

          {loadingMaster ? (
            <LoadingState label="Memuat master data platform..." />
          ) : (
            <div className="grid gap-6 lg:grid-cols-[0.95fr_1.15fr]">
              <Card className="space-y-4">
                <div className="space-y-0.5">
                  <h2 className="font-serif text-xl font-semibold text-sumi">
                    Pengaturan Platform
                  </h2>
                  <p className="text-xs text-sumi-muted">
                    Atur persentase komisi transaksi online serta batas waktu
                    pembayaran dan verifikasi manual.
                  </p>
                </div>

                {settings ? (
                  <form onSubmit={handleSaveSettings} className="space-y-3.5">
                    <Input
                      label="Komisi Platform (%)"
                      type="number"
                      step="0.1"
                      min={0}
                      max={30}
                      value={feePercent}
                      onChange={(e) => setFeePercent(e.target.value)}
                      required
                    />
                    <Input
                      label="Batas Waktu Pembayaran Tagihan (jam)"
                      type="number"
                      min={1}
                      max={168}
                      value={expiryHours}
                      onChange={(e) => setExpiryHours(e.target.value)}
                      required
                    />
                    <Input
                      label="Batas Waktu Verifikasi Manual (jam)"
                      type="number"
                      min={1}
                      max={168}
                      value={manualHours}
                      onChange={(e) => setManualHours(e.target.value)}
                      required
                    />
                    <Button
                      type="submit"
                      loading={savingSettings}
                      disabled={savingSettings}
                      className="w-full"
                    >
                      <Save className="h-4 w-4" aria-hidden="true" />
                      Simpan Pengaturan
                    </Button>
                  </form>
                ) : null}
              </Card>

              <Card className="space-y-4">
                <div className="space-y-0.5">
                  <h2 className="font-serif text-xl font-semibold text-sumi">
                    Master Mata Pelajaran
                  </h2>
                  <p className="text-xs text-sumi-muted">
                    Tambahkan atau nonaktifkan mata pelajaran yang tersedia pada
                    pencarian dan pembuatan program.
                  </p>
                </div>

                <form
                  onSubmit={handleCreateSubject}
                  className="grid gap-3 rounded-xl border border-sand-line bg-sand/30 p-3.5 sm:grid-cols-[1fr_1fr_auto] sm:items-end"
                >
                  <Input
                    label="Nama Mapel Baru"
                    value={newSubjectName}
                    onChange={(e) => setNewSubjectName(e.target.value)}
                    placeholder="Contoh: Bahasa Jepang"
                    required
                  />
                  <Input
                    label="Deskripsi Singkat"
                    value={newSubjectDesc}
                    onChange={(e) => setNewSubjectDesc(e.target.value)}
                    placeholder="Opsional"
                  />
                  <Button
                    type="submit"
                    size="sm"
                    loading={savingSubject}
                    disabled={savingSubject || !newSubjectName.trim()}
                  >
                    <Plus className="h-4 w-4" aria-hidden="true" />
                    Tambah
                  </Button>
                </form>

                <ul className="divide-y divide-sand-line">
                  {subjects.map((sub) => (
                    <li
                      key={sub.id}
                      className="flex flex-wrap items-center justify-between gap-2 py-3"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="font-semibold text-sumi">{sub.name}</p>
                          <Badge tone={sub.isActive ? "matcha" : "neutral"}>
                            {sub.isActive ? "Aktif" : "Nonaktif"}
                          </Badge>
                        </div>
                        <p className="text-xs text-sumi-muted">
                          Slug: {sub.slug}
                          {sub.description ? `, ${sub.description}` : ""}
                        </p>
                      </div>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          setEditingSubject(sub);
                          setEditSubjectName(sub.name);
                          setEditSubjectDesc(sub.description ?? "");
                          setEditSubjectActive(sub.isActive);
                          setEditSubjectError(null);
                        }}
                      >
                        Ubah
                      </Button>
                    </li>
                  ))}
                </ul>
              </Card>
            </div>
          )}
        </div>
      ) : null}

      {/* TAB 5: REVIEWS */}
      {activeTab === "reviews" ? (
        <div role="tabpanel" className="space-y-4">
          <div className="flex flex-wrap gap-2">
            {(
              [
                { value: "ALL", label: "Semua Ulasan" },
                { value: "VISIBLE", label: "Tampil Publik" },
                { value: "HIDDEN", label: "Disembunyikan" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => {
                  setReviewVisibility(opt.value);
                  setReviewPage(1);
                }}
                className={`min-h-[44px] rounded-lg border px-3.5 py-2 text-xs font-semibold ${
                  reviewVisibility === opt.value
                    ? "border-terracotta bg-terracotta text-warm"
                    : "border-sand-border bg-warm text-sumi hover:bg-sand"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {reviewFeedback ? (
            <p
              role="status"
              className="rounded-lg border border-matcha/30 bg-matcha-tint px-4 py-3 text-sm font-medium text-matcha-ink"
            >
              {reviewFeedback}
            </p>
          ) : null}

          {loadingReviews ? (
            <LoadingState label="Memuat ulasan orang tua..." />
          ) : reviewError ? (
            <ErrorState message={reviewError} onRetry={loadReviews} />
          ) : reviews.length === 0 ? (
            <EmptyState
              title="Belum ada ulasan pada filter ini"
              description="Ulasan yang ditulis orang tua setelah kelas aktif akan muncul di sini."
            />
          ) : (
            <ul className="space-y-3.5">
              {reviews.map((rev) => (
                <li key={rev.id}>
                  <Card className="space-y-3">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge tone={rev.isHidden ? "danger" : "matcha"}>
                            {rev.isHidden ? "Disembunyikan" : "Tampil Publik"}
                          </Badge>
                          <span className="inline-flex items-center gap-1 text-sm font-bold text-amberink">
                            <Star className="h-4 w-4 fill-current" aria-hidden="true" />
                            {rev.rating}/5
                          </span>
                        </div>
                        <p className="font-semibold text-sumi">
                          {rev.provider.name}
                        </p>
                        <p className="text-xs text-sumi-muted">
                          Oleh {rev.parent.fullName} ({rev.parent.email}),{" "}
                          {formatDateTimeWib(rev.createdAt)}
                        </p>
                      </div>

                      <Button
                        variant={rev.isHidden ? "outline" : "danger"}
                        size="sm"
                        onClick={() => {
                          setModerateTarget(rev);
                          setModerateReason(rev.moderationNote ?? "");
                          setModerateError(null);
                        }}
                      >
                        {rev.isHidden ? (
                          <>
                            <Eye className="h-4 w-4" aria-hidden="true" />
                            Tampilkan Lagi
                          </>
                        ) : (
                          <>
                            <EyeOff className="h-4 w-4" aria-hidden="true" />
                            Sembunyikan
                          </>
                        )}
                      </Button>
                    </div>

                    {rev.comment ? (
                      <p className="rounded-lg bg-sand/40 px-3.5 py-2.5 text-sm text-sumi">
                        {rev.comment}
                      </p>
                    ) : (
                      <p className="text-xs italic text-sumi-stone">
                        Tanpa komentar tertulis.
                      </p>
                    )}

                    {rev.moderationNote ? (
                      <p className="rounded-lg bg-amberink-tint px-3 py-2 text-xs text-amberink">
                        Catatan moderasi: {rev.moderationNote}
                      </p>
                    ) : null}
                  </Card>
                </li>
              ))}
            </ul>
          )}

          {!loadingReviews &&
          !reviewError &&
          reviewMeta &&
          reviewMeta.total > reviewMeta.limit ? (
            <div className="flex items-center justify-between border-t border-sand-line pt-4">
              <p className="text-xs text-sumi-stone">
                Halaman {reviewMeta.page} dari{" "}
                {Math.max(1, Math.ceil(reviewMeta.total / reviewMeta.limit))}
              </p>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={reviewPage <= 1}
                  onClick={() => setReviewPage((p) => Math.max(1, p - 1))}
                >
                  Sebelumnya
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={
                    reviewPage >= Math.ceil(reviewMeta.total / reviewMeta.limit)
                  }
                  onClick={() => setReviewPage((p) => p + 1)}
                >
                  Berikutnya
                </Button>
              </div>
            </div>
          ) : null}
        </div>
      ) : null}

      {/* Document Blob Preview Modal */}
      <BlobDocumentModal
        open={previewDoc !== null}
        onClose={() => setPreviewDoc(null)}
        title={
          previewDoc
            ? `${VERIFICATION_DOC_TYPE_LABELS[previewDoc.doc.docType]} (${previewDoc.providerName})`
            : "Dokumen Verifikasi"
        }
        fileUrl={previewDoc?.doc.fileUrl ?? null}
        fileName={previewDoc?.doc.originalName}
      />

      {/* Reject Verification Modal */}
      <Modal
        open={rejectVerifTarget !== null}
        onClose={() => setRejectVerifTarget(null)}
        title="Tolak Verifikasi Penyedia"
        description={rejectVerifTarget?.name}
        size="sm"
      >
        <form onSubmit={handleRejectVerification} className="space-y-4">
          <Textarea
            label="Alasan Penolakan (wajib)"
            rows={3}
            value={rejectVerifReason}
            onChange={(e) => setRejectVerifReason(e.target.value)}
            placeholder="Contoh: Foto ijazah terpotong dan nama belum terbaca jelas."
            required
          />
          {rejectVerifError ? (
            <p role="alert" className="text-sm font-medium text-danger">
              {rejectVerifError}
            </p>
          ) : null}
          <div className="flex justify-end gap-2.5">
            <Button
              variant="outline"
              onClick={() => setRejectVerifTarget(null)}
              disabled={processingVerifId === rejectVerifTarget?.id}
            >
              Batal
            </Button>
            <Button
              type="submit"
              variant="danger"
              loading={processingVerifId === rejectVerifTarget?.id}
              disabled={processingVerifId === rejectVerifTarget?.id}
            >
              Tolak Pengajuan
            </Button>
          </div>
        </form>
      </Modal>

      {/* Complete Payout Modal */}
      <Modal
        open={completePayoutTarget !== null}
        onClose={() => setCompletePayoutTarget(null)}
        title="Selesaikan Pencairan Dana"
        description={
          completePayoutTarget
            ? `${completePayoutTarget.provider.name}, ${formatIdr(completePayoutTarget.amount)}`
            : undefined
        }
        size="sm"
      >
        <form onSubmit={handleCompletePayout} className="space-y-4">
          <Input
            label="Nomor Referensi Transfer (wajib)"
            value={transferRef}
            onChange={(e) => setTransferRef(e.target.value)}
            placeholder="Contoh: TRF-BCA-20261227-001"
            required
          />
          {payoutModalError ? (
            <p role="alert" className="text-sm font-medium text-danger">
              {payoutModalError}
            </p>
          ) : null}
          <div className="flex justify-end gap-2.5">
            <Button
              variant="outline"
              onClick={() => setCompletePayoutTarget(null)}
              disabled={processingPayout}
            >
              Batal
            </Button>
            <Button type="submit" loading={processingPayout} disabled={processingPayout}>
              Konfirmasi Transfer Selesai
            </Button>
          </div>
        </form>
      </Modal>

      {/* Reject Payout Modal */}
      <Modal
        open={rejectPayoutTarget !== null}
        onClose={() => setRejectPayoutTarget(null)}
        title="Tolak Pencairan Dana"
        description={
          rejectPayoutTarget
            ? `${rejectPayoutTarget.provider.name}, ${formatIdr(rejectPayoutTarget.amount)}`
            : undefined
        }
        size="sm"
      >
        <form onSubmit={handleRejectPayout} className="space-y-4">
          <Textarea
            label="Alasan Penolakan (wajib)"
            rows={3}
            value={rejectPayoutReason}
            onChange={(e) => setRejectPayoutReason(e.target.value)}
            placeholder="Contoh: Nomor rekening tujuan tidak sesuai nama pemilik."
            required
          />
          {payoutModalError ? (
            <p role="alert" className="text-sm font-medium text-danger">
              {payoutModalError}
            </p>
          ) : null}
          <div className="flex justify-end gap-2.5">
            <Button
              variant="outline"
              onClick={() => setRejectPayoutTarget(null)}
              disabled={processingPayout}
            >
              Batal
            </Button>
            <Button
              type="submit"
              variant="danger"
              loading={processingPayout}
              disabled={processingPayout}
            >
              Tolak Penarikan
            </Button>
          </div>
        </form>
      </Modal>

      {/* Refund Modal */}
      <Modal
        open={refundModalInvoice !== null}
        onClose={() => {
          setRefundModalInvoice(null);
          setRefundDetail(null);
        }}
        title="Pemeriksaan & Refund Tagihan"
        description={refundModalInvoice?.invoiceNumber}
        size="md"
      >
        {loadingRefundDetail ? (
          <LoadingState label="Memeriksa kelayakan refund..." />
        ) : (
          <form onSubmit={handleExecuteRefund} className="space-y-4">
            {refundDetail ? (
              <div className="space-y-2 rounded-xl border border-sand-line bg-sand/35 p-4 text-sm">
                <p>
                  <strong>Nominal:</strong> {formatIdr(refundDetail.amount)}
                </p>
                <p>
                  <strong>Metode:</strong>{" "}
                  {getPaymentMethodLabel(refundDetail.paymentMethod)}
                </p>
                <p>
                  <strong>Sesi Terpakai:</strong>{" "}
                  {refundDetail.enrollment.consumedSessions} /{" "}
                  {refundDetail.enrollment.totalSessions} sesi
                </p>
                <p
                  className={`font-semibold ${refundEligible ? "text-matcha-ink" : "text-danger"}`}
                >
                  {refundEligible
                    ? "Memenuhi syarat refund penuh (0 sesi terpakai)."
                    : "Tidak memenuhi syarat refund karena sesi sudah mulai berjalan."}
                </p>
                <p className="text-xs text-sumi-muted">
                  {refundDetail.paymentMethod === "MANUAL_TRANSFER" ||
                  refundDetail.paymentMethod === "CASH_ON_SITE"
                    ? "Metode offline: refund ini hanya mencatat pembukuan di sistem. Pengembalian dana ke orang tua dilakukan di luar sistem."
                    : "Metode online: refund membalikkan transaksi melalui gateway pembayaran dan buku besar platform."}
                </p>
              </div>
            ) : null}

            <Textarea
              label="Alasan Refund (wajib)"
              rows={3}
              value={refundReason}
              onChange={(e) => setRefundReason(e.target.value)}
              disabled={!refundEligible || processingRefund}
              placeholder="Contoh: Penyedia membatalkan kelas sebelum sesi pertama dimulai."
              required
            />

            {refundModalError ? (
              <p role="alert" className="text-sm font-medium text-danger">
                {refundModalError}
              </p>
            ) : null}

            <div className="flex justify-end gap-2.5">
              <Button
                variant="outline"
                onClick={() => {
                  setRefundModalInvoice(null);
                  setRefundDetail(null);
                }}
                disabled={processingRefund}
              >
                Tutup
              </Button>
              <Button
                type="submit"
                variant="danger"
                loading={processingRefund}
                disabled={!refundEligible || processingRefund}
              >
                Proses Refund Penuh
              </Button>
            </div>
          </form>
        )}
      </Modal>

      {/* Edit Subject Modal */}
      <Modal
        open={editingSubject !== null}
        onClose={() => setEditingSubject(null)}
        title="Ubah Mata Pelajaran"
        size="sm"
      >
        <form onSubmit={handleUpdateSubject} className="space-y-4">
          <Input
            label="Nama Mata Pelajaran"
            value={editSubjectName}
            onChange={(e) => setEditSubjectName(e.target.value)}
            required
          />
          <Textarea
            label="Deskripsi (opsional)"
            rows={2}
            value={editSubjectDesc}
            onChange={(e) => setEditSubjectDesc(e.target.value)}
          />
          <label className="flex min-h-[44px] items-center gap-3 text-sm font-semibold text-sumi">
            <input
              type="checkbox"
              checked={editSubjectActive}
              onChange={(e) => setEditSubjectActive(e.target.checked)}
              className="h-5 w-5 rounded border-sand-border text-terracotta"
            />
            <span>Aktif di pencarian publik</span>
          </label>
          {editSubjectError ? (
            <p role="alert" className="text-sm font-medium text-danger">
              {editSubjectError}
            </p>
          ) : null}
          <div className="flex justify-end gap-2.5">
            <Button
              variant="outline"
              onClick={() => setEditingSubject(null)}
              disabled={savingSubject}
            >
              Batal
            </Button>
            <Button type="submit" loading={savingSubject} disabled={savingSubject}>
              Simpan
            </Button>
          </div>
        </form>
      </Modal>

      {/* Moderate Review Modal */}
      <Modal
        open={moderateTarget !== null}
        onClose={() => setModerateTarget(null)}
        title={
          moderateTarget?.isHidden
            ? "Tampilkan Kembali Ulasan"
            : "Sembunyikan Ulasan"
        }
        description={moderateTarget?.provider.name}
        size="sm"
      >
        <form onSubmit={handleModerateReview} className="space-y-4">
          <Textarea
            label="Catatan Audit Moderasi (opsional)"
            rows={3}
            value={moderateReason}
            onChange={(e) => setModerateReason(e.target.value)}
            placeholder="Contoh: Mengandung kata tidak pantas atau ulasan salah tempat les."
          />
          {moderateError ? (
            <p role="alert" className="text-sm font-medium text-danger">
              {moderateError}
            </p>
          ) : null}
          <div className="flex justify-end gap-2.5">
            <Button
              variant="outline"
              onClick={() => setModerateTarget(null)}
              disabled={moderating}
            >
              Batal
            </Button>
            <Button
              type="submit"
              variant={moderateTarget?.isHidden ? "primary" : "danger"}
              loading={moderating}
              disabled={moderating}
            >
              {moderateTarget?.isHidden ? "Tampilkan Lagi" : "Sembunyikan"}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

export default function AdminWorkspacePage() {
  return (
    <AppShell mode="admin">
      <RoleGuard allowedRoles={["PLATFORM_ADMIN"]}>
        <AdminWorkspaceContent />
      </RoleGuard>
    </AppShell>
  );
}
