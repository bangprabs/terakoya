export function buildWhatsAppShareUrl(
  providerName: string,
  slug: string,
  origin: string
): string {
  const cleanOrigin = origin.trim().replace(/\/+$/, "");
  const safeSlug = encodeURIComponent(slug.trim());
  const profileUrl = `${cleanOrigin}/p/${safeSlug}`;
  const message = `Lihat profil tempat les ${providerName.trim()} di Terakoya: ${profileUrl}`;
  return `https://wa.me/?text=${encodeURIComponent(message)}`;
}

export function buildWhatsAppDirectUrl(
  phone: string,
  message?: string
): string | null {
  const digits = phone.replace(/[^\d]/g, "");
  if (digits.length < 8) return null;
  const normalized = digits.startsWith("0")
    ? `62${digits.slice(1)}`
    : digits.startsWith("62")
      ? digits
      : `62${digits}`;
  const query = message ? `?text=${encodeURIComponent(message)}` : "";
  return `https://wa.me/${normalized}${query}`;
}
