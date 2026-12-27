"use client";

import React from "react";
import Link from "next/link";
import { BookOpen, MapPin, Star } from "lucide-react";
import { Badge, StatusBadge } from "@/components/ui";
import { getFileUrl } from "@/lib/api-client";
import {
  EDUCATION_LEVEL_LABELS,
  PROGRAM_TYPE_LABELS,
  formatIdr,
  getInitials,
} from "@/lib/labels";
import type { DiscoveryProviderItem } from "@/lib/types";

export function ProviderCard({ provider }: { provider: DiscoveryProviderItem }) {
  const coverPhoto = provider.photos.length > 0 ? getFileUrl(provider.photos[0]) : null;
  const visibleSubjects = provider.subjects.slice(0, 3);
  const extraSubjectCount = Math.max(0, provider.subjects.length - 3);

  return (
    <Link
      href={`/p/${provider.slug}`}
      className="group flex h-full flex-col overflow-hidden rounded-xl border border-sand-line bg-warm transition-colors hover:border-sumi-stone focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-terracotta focus-visible:ring-offset-2 focus-visible:ring-offset-washi"
    >
      <div className="relative aspect-[16/10] w-full overflow-hidden border-b border-sand-line bg-sand">
        {coverPhoto ? (
          <img
            src={coverPhoto}
            alt={`Foto fasilitas ${provider.name}`}
            width={640}
            height={400}
            className="h-full w-full object-cover"
          />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center gap-2 px-4 text-center">
            <span
              aria-hidden="true"
              className="flex h-12 w-12 items-center justify-center rounded-lg border border-sand-line bg-warm font-serif text-lg font-semibold text-sumi"
            >
              {getInitials(provider.name)}
            </span>
            <span className="inline-flex items-center gap-1 text-xs font-medium text-sumi-stone">
              <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
              {provider.programCount > 0
                ? `${provider.programCount} program aktif`
                : "Profil penyedia les"}
            </span>
          </div>
        )}
      </div>

      <div className="flex flex-1 flex-col gap-3 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <StatusBadge status={provider.verificationStatus} />
          {provider.reviewCount > 0 ? (
            <span
              aria-label={`Rating ${provider.avgRating.toFixed(1)} dari ${provider.reviewCount} ulasan`}
              className="inline-flex items-center gap-1 text-xs font-semibold text-sumi"
            >
              <Star
                className="h-3.5 w-3.5 fill-amberink text-amberink"
                aria-hidden="true"
              />
              {provider.avgRating.toFixed(1)} ({provider.reviewCount})
            </span>
          ) : null}
        </div>

        <div className="space-y-1">
          <h3 className="font-serif text-lg font-semibold leading-snug text-sumi group-hover:text-terracotta-ink">
            {provider.name}
          </h3>
          <p className="inline-flex items-center gap-1.5 text-sm text-sumi-muted">
            <MapPin className="h-4 w-4 shrink-0 text-sumi-stone" aria-hidden="true" />
            <span>
              {provider.district}, {provider.city}
            </span>
          </p>
        </div>

        {provider.description ? (
          <p className="line-clamp-2 text-sm leading-relaxed text-sumi-muted">
            {provider.description}
          </p>
        ) : null}

        {visibleSubjects.length > 0 ? (
          <div className="flex flex-wrap gap-1.5">
            {visibleSubjects.map((subject) => (
              <Badge key={subject.id} tone="neutral">
                {subject.name}
              </Badge>
            ))}
            {extraSubjectCount > 0 ? (
              <Badge tone="neutral">+{extraSubjectCount} lainnya</Badge>
            ) : null}
          </div>
        ) : null}

        <div className="mt-auto flex flex-wrap items-end justify-between gap-2 border-t border-sand-line pt-3">
          <div>
            <p className="text-[11px] font-medium text-sumi-stone">
              Biaya mulai dari
            </p>
            <p className="text-base font-bold text-sumi">
              {provider.startingPrice !== null
                ? formatIdr(provider.startingPrice, { freeLabel: true })
                : "Lihat detail"}
            </p>
          </div>
          <div className="flex flex-wrap gap-1">
            {provider.programTypes.map((type) => (
              <span
                key={type}
                className="rounded-md bg-sand px-2 py-0.5 text-[11px] font-semibold text-sumi-stone"
              >
                {PROGRAM_TYPE_LABELS[type]}
              </span>
            ))}
            {provider.levels.length > 0 && provider.programTypes.length === 0 ? (
              <span className="rounded-md bg-sand px-2 py-0.5 text-[11px] font-semibold text-sumi-stone">
                {provider.levels
                  .slice(0, 2)
                  .map((lvl) => EDUCATION_LEVEL_LABELS[lvl])
                  .join(", ")}
              </span>
            ) : null}
          </div>
        </div>
      </div>
    </Link>
  );
}
