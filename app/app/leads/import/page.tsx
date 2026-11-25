import type { Metadata } from "next";
import { ImportWizard } from "@/components/app/leads/import-wizard";

export const metadata: Metadata = { title: "Import leads" };

export default function Page() {
  return <ImportWizard />;
}
