import type { Metadata } from "next";
import { Suspense } from "react";
import { CompetitorsPage } from "@/components/app/competitors/competitors-page";
import { SkeletonRows } from "@/components/ui/misc";

export const metadata: Metadata = { title: "Competitors" };

export default function Page() {
  return <Suspense fallback={<SkeletonRows rows={6} />}><CompetitorsPage /></Suspense>;
}
