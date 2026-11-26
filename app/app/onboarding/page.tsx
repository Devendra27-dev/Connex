import type { Metadata } from "next";
import { Onboarding } from "@/components/app/onboarding";
export const metadata: Metadata = { title: "Set up your workspace" };
export default function Page() {
  return <Onboarding />;
}
