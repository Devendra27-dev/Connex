"use client";
import * as React from "react";
import { submitTakedown } from "@/server/public-actions";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/form";

export function TakedownForm() {
  const [v, setV] = React.useState({ name: "", contact: "", agency: "", details: "", website: "" });
  const [busy, setBusy] = React.useState(false);
  const [msg, setMsg] = React.useState<{ ok: boolean; text: string } | null>(null);
  if (msg?.ok) return <p role="status" className="mt-4 rounded-[6px] border border-line bg-wash p-4 font-semibold" data-testid="takedown-done">{msg.text}</p>;
  return (
    <form className="mt-4 space-y-4 rounded-[6px] border border-line p-5 not-prose" noValidate onSubmit={async (e) => {
      e.preventDefault();
      setBusy(true);
      const r = await submitTakedown(v);
      setBusy(false);
      setMsg(r.ok ? { ok: true, text: "Thank you — we've received your request and will respond within 72 hours." } : { ok: false, text: r.error });
    }}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Your name" htmlFor="td-name" required><Input id="td-name" maxLength={120} value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} /></Field>
        <Field label="Email or phone" htmlFor="td-contact" required><Input id="td-contact" maxLength={200} value={v.contact} onChange={(e) => setV({ ...v, contact: e.target.value })} /></Field>
      </div>
      <Field label="Agency" htmlFor="td-agency"><Input id="td-agency" maxLength={120} value={v.agency} onChange={(e) => setV({ ...v, agency: e.target.value })} /></Field>
      <Field label="Which entry, and why?" htmlFor="td-details" required hint="Pocket, property type, price and approximate date help us find it."><Textarea id="td-details" rows={4} maxLength={3000} value={v.details} onChange={(e) => setV({ ...v, details: e.target.value })} /></Field>
      <div className="absolute -left-[9999px]" aria-hidden><label>Website <input tabIndex={-1} autoComplete="off" value={v.website} onChange={(e) => setV({ ...v, website: e.target.value })} /></label></div>
      {msg && !msg.ok && <p role="alert" className="text-sm font-medium text-red">{msg.text}</p>}
      <Button type="submit" loading={busy}>Send removal request</Button>
    </form>
  );
}
