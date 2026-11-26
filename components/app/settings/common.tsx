"use client";
import * as React from "react";
import Link from "next/link";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabaseBrowser } from "@/lib/supabase/client";
import { cn, errorMessage } from "@/lib/utils";
import { Card } from "@/components/ui/misc";
import { useWorkspace, type OrgSettings } from "../workspace";

import { SECTIONS, type SectionKey } from "./sections";
export { SECTIONS, type SectionKey };

export function SettingsNav({ current }: { current: SectionKey }) {
  const { can } = useWorkspace();
  const items = SECTIONS.filter((s) => !s.perm || can(s.perm));
  return (
    <nav aria-label="Settings sections" className="-mx-4 flex gap-1 overflow-x-auto px-4 pb-2 lg:mx-0 lg:block lg:space-y-0.5 lg:px-0">
      {items.map((s) => (
        <Link key={s.key} href={`/app/settings/${s.key}`} aria-current={current === s.key ? "page" : undefined}
          className={cn("flex h-10 shrink-0 items-center rounded-[5px] px-3 text-sm font-semibold", current === s.key ? "bg-wash text-ink lg:border-l-2 lg:border-red" : "text-mute hover:bg-wash hover:text-ink")}>
          {s.label}
        </Link>
      ))}
    </nav>
  );
}

export function Section({ title, description, children, action }: { title: string; description?: React.ReactNode; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <Card className="p-5">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-[17px] font-semibold">{title}</h2>
          {description && <p className="mt-1 max-w-2xl text-sm text-mute">{description}</p>}
        </div>
        {action}
      </div>
      {children}
    </Card>
  );
}

/** Merge-update the org's settings JSON (owner only via RLS) and refresh the workspace context. */
export function useSaveSettings() {
  const { ws, orgId, refreshMe } = useWorkspace();
  const qc = useQueryClient();
  return React.useCallback(async (patch: Partial<OrgSettings> | null, orgPatch: Record<string, unknown> = {}) => {
    const body: Record<string, unknown> = { ...orgPatch };
    if (patch) body.settings = { ...ws.settings, ...patch };
    const { data, error } = await supabaseBrowser().from("orgs").update(body).eq("id", orgId).select("id");
    if (error) { toast.error(errorMessage(error)); return false; }
    if (!data?.length) { toast.error("Not saved — you may not have permission, or the workspace is read-only."); return false; }
    await refreshMe();
    void qc.invalidateQueries();
    toast.success("Saved");
    return true;
  }, [ws.settings, orgId, refreshMe, qc]);
}

export function whatsappCredentialsMessage(name: string, email: string, password: string, org: string) {
  const url = typeof window !== "undefined" ? `${window.location.origin}/login` : "/login";
  return `Hi ${name.split(" ")[0]}, your Connex login for ${org}:\n${url}\nEmail: ${email}\nTemporary password: ${password}\nYou'll be asked to set your own password when you first sign in.`;
}
