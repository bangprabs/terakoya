"use client";

import React, { useState } from "react";
import { RotateCcw, Search, SlidersHorizontal } from "lucide-react";
import { EDUCATION_LEVELS, PROGRAM_TYPES } from "@terakoya/shared";
import type { DiscoverySort } from "@terakoya/shared";
import { Button, Input, Select } from "@/components/ui";
import { EDUCATION_LEVEL_LABELS, PROGRAM_TYPE_LABELS } from "@/lib/labels";
import type { EducationLevel, ProgramType, SubjectItem } from "@/lib/types";

export interface DiscoveryFilterValues {
  q: string;
  city: string;
  district: string;
  subjectId: string;
  level: EducationLevel | "";
  type: ProgramType | "";
  verifiedOnly: boolean;
  sort: DiscoverySort;
}

export const EMPTY_DISCOVERY_FILTERS: DiscoveryFilterValues = {
  q: "",
  city: "",
  district: "",
  subjectId: "",
  level: "",
  type: "",
  verifiedOnly: false,
  sort: "recommended",
};

export interface DiscoveryFiltersProps {
  filters: DiscoveryFilterValues;
  subjects: SubjectItem[];
  onChange: (next: DiscoveryFilterValues) => void;
  onReset: () => void;
}

export function DiscoveryFilters({
  filters,
  subjects,
  onChange,
  onReset,
}: DiscoveryFiltersProps) {
  const [showAdvancedMobile, setShowAdvancedMobile] = useState(false);

  const hasActiveFilter =
    filters.q.trim() !== "" ||
    filters.city.trim() !== "" ||
    filters.district.trim() !== "" ||
    filters.subjectId !== "" ||
    filters.level !== "" ||
    filters.type !== "" ||
    filters.verifiedOnly ||
    filters.sort !== "recommended";

  const update = <K extends keyof DiscoveryFilterValues>(
    key: K,
    value: DiscoveryFilterValues[K]
  ) => {
    onChange({
      ...filters,
      [key]: value,
    });
  };

  return (
    <section
      aria-label="Filter pencarian tempat les"
      className="rounded-xl border border-sand-line bg-warm p-4 sm:p-5"
    >
      <div className="flex flex-col gap-4">
        <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_auto] md:items-end">
          <div className="relative">
            <Input
              label="Cari tempat les atau mapel"
              type="search"
              placeholder="Contoh: Matematika, Sleman, Ibu Sari"
              value={filters.q}
              onChange={(e) => update("q", e.target.value)}
              className="pl-10"
            />
            <Search
              className="pointer-events-none absolute bottom-[14px] left-3.5 h-4 w-4 text-sumi-stone"
              aria-hidden="true"
            />
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-2.5 rounded-lg border border-sand-border bg-washi px-3.5 py-2 text-sm font-semibold text-sumi hover:bg-sand">
              <input
                type="checkbox"
                checked={filters.verifiedOnly}
                onChange={(e) => update("verifiedOnly", e.target.checked)}
                className="h-4 w-4 rounded border-sand-border accent-matcha"
              />
              <span>Hanya Terverifikasi</span>
            </label>

            <Button
              variant="outline"
              size="sm"
              className="md:hidden"
              aria-expanded={showAdvancedMobile}
              onClick={() => setShowAdvancedMobile((prev) => !prev)}
            >
              <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
              {showAdvancedMobile ? "Sembunyikan Filter" : "Filter Lanjutan"}
            </Button>
          </div>
        </div>

        <div
          className={`grid gap-3 border-t border-sand-line pt-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 ${
            showAdvancedMobile ? "grid" : "hidden md:grid"
          }`}
        >
          <Input
            label="Kota / Kabupaten"
            placeholder="Contoh: Sleman"
            value={filters.city}
            onChange={(e) => update("city", e.target.value)}
          />
          <Input
            label="Kecamatan"
            placeholder="Contoh: Depok"
            value={filters.district}
            onChange={(e) => update("district", e.target.value)}
          />
          <Select
            label="Mata Pelajaran"
            value={filters.subjectId}
            onChange={(e) => update("subjectId", e.target.value)}
            options={[
              { value: "", label: "Semua mapel" },
              ...subjects.map((subject) => ({
                value: subject.id,
                label: subject.name,
              })),
            ]}
          />
          <Select
            label="Jenjang"
            value={filters.level}
            onChange={(e) =>
              update("level", e.target.value as EducationLevel | "")
            }
            options={[
              { value: "", label: "Semua jenjang" },
              ...EDUCATION_LEVELS.map((lvl) => ({
                value: lvl,
                label: EDUCATION_LEVEL_LABELS[lvl],
              })),
            ]}
          />
          <Select
            label="Tipe Kelas"
            value={filters.type}
            onChange={(e) => update("type", e.target.value as ProgramType | "")}
            options={[
              { value: "", label: "Semua tipe" },
              ...PROGRAM_TYPES.map((type) => ({
                value: type,
                label: PROGRAM_TYPE_LABELS[type],
              })),
            ]}
          />
          <Select
            label="Urutkan"
            value={filters.sort}
            onChange={(e) => update("sort", e.target.value as DiscoverySort)}
            options={[
              { value: "recommended", label: "Rekomendasi" },
              { value: "rating", label: "Rating Tertinggi" },
              { value: "price_asc", label: "Harga Termurah" },
              { value: "newest", label: "Terbaru" },
            ]}
          />
        </div>

        {hasActiveFilter ? (
          <div className="flex justify-end">
            <Button variant="ghost" size="sm" onClick={onReset}>
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              Reset Filter
            </Button>
          </div>
        ) : null}
      </div>
    </section>
  );
}
