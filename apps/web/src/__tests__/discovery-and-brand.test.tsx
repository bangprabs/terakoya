import React, { useState } from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { TerakoyaLogo } from "@/components/brand/TerakoyaLogo";
import { ProviderCard } from "@/components/discovery/ProviderCard";
import {
  DiscoveryFilters,
  type DiscoveryFilterValues,
} from "@/components/discovery/DiscoveryFilters";
import { Modal, StatusBadge } from "@/components/ui";
import { buildWhatsAppShareUrl } from "@/lib/whatsapp";
import type { DiscoveryProviderItem, SubjectItem } from "@/lib/types";

const sampleVerifiedProvider: DiscoveryProviderItem = {
  id: "prov-1",
  name: "Rumah Belajar Ibu Sari",
  slug: "rumah-belajar-ibu-sari",
  description: "Les rumahan Matematika SD dan SMP dengan laporan setiap sesi.",
  educationBackground: "S.Pd Pendidikan Matematika, UNY",
  city: "Sleman",
  district: "Depok",
  address: "Jl. Kaliurang KM 6",
  photos: [],
  verificationStatus: "VERIFIED",
  verifiedAt: "2026-12-10T00:00:00.000Z",
  avgRating: 4.8,
  reviewCount: 5,
  startingPrice: 240000,
  subjects: [
    { id: "sub-1", name: "Matematika", slug: "matematika" },
    { id: "sub-2", name: "Calistung", slug: "calistung" },
  ],
  levels: ["PAUD_TK", "SD", "SMP"],
  programTypes: ["GROUP", "PRIVATE"],
  programCount: 3,
  createdAt: "2026-12-01T00:00:00.000Z",
};

const sampleUnverifiedProvider: DiscoveryProviderItem = {
  ...sampleVerifiedProvider,
  id: "prov-2",
  name: "Belajar Bersama Pak Dimas",
  slug: "belajar-bersama-pak-dimas",
  verificationStatus: "UNVERIFIED",
  verifiedAt: null,
  avgRating: 0,
  reviewCount: 0,
  startingPrice: 150000,
};

const sampleSubjects: SubjectItem[] = [
  {
    id: "sub-1",
    name: "Matematika",
    slug: "matematika",
    description: "Berhitung dan aljabar",
    isActive: true,
  },
  {
    id: "sub-2",
    name: "Bahasa Inggris",
    slug: "bahasa-inggris",
    description: "Percakapan dan tata bahasa",
    isActive: true,
  },
];

const emptyFilters: DiscoveryFilterValues = {
  q: "",
  city: "",
  district: "",
  subjectId: "",
  level: "",
  type: "",
  verifiedOnly: false,
  sort: "recommended",
};

describe("TerakoyaLogo", () => {
  it("renders an accessible SVG mark and Terakoya brand text", () => {
    render(<TerakoyaLogo />);
    expect(screen.getByRole("img", { name: /terakoya/i })).toBeInTheDocument();
    expect(screen.getByText("Terakoya")).toBeInTheDocument();
  });
});

describe("buildWhatsAppShareUrl", () => {
  it("returns a valid wa.me URL containing encoded provider name and profile link", () => {
    const url = buildWhatsAppShareUrl(
      "Rumah Belajar Ibu Sari",
      "rumah-belajar-ibu-sari",
      "https://terakoya.id"
    );

    expect(url.startsWith("https://wa.me/?text=")).toBe(true);
    const parsed = new URL(url);
    const message = parsed.searchParams.get("text") ?? "";
    expect(url).toContain(encodeURIComponent("Rumah Belajar Ibu Sari"));
    expect(message).toContain("Rumah Belajar Ibu Sari");
    expect(message).toContain("https://terakoya.id/p/rumah-belajar-ibu-sari");
  });
});

describe("ProviderCard", () => {
  it("renders verified badge, IDR starting price, location, and profile link", () => {
    render(<ProviderCard provider={sampleVerifiedProvider} />);

    expect(screen.getByText("Terverifikasi")).toBeInTheDocument();
    expect(screen.getByText(/Rp 240\.000/)).toBeInTheDocument();
    expect(screen.getByText(/Depok, Sleman/)).toBeInTheDocument();
    const link = screen.getByRole("link", { name: /Rumah Belajar Ibu Sari/i });
    expect(link).toHaveAttribute("href", "/p/rumah-belajar-ibu-sari");
  });

  it("renders Belum Terverifikasi indicator for UNVERIFIED providers", () => {
    render(<ProviderCard provider={sampleUnverifiedProvider} />);

    expect(screen.getByText("Belum Terverifikasi")).toBeInTheDocument();
    expect(screen.getByText(/Rp 150\.000/)).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /Belajar Bersama Pak Dimas/i })
    ).toHaveAttribute("href", "/p/belajar-bersama-pak-dimas");
  });
});

describe("DiscoveryFilters", () => {
  it("invokes onChange when searching by keyword or toggling Hanya Terverifikasi", () => {
    const handleChange = vi.fn();
    render(
      <DiscoveryFilters
        filters={emptyFilters}
        subjects={sampleSubjects}
        onChange={handleChange}
        onReset={vi.fn()}
      />
    );

    const searchInput = screen.getByLabelText(/Cari tempat les atau mapel/i);
    fireEvent.change(searchInput, { target: { value: "Matematika" } });
    expect(handleChange).toHaveBeenCalledWith(
      expect.objectContaining({ q: "Matematika" })
    );

    const verifiedToggle = screen.getByLabelText(/Hanya Terverifikasi/i);
    fireEvent.click(verifiedToggle);
    expect(handleChange).toHaveBeenCalledWith(
      expect.objectContaining({ verifiedOnly: true })
    );
  });
});

describe("Modal", () => {
  it("keeps focus inside an input across parent re-renders with inline onClose and closes on Escape", () => {
    const onClosed = vi.fn();

    function ModalHarness() {
      const [open, setOpen] = useState(true);
      const [value, setValue] = useState("");
      return (
        <Modal
          open={open}
          onClose={() => {
            setOpen(false);
            onClosed();
          }}
          title="Form Uji"
        >
          <label htmlFor="modal-name">Nama Anak</label>
          <input
            id="modal-name"
            value={value}
            onChange={(e) => setValue(e.target.value)}
          />
        </Modal>
      );
    }

    render(<ModalHarness />);
    const input = screen.getByLabelText("Nama Anak");
    input.focus();
    expect(input).toHaveFocus();

    fireEvent.change(input, { target: { value: "A" } });
    fireEvent.change(input, { target: { value: "Al" } });
    expect(input).toHaveFocus();
    expect(input).toHaveValue("Al");

    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClosed).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});

describe("StatusBadge", () => {
  it("renders Ditolak for payout REJECTED and Perlu Revisi for verification REJECTED", () => {
    const { rerender } = render(
      <StatusBadge status="REJECTED" domain="payout" />
    );
    expect(screen.getByText("Ditolak")).toBeInTheDocument();

    rerender(<StatusBadge status="REJECTED" domain="verification" />);
    expect(screen.getByText("Perlu Revisi")).toBeInTheDocument();

    rerender(<StatusBadge status="REJECTED" />);
    expect(screen.getByText("Perlu Revisi")).toBeInTheDocument();
  });
});
