"use client";
import * as React from "react";
import Link from "next/link";
import { useQueries, useQueryClient } from "@tanstack/react-query";
import { DndContext, KeyboardSensor, PointerSensor, TouchSensor, useDraggable, useDroppable, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { Flame, GripVertical } from "lucide-react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { formatMoney } from "@/lib/money";
import { formatRelative } from "@/lib/time";
import { cn } from "@/lib/utils";
import { ErrorState, Skeleton } from "@/components/ui/misc";
import { useOrgData, useWorkspace, type Stage } from "../workspace";
import { StageChangeDialog } from "../stage-dialog";
import type { LeadCard } from "../today";

const PER_COLUMN = 50;

export function KanbanBoard({ filter }: { filter: Record<string, unknown> }) {
  const { orgId, ws, readOnly, can } = useWorkspace();
  const { stages } = useOrgData();
  const qc = useQueryClient();
  const { stage_ids: _ignored, ...base } = filter as Record<string, unknown> & { stage_ids?: string[] };
  void _ignored;
  const cols = useQueries({
    queries: stages.map((s) => ({
      queryKey: ["leads", orgId, "kanban", s.id, base],
      queryFn: async () => {
        const sb = supabaseBrowser();
        const f = { ...base, stage_ids: [s.id] };
        const rows = await sb.rpc("search_leads", { p_org: orgId, p_f: f, p_sort: "updated_at", p_desc: true, p_limit: PER_COLUMN, p_offset: 0 });
        if (rows.error) throw rows.error;
        return rows.data as { rows: LeadCard[]; total: number };
      },
    })),
  });
  const [pending, setPending] = React.useState<{ lead: LeadCard; to: Stage } | null>(null);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 220, tolerance: 6 } }),
    useSensor(KeyboardSensor),
  );
  const canMove = !readOnly && can("leads.update");
  const all = cols.flatMap((c) => c.data?.rows ?? []);

  function onDragEnd(e: DragEndEvent) {
    const lead = all.find((l) => l.id === e.active.id);
    const to = stages.find((s) => s.id === e.over?.id);
    if (!lead || !to || to.id === lead.stage_id) return;
    setPending({ lead, to });
  }

  if (cols.some((c) => c.isError)) return <ErrorState message="Couldn't load the board." onRetry={() => cols.forEach((c) => c.refetch())} />;

  return (
    <>
      <DndContext sensors={sensors} onDragEnd={onDragEnd}>
        <div className="-mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-4 md:mx-0 md:px-0" data-testid="kanban">
          {stages.map((s, i) => {
            const q = cols[i];
            const total = q?.data?.total ?? 0;
            const budget = (q?.data?.rows ?? []).reduce((a, l) => a + (l.budget_max ?? l.budget_min ?? 0), 0);
            return (
              <Column key={s.id} stage={s} count={total} budget={formatMoney(budget, ws.currency)} truncated={total > PER_COLUMN}>
                {q?.isLoading && <><Skeleton className="h-20" /><Skeleton className="h-20" /></>}
                {q?.data?.rows.map((l) => <Card key={l.id} lead={l} draggable={canMove} stages={stages} onMove={(to) => setPending({ lead: l, to })} />)}
                {q?.data && q.data.rows.length === 0 && <p className="px-2 py-6 text-center text-xs text-mute">No leads</p>}
              </Column>
            );
          })}
        </div>
      </DndContext>
      {pending && (
        <StageChangeDialog lead={pending.lead} to={pending.to} onClose={() => setPending(null)}
          onDone={() => { void qc.invalidateQueries({ queryKey: ["leads", orgId] }); void qc.invalidateQueries({ queryKey: ["today", orgId] }); }} />
      )}
    </>
  );
}

function Column({ stage, count, budget, truncated, children }: { stage: Stage; count: number; budget: string; truncated: boolean; children: React.ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id: stage.id });
  return (
    <section ref={setNodeRef} aria-label={`${stage.label} column, ${count} leads`} data-testid={`kanban-col-${stage.key}`}
      className={cn("flex w-[272px] shrink-0 snap-start flex-col rounded-[6px] border bg-wash", isOver ? "border-ink" : "border-line")}>
      <header className="border-b border-line px-3 py-2.5">
        <div className="flex items-center justify-between gap-2">
          <h2 className={cn("text-sm font-semibold", stage.key === "negotiation" && "text-red")}>{stage.label}</h2>
          <span className="tabular rounded bg-paper px-1.5 text-xs font-bold">{count}</span>
        </div>
        <p className="tabular text-xs text-mute">{budget} in budgets{truncated ? " (top 50)" : ""}</p>
      </header>
      <div className="flex max-h-[68vh] flex-col gap-2 overflow-y-auto p-2">{children}</div>
    </section>
  );
}

function Card({ lead, draggable, stages, onMove }: { lead: LeadCard; draggable: boolean; stages: Stage[]; onMove: (s: Stage) => void }) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({ id: lead.id, disabled: !draggable });
  return (
    <article ref={setNodeRef} style={transform ? { transform: `translate3d(${transform.x}px, ${transform.y}px, 0)` } : undefined}
      className={cn("rounded-[5px] border border-line bg-paper p-2.5 shadow-sm", isDragging && "z-10 opacity-80 shadow-lg")} data-testid="kanban-card">
      <div className="flex items-start gap-1.5">
        {draggable && (
          <button type="button" className="-ml-1 mt-0.5 cursor-grab touch-none text-mute-2 active:cursor-grabbing" aria-label={`Drag ${lead.name}`} {...listeners} {...attributes}>
            <GripVertical className="size-4" aria-hidden />
          </button>
        )}
        <div className="min-w-0 flex-1">
          <Link href={`/app/leads/${lead.id}`} className="block truncate text-sm font-semibold hover:underline">{lead.name}{lead.is_hot && <Flame className="ml-1 inline size-3.5 text-red" aria-label="Hot" />}</Link>
          <p className="truncate text-xs text-mute">{lead.owner_name ?? "Unassigned"} · {lead.last_contacted_at ? formatRelative(lead.last_contacted_at) : "never contacted"}</p>
          {(lead.budget_max || lead.budget_min) && <p className="tabular text-xs font-semibold">{formatMoney(lead.budget_max ?? lead.budget_min, lead.currency)}</p>}
        </div>
      </div>
      {draggable && (
        <select aria-label={`Move ${lead.name} to stage`} className="mt-2 h-8 w-full rounded border border-line bg-paper px-1 text-xs" value=""
          onChange={(e) => { const s = stages.find((x) => x.id === e.target.value); if (s) onMove(s); }}>
          <option value="">Move to…</option>
          {stages.filter((s) => s.id !== lead.stage_id).map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
        </select>
      )}
    </article>
  );
}
