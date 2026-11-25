import type { Metadata } from "next";
import { Suspense } from "react";
import { LeadsPage } from "@/components/app/leads/leads-page";
import { SkeletonRows } from "@/components/ui/misc";

export const metadata: Metadata = { title: "Leads" };

export default function Page() {
  return (
    <Suspense fallback={<SkeletonRows rows={8} />}>
      <LeadsPage />
    </Suspense>
  );
}
