// Mirror of public.role_permissions. The database is the source of truth (RLS + RPC checks);
// this copy only decides what the UI shows. A unit test keeps the two in sync with the migration.
export type Role = "owner" | "manager" | "agent";
export type Scope = "own" | "team" | "all";

export const PERMISSIONS: Record<Role, Record<string, Scope>> = {
  agent: {
    "leads.view": "own", "leads.create": "own", "leads.update": "own", "leads.delete": "own",
    "rivals.create": "all", "quotes.create": "own", "reports.own": "own",
  },
  manager: {
    "leads.view": "all", "leads.create": "all", "leads.update": "all", "leads.delete": "all",
    "leads.assign": "all", "leads.bulk": "all", "leads.export": "all", "leads.create_duplicate": "all",
    "rivals.create": "all", "rivals.update": "all", "rivals.verify": "all", "rivals.remove": "all",
    "quotes.create": "all", "reports.own": "all", "reports.team": "all",
    "import.create": "all", "form.manage": "all",
  },
  owner: {
    "leads.view": "all", "leads.create": "all", "leads.update": "all", "leads.delete": "all",
    "leads.assign": "all", "leads.bulk": "all", "leads.export": "all", "leads.create_duplicate": "all",
    "rivals.create": "all", "rivals.update": "all", "rivals.verify": "all", "rivals.remove": "all",
    "quotes.create": "all", "reports.own": "all", "reports.team": "all",
    "import.create": "all", "form.manage": "all",
    "settings.update": "all", "team.manage": "all", "audit.view": "all", "api.manage": "all", "data.manage": "all",
  },
};

export function can(role: Role | null | undefined, permission: string): boolean {
  if (!role) return false;
  return permission in PERMISSIONS[role];
}

export function scopeOf(role: Role | null | undefined, permission: string): Scope | null {
  if (!role) return null;
  return PERMISSIONS[role][permission] ?? null;
}
