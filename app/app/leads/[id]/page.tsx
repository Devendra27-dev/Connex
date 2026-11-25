import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { LeadDetail } from "@/components/app/leads/lead-detail";

export const metadata: Metadata = { title: "Lead" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  return <LeadDetail id={id} />;
}
