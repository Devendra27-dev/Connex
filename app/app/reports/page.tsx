import type { Metadata } from "next";
import { Suspense } from "react";
import { ReportsPage } from "@/components/app/reports/reports-page";
import { SkeletonRows } from "@/components/ui/misc";

export const metadata: Metadata = { title: "Reports" };

export default function Page() {
  return <Suspense fallback={<SkeletonRows rows={6} />}><ReportsPage /></Suspense>;
}
