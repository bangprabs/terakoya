"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  CalendarClock,
  Check,
  Clock,
  Copy,
  ExternalLink,
  GraduationCap,
  MapPin,
  MessageCircle,
  Share2,
  Star,
  Users,
} from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  LoadingState,
  Modal,
  StatusBadge,
} from "@/components/ui";
import { ApiClientError, apiClient, getFileUrl } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import {
  EDUCATION_LEVEL_LABELS,
  PROGRAM_TYPE_LABELS,
  formatIdr,
  formatIndonesianDate,
  formatScheduleRuleLabel,
  formatSessionTimeRangeWib,
  formatShortDateWib,
  getInitials,
  getJakartaTodayKey,
  getSafeExternalUrl,
} from "@/lib/labels";
import {
  buildWhatsAppDirectUrl,
  buildWhatsAppShareUrl,
} from "@/lib/whatsapp";
import type {
  PrivateSlot,
  PublicProgramItem,
  PublicProviderShowcase,
  UpcomingGroupSession,
} from "@/lib/types";

function GroupSessionsPreview({ programId }: { programId: string }) {
  const [sessions, setSessions] = useState<UpcomingGroupSession[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiClient.get<UpcomingGroupSession[]>(
        `/public/programs/${programId}/sessions`
      );
      setSessions(data);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : "Gagal memuat sisa kursi sesi mendatang."
      );
    } finally {
      setLoading(false);
    }
  }, [programId]);

  useEffect(() => {
    load();
  }, [load]);

  if (loading) {
    return (
      <p className="text-xs text-sumi-muted">Memuat jadwal dan sisa kursi...</p>
    );
  }
  if (error) {
    return (
      <div className="flex flex-wrap items-center gap-2 text-xs text-danger">
        <span>{error}</span>
        <button
          type="button"
          onClick={load}
          className="font-semibold underline underline-offset-2"
        >
          Muat ulang
        </button>
      </div>
    );
  }
  if (sessions.length === 0) {
    return (
      <p className="text-xs text-sumi-muted">
        Belum ada sesi mendatang yang tersedia untuk program ini.
      </p>
    );
  }

  return (
    <div className="space-y-2">
      <p className="text-xs font-semibold text-sumi-stone">
        Sesi mendatang terdekat
      </p>
      <ul className="grid gap-2 sm:grid-cols-2">
        {sessions.slice(0, 4).map((session) => (
          <li
            key={session.id}
            className="flex items-center justify-between gap-2 rounded-lg border border-sand-line bg-washi px-3 py-2 text-xs"
          >
            <div>
              <p className="font-semibold text-sumi">
                {formatShortDateWib(session.startAt)}
              </p>
              <p className="text-sumi-muted">
                {formatSessionTimeRangeWib(session.startAt, session.endAt)}
              </p>
            </div>
            <Badge tone={session.remainingSeats > 0 ? "matcha" : "danger"}>
              {session.remainingSeats > 0
                ? `Sisa ${session.remainingSeats}/${session.maxStudents}`
                : "Penuh"}
            </Badge>
          </li>
        ))}
      </ul>
    </div>
  );
}

function PrivateSlotsPreview({ programId }: { programId: string }) {
  const [expanded, setExpanded] = useState(false);
  const [slots, setSlots] = useState<PrivateSlot[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadSlots = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const from = getJakartaTodayKey(0);
      const to = getJakartaTodayKey(14);
      const data = await apiClient.get<PrivateSlot[]>(
        `/public/programs/${programId}/private-slots`,
        { query: { from, to } }
      );
      setSlots(data);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : "Gagal memuat slot privat tersedia."
      );
    } finally {
      setLoading(false);
    }
  }, [programId]);

  const handleToggle = () => {
    const next = !expanded;
    setExpanded(next);
    if (next && slots.length === 0) {
      loadSlots();
    }
  };

  return (
    <div className="space-y-2.5">
      <Button variant="outline" size="sm" onClick={handleToggle}>
        <CalendarClock className="h-4 w-4" aria-hidden="true" />
        {expanded ? "Sembunyikan Slot Tersedia" : "Cek Slot Tersedia (14 Hari)"}
      </Button>

      {expanded ? (
        loading ? (
          <p className="text-xs text-sumi-muted">
            Mencari slot waktu yang kosong...
          </p>
        ) : error ? (
          <p className="text-xs text-danger">{error}</p>
        ) : slots.length === 0 ? (
          <p className="text-xs text-sumi-muted">
            Belum ada slot privat kosong dalam 14 hari ke depan.
          </p>
        ) : (
          <ul className="flex flex-wrap gap-2">
            {slots.slice(0, 8).map((slot) => (
              <li
                key={slot.startAt}
                className="rounded-md border border-sand-line bg-washi px-2.5 py-1.5 text-xs text-sumi"
              >
                <span className="font-semibold">
                  {formatShortDateWib(slot.startAt)}
                </span>{" "}
                <span className="text-sumi-muted">
                  {formatSessionTimeRangeWib(slot.startAt, slot.endAt)}
                </span>
              </li>
            ))}
            {slots.length > 8 ? (
              <li className="px-1 py-1.5 text-xs text-sumi-stone">
                +{slots.length - 8} slot lainnya
              </li>
            ) : null}
          </ul>
        )
      ) : null}
    </div>
  );
}

export function PublicProviderView({
  slug,
  initialProvider,
}: {
  slug: string;
  initialProvider: PublicProviderShowcase | null;
}) {
  const { user } = useAuth();
  const [provider, setProvider] = useState<PublicProviderShowcase | null>(
    initialProvider
  );
  const [loading, setLoading] = useState(initialProvider === null);
  const [error, setError] = useState<string | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [copied, setCopied] = useState(false);
  const [origin, setOrigin] = useState("http://localhost:3000");
  const [lightboxPhoto, setLightboxPhoto] = useState<string | null>(null);
  const [selectedProgram, setSelectedProgram] =
    useState<PublicProgramItem | null>(null);

  useEffect(() => {
    if (typeof window !== "undefined") {
      setOrigin(window.location.origin);
    }
  }, []);

  const loadProvider = useCallback(async () => {
    setLoading(true);
    setError(null);
    setNotFound(false);
    try {
      const data = await apiClient.get<PublicProviderShowcase>(
        `/public/providers/${encodeURIComponent(slug)}`
      );
      setProvider(data);
    } catch (err) {
      if (err instanceof ApiClientError && err.status === 404) {
        setNotFound(true);
      } else {
        setError(
          err instanceof ApiClientError
            ? err.message
            : "Gagal memuat profil penyedia les."
        );
      }
    } finally {
      setLoading(false);
    }
  }, [slug]);

  useEffect(() => {
    if (initialProvider === null) {
      loadProvider();
    }
  }, [initialProvider, loadProvider]);

  const handleCopyLink = async () => {
    if (!provider) return;
    const shareUrl = `${origin.replace(/\/+$/, "")}/p/${provider.slug}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      const textarea = document.createElement("textarea");
      textarea.value = shareUrl;
      textarea.style.position = "fixed";
      textarea.style.opacity = "0";
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand("copy");
      document.body.removeChild(textarea);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    }
  };

  if (loading) {
    return (
      <AppShell mode="public">
        <div className="mx-auto max-w-5xl px-4 py-12 sm:px-6">
          <LoadingState label="Memuat profil tempat les..." />
        </div>
      </AppShell>
    );
  }

  if (notFound) {
    return (
      <AppShell mode="public">
        <div className="mx-auto max-w-3xl px-4 py-14 sm:px-6">
          <EmptyState
            title="Profil tempat les tidak ditemukan"
            description="Tautan mungkin salah ketik atau tempat les belum mempublikasikan halaman profilnya."
            action={
              <Link
                href="/explore"
                className="inline-flex min-h-[44px] items-center justify-center rounded-lg bg-terracotta px-5 text-sm font-semibold text-warm hover:bg-terracotta-dark"
              >
                Cari Tempat Les Lain
              </Link>
            }
          />
        </div>
      </AppShell>
    );
  }

  if (error || !provider) {
    return (
      <AppShell mode="public">
        <div className="mx-auto max-w-3xl px-4 py-14 sm:px-6">
          <ErrorState
            message={error ?? "Profil tempat les tidak dapat dimuat."}
            onRetry={loadProvider}
          />
        </div>
      </AppShell>
    );
  }

  const mapsHref = getSafeExternalUrl(provider.mapsUrl);
  const waShareHref = buildWhatsAppShareUrl(provider.name, provider.slug, origin);
  const waDirectHref = provider.whatsappNumber
    ? buildWhatsAppDirectUrl(
        provider.whatsappNumber,
        `Halo ${provider.name}, saya ingin bertanya mengenai program les di Terakoya.`
      )
    : null;

  return (
    <AppShell mode="public">
      <div className="mx-auto max-w-5xl space-y-8 px-4 py-8 sm:px-6 md:py-12">
        {!provider.isPublished ? (
          <div
            role="status"
            className="rounded-lg border border-amberink/30 bg-amberink-tint px-4 py-3 text-sm font-medium text-amberink"
          >
            Pratinjau draf: halaman ini belum dipublikasikan kepada orang tua
            lain.
          </div>
        ) : null}

        {/* Provider Header */}
        <section className="rounded-xl border border-sand-line bg-warm p-5 sm:p-7">
          <div className="flex flex-col gap-6 lg:flex-row lg:items-start lg:justify-between">
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2.5">
                <StatusBadge status={provider.verificationStatus} />
                {provider.reviewCount > 0 ? (
                  <span className="inline-flex items-center gap-1 rounded-md bg-sand px-2.5 py-1 text-xs font-semibold text-sumi">
                    <Star
                      className="h-3.5 w-3.5 fill-amberink text-amberink"
                      aria-hidden="true"
                    />
                    {provider.avgRating.toFixed(1)} ({provider.reviewCount}{" "}
                    ulasan)
                  </span>
                ) : null}
              </div>

              <h1 className="font-serif text-3xl font-semibold leading-tight text-sumi sm:text-4xl">
                {provider.name}
              </h1>

              {provider.educationBackground ? (
                <p className="inline-flex items-center gap-2 text-sm font-medium text-sumi-stone">
                  <GraduationCap
                    className="h-4 w-4 shrink-0"
                    aria-hidden="true"
                  />
                  <span>{provider.educationBackground}</span>
                </p>
              ) : null}

              <div className="flex flex-wrap items-start gap-x-4 gap-y-1.5 text-sm text-sumi-muted">
                <p className="inline-flex items-start gap-1.5">
                  <MapPin
                    className="mt-0.5 h-4 w-4 shrink-0 text-sumi-stone"
                    aria-hidden="true"
                  />
                  <span>
                    {provider.address ? `${provider.address}, ` : ""}
                    {provider.district}, {provider.city}
                  </span>
                </p>
                {mapsHref ? (
                  <a
                    href={mapsHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[28px] items-center gap-1 font-semibold text-terracotta-ink hover:underline"
                  >
                    Buka di Google Maps
                    <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                  </a>
                ) : null}
              </div>
            </div>

            <div className="flex flex-col gap-2.5 sm:flex-row lg:flex-col lg:items-stretch">
              <a
                href={waShareHref}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-matcha px-4 py-2.5 text-sm font-semibold text-warm transition-colors hover:bg-matcha-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-terracotta focus-visible:ring-offset-2 focus-visible:ring-offset-washi"
              >
                <Share2 className="h-4 w-4" aria-hidden="true" />
                Bagikan ke WhatsApp
              </a>

              <Button variant="outline" size="sm" onClick={handleCopyLink}>
                {copied ? (
                  <>
                    <Check className="h-4 w-4 text-matcha" aria-hidden="true" />
                    Tautan Disalin
                  </>
                ) : (
                  <>
                    <Copy className="h-4 w-4" aria-hidden="true" />
                    Salin Tautan
                  </>
                )}
              </Button>

              {waDirectHref ? (
                <a
                  href={waDirectHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-sand-border bg-washi px-4 py-2.5 text-sm font-semibold text-sumi hover:bg-sand"
                >
                  <MessageCircle className="h-4 w-4" aria-hidden="true" />
                  Hubungi Penyedia
                </a>
              ) : null}
            </div>
          </div>
        </section>

        {/* Facility photo gallery */}
        {provider.photos.length > 0 ? (
          <section className="space-y-3" aria-label="Galeri fasilitas">
            <h2 className="font-serif text-2xl font-semibold text-sumi">
              Foto fasilitas belajar
            </h2>
            <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-3">
              {provider.photos.map((photo, index) => {
                const src = getFileUrl(photo);
                return (
                  <button
                    key={photo}
                    type="button"
                    onClick={() => setLightboxPhoto(src)}
                    className="group overflow-hidden rounded-xl border border-sand-line bg-sand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-terracotta"
                  >
                    <img
                      src={src}
                      alt={`Foto ${provider.name} nomor ${index + 1}`}
                      width={640}
                      height={480}
                      className="aspect-[4/3] h-full w-full object-cover"
                    />
                  </button>
                );
              })}
            </div>
          </section>
        ) : null}

        {/* Bio & teaching method */}
        {provider.description || provider.teachingMethod ? (
          <section className="grid gap-6 rounded-xl border border-sand-line bg-warm p-5 sm:p-6 md:grid-cols-2">
            {provider.description ? (
              <div className="space-y-2">
                <h2 className="font-serif text-xl font-semibold text-sumi">
                  Tentang tempat les
                </h2>
                <p className="whitespace-pre-line text-sm leading-relaxed text-sumi-muted sm:text-base">
                  {provider.description}
                </p>
              </div>
            ) : null}
            {provider.teachingMethod ? (
              <div className="space-y-2">
                <h2 className="font-serif text-xl font-semibold text-sumi">
                  Metode mengajar
                </h2>
                <p className="whitespace-pre-line text-sm leading-relaxed text-sumi-muted sm:text-base">
                  {provider.teachingMethod}
                </p>
              </div>
            ) : null}
          </section>
        ) : null}

        {/* Programs */}
        <section className="space-y-4">
          <div className="space-y-1">
            <h2 className="font-serif text-2xl font-semibold text-sumi">
              Program belajar
            </h2>
            <p className="text-sm text-sumi-muted">
              Pilih kelas grup atau privat sesuai jenjang dan jadwal anak Anda.
            </p>
          </div>

          {provider.programs.length === 0 ? (
            <EmptyState
              title="Belum ada program aktif"
              description="Penyedia ini belum menambahkan program les yang dapat didaftarkan."
            />
          ) : (
            <div className="space-y-4">
              {provider.programs.map((program) => (
                <Card key={program.id} className="space-y-4">
                  <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge tone="sumi">
                          {PROGRAM_TYPE_LABELS[program.type]}
                        </Badge>
                        <Badge tone="neutral">
                          {EDUCATION_LEVEL_LABELS[program.level]}
                        </Badge>
                        <Badge tone="neutral">{program.subject.name}</Badge>
                        {program.trialEnabled ? (
                          <Badge tone="matcha">
                            Trial{" "}
                            {formatIdr(program.trialPrice, { freeLabel: true })}
                          </Badge>
                        ) : null}
                      </div>

                      <h3 className="font-serif text-xl font-semibold text-sumi">
                        {program.title}
                      </h3>

                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-sumi-stone">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                          {program.durationMinutes} menit/sesi
                        </span>
                        {program.type === "GROUP" ? (
                          <span className="inline-flex items-center gap-1">
                            <Users className="h-3.5 w-3.5" aria-hidden="true" />
                            Maks. {program.maxStudents} murid
                          </span>
                        ) : null}
                        <span>Pengajar: {program.tutor.displayName}</span>
                      </div>
                    </div>

                    <div className="flex flex-col items-start gap-2 md:items-end md:text-right">
                      {program.type === "GROUP" ? (
                        <div>
                          <p className="text-xs text-sumi-stone">
                            Paket {program.sessionsPerPackage} sesi
                          </p>
                          <p className="text-xl font-bold text-sumi">
                            {formatIdr(program.packagePrice, { freeLabel: true })}
                          </p>
                        </div>
                      ) : (
                        <div>
                          <p className="text-xs text-sumi-stone">
                            Mulai dari
                          </p>
                          <p className="text-xl font-bold text-sumi">
                            {formatIdr(
                              program.packageOptions.length > 0
                                ? Math.min(
                                    ...program.packageOptions.map((o) => o.price)
                                  )
                                : program.packagePrice,
                              { freeLabel: true }
                            )}
                          </p>
                        </div>
                      )}

                      {user ? (
                        <Button
                          size="md"
                          onClick={() => setSelectedProgram(program)}
                        >
                          Daftar / Coba Trial
                        </Button>
                      ) : (
                        <Link
                          href={`/login?next=${encodeURIComponent(`/p/${provider.slug}`)}`}
                          className="inline-flex min-h-[44px] items-center justify-center rounded-lg bg-terracotta px-5 text-sm font-semibold text-warm hover:bg-terracotta-dark"
                        >
                          Daftar / Coba Trial
                        </Link>
                      )}
                    </div>
                  </div>

                  {program.description ? (
                    <p className="text-sm leading-relaxed text-sumi-muted">
                      {program.description}
                    </p>
                  ) : null}

                  {program.syllabus ? (
                    <div className="rounded-lg bg-sand/60 px-3.5 py-2.5 text-sm">
                      <span className="font-semibold text-sumi">
                        Materi yang dipelajari:{" "}
                      </span>
                      <span className="text-sumi-muted">{program.syllabus}</span>
                    </div>
                  ) : null}

                  {program.type === "GROUP" ? (
                    <div className="space-y-3 border-t border-sand-line pt-4">
                      {program.scheduleRules.length > 0 ? (
                        <div className="space-y-1">
                          <p className="text-xs font-semibold text-sumi-stone">
                            Jadwal mingguan tetap
                          </p>
                          <ul className="flex flex-wrap gap-2">
                            {program.scheduleRules.map((rule) => (
                              <li
                                key={rule.id}
                                className="rounded-md bg-sand px-2.5 py-1 text-xs font-medium text-sumi"
                              >
                                {formatScheduleRuleLabel(rule)}
                              </li>
                            ))}
                          </ul>
                        </div>
                      ) : null}
                      <GroupSessionsPreview programId={program.id} />
                    </div>
                  ) : (
                    <div className="space-y-3 border-t border-sand-line pt-4">
                      {program.packageOptions.length > 0 ? (
                        <div className="overflow-x-auto">
                          <table className="w-full min-w-[280px] text-left text-sm">
                            <thead>
                              <tr className="border-b border-sand-line text-xs text-sumi-stone">
                                <th className="pb-2 pr-4 font-semibold">
                                  Pilihan Paket
                                </th>
                                <th className="pb-2 pr-4 font-semibold">
                                  Jumlah Sesi
                                </th>
                                <th className="pb-2 text-right font-semibold">
                                  Biaya
                                </th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-sand-line/70">
                              {program.packageOptions.map((option) => (
                                <tr key={option.id}>
                                  <td className="py-2 pr-4 font-medium text-sumi">
                                    {option.label}
                                  </td>
                                  <td className="py-2 pr-4 text-sumi-muted">
                                    {option.sessionCount} sesi
                                  </td>
                                  <td className="py-2 text-right font-semibold text-sumi">
                                    {formatIdr(option.price, { freeLabel: true })}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      ) : null}
                      <PrivateSlotsPreview programId={program.id} />
                    </div>
                  )}
                </Card>
              ))}
            </div>
          )}
        </section>

        {/* Tutors */}
        {provider.tutors.length > 0 ? (
          <section className="space-y-4">
            <h2 className="font-serif text-2xl font-semibold text-sumi">
              Tim pengajar
            </h2>
            <div className="grid gap-4 sm:grid-cols-2">
              {provider.tutors.map((tutor) => (
                <Card key={tutor.id} className="flex gap-4">
                  <span
                    aria-hidden="true"
                    className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border border-sand-line bg-sand font-serif text-base font-semibold text-sumi"
                  >
                    {getInitials(tutor.displayName)}
                  </span>
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-serif text-lg font-semibold text-sumi">
                        {tutor.displayName}
                      </h3>
                      {tutor.isOwnerTutor ? (
                        <Badge tone="neutral">Pemilik</Badge>
                      ) : null}
                    </div>
                    {tutor.education ? (
                      <p className="text-xs font-medium text-sumi-stone">
                        {tutor.education}
                      </p>
                    ) : null}
                    {tutor.specialties ? (
                      <p className="text-xs text-sumi-muted">
                        Fokus: {tutor.specialties}
                      </p>
                    ) : null}
                    {tutor.bio ? (
                      <p className="pt-1 text-sm leading-relaxed text-sumi-muted">
                        {tutor.bio}
                      </p>
                    ) : null}
                  </div>
                </Card>
              ))}
            </div>
          </section>
        ) : null}

        {/* Reviews */}
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-serif text-2xl font-semibold text-sumi">
              Ulasan orang tua
            </h2>
            {provider.reviewCount > 0 ? (
              <p className="inline-flex items-center gap-1.5 text-sm font-semibold text-sumi">
                <Star
                  className="h-4 w-4 fill-amberink text-amberink"
                  aria-hidden="true"
                />
                {provider.avgRating.toFixed(1)} dari {provider.reviewCount}{" "}
                ulasan
              </p>
            ) : null}
          </div>

          {provider.reviews.length === 0 ? (
            <EmptyState
              title="Belum ada ulasan dari orang tua"
              description="Ulasan hanya dapat ditulis oleh orang tua yang sudah mengikuti kelas aktif di tempat les ini."
            />
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {provider.reviews.map((review) => (
                <Card key={review.id} className="space-y-2.5">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold text-sumi">
                        {review.parent.fullName}
                      </p>
                      <p className="text-xs text-sumi-stone">
                        {formatIndonesianDate(review.createdAt)}
                      </p>
                    </div>
                    <Badge tone="amber">Rating {review.rating}/5</Badge>
                  </div>
                  {review.comment ? (
                    <p className="text-sm leading-relaxed text-sumi-muted">
                      {review.comment}
                    </p>
                  ) : null}
                </Card>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Lightbox Modal */}
      <Modal
        open={lightboxPhoto !== null}
        onClose={() => setLightboxPhoto(null)}
        title={`Foto ${provider.name}`}
        size="lg"
      >
        {lightboxPhoto ? (
          <img
            src={lightboxPhoto}
            alt={`Foto fasilitas ${provider.name}`}
            width={1024}
            height={768}
            className="max-h-[70dvh] w-full rounded-lg object-contain"
          />
        ) : null}
      </Modal>

      {/* Booking Handoff Modal (ready for Task 9 BookingModal integration) */}
      <Modal
        open={selectedProgram !== null}
        onClose={() => setSelectedProgram(null)}
        title={
          selectedProgram
            ? `Pendaftaran: ${selectedProgram.title}`
            : "Pendaftaran Program"
        }
        description={provider.name}
        size="md"
      >
        {selectedProgram ? (
          user?.role === "PARENT" ? (
            <div className="space-y-4">
              <div className="rounded-lg bg-sand/70 p-4 text-sm">
                <p className="font-semibold text-sumi">
                  {PROGRAM_TYPE_LABELS[selectedProgram.type]} (
                  {EDUCATION_LEVEL_LABELS[selectedProgram.level]})
                </p>
                <p className="mt-1 text-sumi-muted">
                  Pengajar: {selectedProgram.tutor.displayName}, durasi{" "}
                  {selectedProgram.durationMinutes} menit per sesi.
                </p>
                {selectedProgram.trialEnabled ? (
                  <p className="mt-1 text-matcha-ink">
                    Tersedia sesi trial:{" "}
                    {formatIdr(selectedProgram.trialPrice, { freeLabel: true })}
                  </p>
                ) : null}
              </div>

              <p className="text-sm leading-relaxed text-sumi-muted">
                Formulir pemilihan anak, jadwal, dan metode pembayaran sedang
                disiapkan pada alur dashboard orang tua. Untuk konfirmasi awal
                sekarang, Anda dapat menghubungi penyedia langsung melalui
                WhatsApp.
              </p>

              <div className="flex flex-wrap justify-end gap-2.5 pt-2">
                {waDirectHref ? (
                  <a
                    href={waDirectHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-matcha px-4 py-2 text-sm font-semibold text-warm hover:bg-matcha-ink"
                  >
                    <MessageCircle className="h-4 w-4" aria-hidden="true" />
                    Tanya via WhatsApp
                  </a>
                ) : null}
                <Button
                  variant="outline"
                  onClick={() => setSelectedProgram(null)}
                >
                  Tutup
                </Button>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <p className="text-sm leading-relaxed text-sumi-muted">
                Pendaftaran kelas hanya dapat dilakukan menggunakan akun Orang
                Tua / Wali. Saat ini Anda masuk sebagai{" "}
                <strong className="text-sumi">{user?.name}</strong>.
              </p>
              <div className="flex justify-end">
                <Button
                  variant="outline"
                  onClick={() => setSelectedProgram(null)}
                >
                  Mengerti
                </Button>
              </div>
            </div>
          )
        ) : null}
      </Modal>
    </AppShell>
  );
}
