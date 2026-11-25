"use client";
import * as React from "react";
import { usePathname, useRouter } from "next/navigation";
import { WorkspaceProvider, useWorkspace, type Me } from "./workspace";
import { OutcomeProvider } from "./outcome-sheet";
import { LeadFormProvider } from "./lead-form";
import { AppShell } from "./shell";

function OnboardingGate({ children }: { children: React.ReactNode }) {
  const { ws } = useWorkspace();
  const path = usePathname();
  const router = useRouter();
  const needs = ws.role === "owner" && !ws.onboarding_completed && !ws.is_demo && !path.startsWith("/app/onboarding");
  React.useEffect(() => {
    if (needs) router.replace("/app/onboarding");
  }, [needs, router]);
  if (needs) return null;
  return <>{children}</>;
}

function ServiceWorker() {
  React.useEffect(() => {
    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production") {
      navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => undefined);
    }
  }, []);
  return null;
}

export function AppClient({ initialMe, initialOrgId, children }: { initialMe: Me; initialOrgId: string; children: React.ReactNode }) {
  return (
    <WorkspaceProvider initialMe={initialMe} initialOrgId={initialOrgId}>
      <OutcomeProvider>
        <LeadFormProvider>
          <ServiceWorker />
          <OnboardingGate>
            <AppShell>{children}</AppShell>
          </OnboardingGate>
        </LeadFormProvider>
      </OutcomeProvider>
    </WorkspaceProvider>
  );
}
