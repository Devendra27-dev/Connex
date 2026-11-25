"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { Command } from "cmdk";
import * as D from "@radix-ui/react-dialog";
import { useQuery } from "@tanstack/react-query";
import { Building2, Clock, MapPin, Search, User, Tag } from "lucide-react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { formatPhone } from "@/lib/phone";
import { formatMoney } from "@/lib/money";
import { propertyTypeLabel } from "@/lib/labels";
import { useWorkspace } from "./workspace";

type Results = {
  leads: Array<{ id: string; name: string; phone: string; stage_label: string; owner_name: string | null }>;
  agencies: Array<{ id: string; name: string; city: string | null }>;
  locations: Array<{ id: string; name: string; city: string | null }>;
  rivals: Array<{ id: string; agency: string; location: string; property_type: string; bhk: string | null; price: number; currency: string }>;
};

const RECENT_KEY = "cx_recent_searches";
function readRecent(): string[] {
  try { return JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]"); } catch { return []; }
}
function pushRecent(q: string) {
  try { localStorage.setItem(RECENT_KEY, JSON.stringify([q, ...readRecent().filter((x) => x !== q)].slice(0, 6))); } catch { /* ignore */ }
}

export function CommandPalette({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const { orgId } = useWorkspace();
  const router = useRouter();
  const [q, setQ] = React.useState("");
  const [debounced, setDebounced] = React.useState("");
  const [recent, setRecent] = React.useState<string[]>([]);
  React.useEffect(() => { if (open) { setRecent(readRecent()); setQ(""); } }, [open]);
  React.useEffect(() => { const t = setTimeout(() => setDebounced(q.trim()), 150); return () => clearTimeout(t); }, [q]);

  const res = useQuery({
    queryKey: ["search", orgId, debounced],
    enabled: open && debounced.length >= 2,
    staleTime: 10_000,
    queryFn: async () => {
      const { data, error } = await supabaseBrowser().rpc("global_search", { p_org: orgId, p_q: debounced });
      if (error) throw error;
      return data as Results;
    },
  });

  function go(href: string) {
    if (debounced) pushRecent(debounced);
    onOpenChange(false);
    router.push(href);
  }
  const r = res.data;
  const empty = r && !r.leads.length && !r.agencies.length && !r.locations.length && !r.rivals.length;
  const itemCls = "flex min-h-11 cursor-pointer items-center gap-3 rounded px-3 py-2 text-sm data-[selected=true]:bg-wash";

  return (
    <D.Root open={open} onOpenChange={onOpenChange}>
      <D.Portal>
        <D.Overlay className="fixed inset-0 z-50 bg-ink/40" />
        <D.Content className="fixed left-1/2 top-[8vh] z-50 w-[calc(100vw-24px)] max-w-[620px] -translate-x-1/2 overflow-hidden rounded-[6px] bg-paper shadow-2xl" aria-describedby={undefined}>
          <D.Title className="sr-only">Search</D.Title>
          <Command shouldFilter={false} label="Global search">
            <div className="flex items-center gap-2 border-b border-line px-4">
              <Search className="size-4 text-mute" aria-hidden />
              <Command.Input value={q} onValueChange={setQ} autoFocus placeholder="Name, phone (or last 4 digits), agency, location…"
                className="h-14 w-full bg-transparent text-[15px] outline-none placeholder:text-mute-2" data-testid="search-input" />
            </div>
            <Command.List className="max-h-[60vh] overflow-y-auto p-2">
              {debounced.length < 2 && recent.length > 0 && (
                <Command.Group heading="Recent" className="text-xs font-semibold text-mute [&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:py-2">
                  {recent.map((s) => (
                    <Command.Item key={s} value={`recent-${s}`} onSelect={() => setQ(s)} className={itemCls}>
                      <Clock className="size-4 text-mute" aria-hidden /><span className="text-ink">{s}</span>
                    </Command.Item>
                  ))}
                </Command.Group>
              )}
              {debounced.length < 2 && recent.length === 0 && <p className="px-3 py-6 text-center text-sm text-mute">Type at least 2 characters.</p>}
              {res.isFetching && !r && <p className="px-3 py-6 text-center text-sm text-mute">Searching…</p>}
              {empty && <p className="px-3 py-6 text-center text-sm text-mute">No matches for “{debounced}”.</p>}
              {r && r.leads.length > 0 && (
                <Command.Group heading="Leads" className="text-xs font-semibold text-mute [&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:py-2">
                  {r.leads.map((l) => (
                    <Command.Item key={l.id} value={`lead-${l.id}`} onSelect={() => go(`/app/leads/${l.id}`)} className={itemCls}>
                      <User className="size-4 text-mute" aria-hidden />
                      <span className="min-w-0 flex-1 text-ink"><span className="font-semibold">{l.name}</span> <span className="text-mute">{formatPhone(l.phone)}</span></span>
                      <span className="text-xs text-mute">{l.stage_label}</span>
                    </Command.Item>
                  ))}
                </Command.Group>
              )}
              {r && r.agencies.length > 0 && (
                <Command.Group heading="Agencies" className="text-xs font-semibold text-mute [&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:py-2">
                  {r.agencies.map((a) => (
                    <Command.Item key={a.id} value={`agency-${a.id}`} onSelect={() => go(`/app/competitors?agency=${a.id}`)} className={itemCls}>
                      <Building2 className="size-4 text-mute" aria-hidden /><span className="text-ink">{a.name}</span><span className="text-xs text-mute">{a.city}</span>
                    </Command.Item>
                  ))}
                </Command.Group>
              )}
              {r && r.locations.length > 0 && (
                <Command.Group heading="Locations" className="text-xs font-semibold text-mute [&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:py-2">
                  {r.locations.map((l) => (
                    <Command.Item key={l.id} value={`loc-${l.id}`} onSelect={() => go(`/app/leads?loc=${l.id}`)} className={itemCls}>
                      <MapPin className="size-4 text-mute" aria-hidden /><span className="text-ink">{l.name}</span><span className="text-xs text-mute">leads who want this pocket</span>
                    </Command.Item>
                  ))}
                </Command.Group>
              )}
              {r && r.rivals.length > 0 && (
                <Command.Group heading="Rival listings" className="text-xs font-semibold text-mute [&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:py-2">
                  {r.rivals.map((x) => (
                    <Command.Item key={x.id} value={`rival-${x.id}`} onSelect={() => go(`/app/competitors?loc=${encodeURIComponent(x.location)}`)} className={itemCls}>
                      <Tag className="size-4 text-mute" aria-hidden />
                      <span className="min-w-0 flex-1 truncate text-ink">{x.agency} · {x.bhk ? `${x.bhk} BHK ` : ""}{propertyTypeLabel(x.property_type)} · {x.location}</span>
                      <span className="tabular text-xs font-semibold text-ink">{formatMoney(x.price, x.currency)}</span>
                    </Command.Item>
                  ))}
                </Command.Group>
              )}
            </Command.List>
          </Command>
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}
