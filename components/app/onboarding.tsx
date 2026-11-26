"use client";
import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { supabaseBrowser } from "@/lib/supabase/client";
import { errorMessage, cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card, NoPermission } from "@/components/ui/misc";
import { useWorkspace } from "./workspace";
import { WorkspaceSection } from "./settings/sections-org";
import { LocationsSection, SourcesSection, StagesSection } from "./settings/sections-lists";
import { TeamSection } from "./settings/sections-admin";

const STEPS = [
  { title: "Your workspace", body: () => <WorkspaceSection /> },
  { title: "Micro-locations", body: () => <LocationsSection /> },
  { title: "Lead sources", body: () => <SourcesSection /> },
  { title: "Pipeline stages", body: () => <StagesSection /> },
  { title: "Invite your team", body: () => <TeamSection /> },
  { title: "Bring in your leads", body: () => (
    <Card className="p-5">
      <p className="text-[15px]">Import your existing sheet now (CSV, Excel or paste from Google Sheets), or skip and add leads as they come in.</p>
      <Button asChild className="mt-4"><Link href="/app/leads/import">Open the import wizard</Link></Button>
    </Card>
  ) },
] as const;

export function Onboarding() {
  const { ws, orgId, can, refreshMe } = useWorkspace();
  const router = useRouter();
  const [step, setStep] = React.useState(Math.min(ws.onboarding_step ?? 0, STEPS.length - 1));
  const [busy, setBusy] = React.useState(false);
  if (!can("settings.update")) return <NoPermission what="workspace setup" />;
  async function go(next: number) {
    setBusy(true);
    const sb = supabaseBrowser();
    if (next >= STEPS.length) {
      const { error } = await sb.rpc("complete_onboarding", { p_org: orgId });
      setBusy(false);
      if (error) return toast.error(errorMessage(error));
      await refreshMe();
      toast.success("You're set up");
      router.replace("/app");
      return;
    }
    await sb.from("orgs").update({ onboarding_step: next }).eq("id", orgId);
    setBusy(false);
    setStep(next);
    window.scrollTo({ top: 0 });
  }
  const S = STEPS[step];
  return (
    <div className="mx-auto max-w-4xl">
      <p className="eyebrow">Set up {ws.name}</p>
      <h1 className="mt-2 text-[28px] font-semibold tracking-[-0.02em]">{S.title}</h1>
      <ol className="my-5 grid grid-cols-6 gap-1.5" aria-label="Setup progress">
        {STEPS.map((s, i) => <li key={s.title} aria-current={i === step ? "step" : undefined} className={cn("h-1.5 rounded", i < step ? "bg-ink" : i === step ? "bg-red" : "bg-wash")}><span className="sr-only">{s.title}</span></li>)}
      </ol>
      <S.body />
      <div className="mt-6 flex items-center justify-between gap-2">
        <Button variant="ghost" disabled={step === 0 || busy} onClick={() => go(step - 1)}>Back</Button>
        <div className="flex gap-2">
          {step < STEPS.length - 1 && <Button variant="ghost" disabled={busy} onClick={() => go(step + 1)}>Skip</Button>}
          <Button loading={busy} onClick={() => go(step + 1)} data-testid="onboarding-next">{step === STEPS.length - 1 ? "Finish setup" : "Continue"}</Button>
        </div>
      </div>
    </div>
  );
}
