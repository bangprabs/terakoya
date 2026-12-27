"use client";

import React, { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { DiscoverySort } from "@terakoya/shared";
import {
  DiscoveryFilters,
  EMPTY_DISCOVERY_FILTERS,
  type DiscoveryFilterValues,
} from "@/components/discovery/DiscoveryFilters";
import { ProviderCard } from "@/components/discovery/ProviderCard";
import { AppShell } from "@/components/layout/AppShell";
import { Button, EmptyState, ErrorState, LoadingState } from "@/components/ui";
import { ApiClientError, apiClient } from "@/lib/api-client";
import type {
  DiscoveryProviderItem,
  EducationLevel,
  PaginationMeta,
  ProgramType,
  SubjectItem,
} from "@/lib/types";

const PAGE_LIMIT = 9;
const VALID_SORTS: DiscoverySort[] = [
  "recommended",
  "rating",
  "price_asc",
  "newest",
];
const VALID_LEVELS: EducationLevel[] = ["PAUD_TK", "SD", "SMP", "SMA", "UMUM"];
const VALID_TYPES: ProgramType[] = ["GROUP", "PRIVATE"];

function readFiltersFromParams(params: URLSearchParams): {
  filters: DiscoveryFilterValues;
  page: number;
} {
  const rawSort = params.get("sort") as DiscoverySort | null;
  const rawLevel = params.get("level") as EducationLevel | null;
  const rawType = params.get("type") as ProgramType | null;
  const rawPage = Number(params.get("page") ?? "1");

  return {
    filters: {
      q: params.get("q") ?? "",
      city: params.get("city") ?? "",
      district: params.get("district") ?? "",
      subjectId: params.get("subjectId") ?? "",
      level: rawLevel && VALID_LEVELS.includes(rawLevel) ? rawLevel : "",
      type: rawType && VALID_TYPES.includes(rawType) ? rawType : "",
      verifiedOnly:
        params.get("verifiedOnly") === "true" ||
        params.get("verifiedOnly") === "1",
      sort: rawSort && VALID_SORTS.includes(rawSort) ? rawSort : "recommended",
    },
    page: Number.isInteger(rawPage) && rawPage >= 1 ? rawPage : 1,
  };
}

function buildSearchParams(
  filters: DiscoveryFilterValues,
  page: number
): URLSearchParams {
  const params = new URLSearchParams();
  if (filters.q.trim()) params.set("q", filters.q.trim());
  if (filters.city.trim()) params.set("city", filters.city.trim());
  if (filters.district.trim()) params.set("district", filters.district.trim());
  if (filters.subjectId) params.set("subjectId", filters.subjectId);
  if (filters.level) params.set("level", filters.level);
  if (filters.type) params.set("type", filters.type);
  if (filters.verifiedOnly) params.set("verifiedOnly", "true");
  if (filters.sort !== "recommended") params.set("sort", filters.sort);
  if (page > 1) params.set("page", String(page));
  return params;
}

function ExploreContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initial = readFiltersFromParams(searchParams);

  const [filters, setFilters] = useState<DiscoveryFilterValues>(initial.filters);
  const [page, setPage] = useState<number>(initial.page);
  const [subjects, setSubjects] = useState<SubjectItem[]>([]);
  const [providers, setProviders] = useState<DiscoveryProviderItem[]>([]);
  const [meta, setMeta] = useState<PaginationMeta>({
    page: 1,
    limit: PAGE_LIMIT,
    total: 0,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [debouncedKey, setDebouncedKey] = useState(() =>
    buildSearchParams(initial.filters, initial.page).toString()
  );
  const lastSyncedQsRef = useRef<string>(
    buildSearchParams(initial.filters, initial.page).toString()
  );
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    apiClient
      .get<SubjectItem[]>("/subjects", { skipAuth: true })
      .then(setSubjects)
      .catch(() => setSubjects([]));
  }, []);

  useEffect(() => {
    const incoming = readFiltersFromParams(searchParams);
    const incomingQs = buildSearchParams(incoming.filters, incoming.page).toString();
    if (incomingQs !== lastSyncedQsRef.current) {
      if (timerRef.current) clearTimeout(timerRef.current);
      lastSyncedQsRef.current = incomingQs;
      setFilters(incoming.filters);
      setPage(incoming.page);
      setDebouncedKey(incomingQs);
    }
  }, [searchParams]);

  const syncUrlAndSchedule = useCallback(
    (nextFilters: DiscoveryFilterValues, nextPage: number, immediate: boolean) => {
      const qs = buildSearchParams(nextFilters, nextPage).toString();
      const applySync = () => {
        lastSyncedQsRef.current = qs;
        router.replace(qs ? `/explore?${qs}` : "/explore", { scroll: false });
        setDebouncedKey(qs);
      };

      if (timerRef.current) clearTimeout(timerRef.current);
      if (immediate) {
        applySync();
      } else {
        timerRef.current = setTimeout(applySync, 250);
      }
    },
    [router]
  );

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const fetchProviders = useCallback(async (queryKey: string, signal?: AbortSignal) => {
    setLoading(true);
    setError(null);
    const parsed = readFiltersFromParams(new URLSearchParams(queryKey));

    try {
      const res = await apiClient.getPaginated<DiscoveryProviderItem[]>(
        "/discovery/providers",
        {
          skipAuth: true,
          signal,
          query: {
            q: parsed.filters.q.trim() || undefined,
            city: parsed.filters.city.trim() || undefined,
            district: parsed.filters.district.trim() || undefined,
            subjectId: parsed.filters.subjectId || undefined,
            level: parsed.filters.level || undefined,
            type: parsed.filters.type || undefined,
            verifiedOnly: parsed.filters.verifiedOnly ? "true" : undefined,
            sort: parsed.filters.sort,
            page: parsed.page,
            limit: PAGE_LIMIT,
          },
        }
      );
      setProviders(res.items);
      setMeta(
        res.meta ?? {
          page: parsed.page,
          limit: PAGE_LIMIT,
          total: res.items.length,
        }
      );
    } catch (err) {
      if (signal?.aborted) return;
      setError(
        err instanceof ApiClientError
          ? err.message
          : "Gagal memuat hasil pencarian. Periksa koneksi Anda lalu coba lagi."
      );
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    fetchProviders(debouncedKey, controller.signal);
    return () => controller.abort();
  }, [debouncedKey, fetchProviders]);

  const handleFilterChange = (next: DiscoveryFilterValues) => {
    const isTextOnlyChange =
      next.q !== filters.q ||
      next.city !== filters.city ||
      next.district !== filters.district;
    setFilters(next);
    setPage(1);
    syncUrlAndSchedule(next, 1, !isTextOnlyChange);
  };

  const handleReset = () => {
    setFilters(EMPTY_DISCOVERY_FILTERS);
    setPage(1);
    syncUrlAndSchedule(EMPTY_DISCOVERY_FILTERS, 1, true);
  };

  const handlePageChange = (nextPage: number) => {
    setPage(nextPage);
    syncUrlAndSchedule(filters, nextPage, true);
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  };

  const totalPages = Math.max(1, Math.ceil(meta.total / PAGE_LIMIT));
  const hasAnyFilter =
    filters.q.trim() !== "" ||
    filters.city.trim() !== "" ||
    filters.district.trim() !== "" ||
    filters.subjectId !== "" ||
    filters.level !== "" ||
    filters.type !== "" ||
    filters.verifiedOnly;

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6 md:py-12">
      <div className="space-y-1.5">
        <h1 className="font-serif text-3xl font-semibold text-sumi">
          Cari Tempat Les
        </h1>
        <p className="text-sm text-sumi-muted sm:text-base">
          Saring penyedia les berdasarkan lokasi, mata pelajaran, jenjang anak,
          tipe kelas, serta status verifikasi.
        </p>
      </div>

      <DiscoveryFilters
        filters={filters}
        subjects={subjects}
        onChange={handleFilterChange}
        onReset={handleReset}
      />

      {!loading && !error ? (
        <p className="text-sm text-sumi-muted" aria-live="polite">
          Menampilkan <strong className="text-sumi">{providers.length}</strong>{" "}
          dari <strong className="text-sumi">{meta.total}</strong> tempat les.
        </p>
      ) : null}

      {loading ? (
        <LoadingState label="Mencari tempat les yang sesuai..." />
      ) : error ? (
        <ErrorState
          message={error}
          onRetry={() => fetchProviders(debouncedKey)}
        />
      ) : providers.length === 0 ? (
        <EmptyState
          title="Tidak ada tempat les yang cocok"
          description={
            hasAnyFilter
              ? "Coba longgarkan kata kunci atau hapus sebagian filter pencarian Anda."
              : "Belum ada tempat les yang dipublikasikan saat ini."
          }
          action={
            hasAnyFilter ? (
              <Button variant="outline" onClick={handleReset}>
                Reset Filter
              </Button>
            ) : undefined
          }
        />
      ) : (
        <>
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {providers.map((provider) => (
              <ProviderCard key={provider.id} provider={provider} />
            ))}
          </div>

          {totalPages > 1 ? (
            <nav
              aria-label="Navigasi halaman hasil"
              className="flex flex-wrap items-center justify-between gap-3 border-t border-sand-line pt-6"
            >
              <Button
                variant="outline"
                size="sm"
                disabled={page <= 1}
                onClick={() => handlePageChange(page - 1)}
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                Sebelumnya
              </Button>
              <p className="text-sm font-medium text-sumi-muted">
                Halaman {page} dari {totalPages}
              </p>
              <Button
                variant="outline"
                size="sm"
                disabled={page >= totalPages}
                onClick={() => handlePageChange(page + 1)}
              >
                Berikutnya
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </Button>
            </nav>
          ) : null}
        </>
      )}
    </div>
  );
}

export default function ExplorePage() {
  return (
    <AppShell mode="public">
      <Suspense fallback={<LoadingState label="Memuat halaman pencarian..." />}>
        <ExploreContent />
      </Suspense>
    </AppShell>
  );
}
