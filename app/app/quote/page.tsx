import type { Metadata } from "next";
import { Suspense } from "react";
import { QuotePage } from "@/components/app/quote/quote-builder";
import { SkeletonRows } from "@/components/ui/misc";

export const metadata: Metadata = { title: "Quote with evidence" };

export default function Page() {
  return <Suspense fallback={<SkeletonRows rows={5} />}><QuotePage /></Suspense>;
}
