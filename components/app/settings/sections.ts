// Shared between server (route validation) and client (nav): must not be a client module.
export const SECTIONS = [
  { key: "profile", label: "Profile", perm: null },
  { key: "workspace", label: "Workspace", perm: "settings.update" },
  { key: "team", label: "Team", perm: "team.manage" },
  { key: "stages", label: "Stages", perm: "settings.update" },
  { key: "locations", label: "Locations", perm: "settings.update" },
  { key: "sources", label: "Lead sources", perm: "settings.update" },
  { key: "reasons", label: "Win / loss reasons", perm: "settings.update" },
  { key: "rules", label: "Rules & SLA", perm: "settings.update" },
  { key: "consent", label: "Consent", perm: "settings.update" },
  { key: "rivals", label: "Rival settings", perm: "settings.update" },
  { key: "templates", label: "Message templates", perm: "settings.update" },
  { key: "integrations", label: "Integrations", perm: "form.manage" },
  { key: "data", label: "Data & privacy", perm: "data.manage" },
  { key: "audit", label: "Audit log", perm: "audit.view" },
] as const;
export type SectionKey = (typeof SECTIONS)[number]["key"];
