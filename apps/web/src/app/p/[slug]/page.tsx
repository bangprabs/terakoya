import type { Metadata } from "next";
import { PublicProviderView } from "@/components/provider/PublicProviderView";
import type { PublicProviderShowcase } from "@/lib/types";

const API_BASE = (
  process.env.NEXT_PUBLIC_API_URL?.trim() || "http://localhost:4000/api/v1"
).replace(/\/+$/, "");

async function fetchPublicProviderServer(
  slug: string
): Promise<PublicProviderShowcase | null> {
  try {
    const response = await fetch(
      `${API_BASE}/public/providers/${encodeURIComponent(slug)}`,
      { cache: "no-store" }
    );
    if (!response.ok) return null;
    const json = (await response.json()) as {
      success?: boolean;
      data?: PublicProviderShowcase;
    };
    return json.success && json.data ? json.data : null;
  } catch {
    return null;
  }
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const provider = await fetchPublicProviderServer(slug);

  if (!provider) {
    return {
      title: "Profil Tempat Les",
      description:
        "Lihat jadwal, biaya transparan, dan ulasan tempat les lokal di Terakoya.",
      openGraph: {
        title: "Profil Tempat Les | Terakoya",
        description:
          "Lihat jadwal, biaya transparan, dan ulasan tempat les lokal di Terakoya.",
      },
    };
  }

  const description =
    provider.description?.slice(0, 155) ||
    `Tempat les di ${provider.district}, ${provider.city}. Lihat program, jadwal, dan biaya transparan di Terakoya.`;

  return {
    title: provider.name,
    description,
    openGraph: {
      title: `${provider.name} | Terakoya`,
      description,
      type: "website",
    },
  };
}

export default async function PublicProviderPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const initialProvider = await fetchPublicProviderServer(slug);

  return (
    <PublicProviderView slug={slug} initialProvider={initialProvider} />
  );
}
