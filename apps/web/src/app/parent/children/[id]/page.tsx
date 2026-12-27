import { redirect } from "next/navigation";

export default async function ChildMonitoringRedirectPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  redirect(`/parent?childId=${encodeURIComponent(id)}`);
}
