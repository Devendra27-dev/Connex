import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SettingsScreen } from "@/components/app/settings/settings-screen";
import { SECTIONS, type SectionKey } from "@/components/app/settings/sections";

export const metadata: Metadata = { title: "Settings" };

export default async function Page({ params }: { params: Promise<{ section: string }> }) {
  const { section } = await params;
  if (!SECTIONS.some((s) => s.key === section)) notFound();
  return <SettingsScreen section={section as SectionKey} />;
}
