"use client";
import { NoPermission, PageHeader } from "@/components/ui/misc";
import { useWorkspace } from "../workspace";
import { SECTIONS, SettingsNav, type SectionKey } from "./common";
import { ConsentSection, ProfileSection, RivalSettingsSection, RulesSection, WorkspaceSection } from "./sections-org";
import { LocationsSection, ReasonsSection, SourcesSection, StagesSection, TemplatesSection } from "./sections-lists";
import { AuditSection, DataSection, IntegrationsSection, TeamSection } from "./sections-admin";

const VIEWS: Record<SectionKey, () => React.ReactNode> = {
  profile: () => <ProfileSection />, workspace: () => <WorkspaceSection />, team: () => <TeamSection />, stages: () => <StagesSection />,
  locations: () => <LocationsSection />, sources: () => <SourcesSection />, reasons: () => <ReasonsSection />, rules: () => <RulesSection />,
  consent: () => <ConsentSection />, rivals: () => <RivalSettingsSection />, templates: () => <TemplatesSection />,
  integrations: () => <IntegrationsSection />, data: () => <DataSection />, audit: () => <AuditSection />,
};

export function SettingsScreen({ section }: { section: SectionKey }) {
  const { can } = useWorkspace();
  const def = SECTIONS.find((s) => s.key === section)!;
  const allowed = !def.perm || can(def.perm);
  return (
    <div>
      <PageHeader title="Settings" />
      <div className="grid gap-5 lg:grid-cols-[220px_minmax(0,1fr)]">
        <SettingsNav current={section} />
        <div className="min-w-0">{allowed ? VIEWS[section]() : <NoPermission what={`${def.label} settings`} />}</div>
      </div>
    </div>
  );
}
