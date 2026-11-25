import type { Metadata } from "next";
import { TodayScreen } from "@/components/app/today";

export const metadata: Metadata = { title: "Today" };

export default function TodayPage() {
  return <TodayScreen />;
}
