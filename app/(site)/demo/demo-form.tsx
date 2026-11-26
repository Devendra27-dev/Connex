"use client";
import * as React from "react";
import { CheckCircle2 } from "lucide-react";
import { submitDemoRequest } from "@/server/public-actions";
import { Button } from "@/components/ui/button";
import { Checkbox, Field, Input, Select, Textarea } from "@/components/ui/form";

export function DemoForm({ whatsapp }: { whatsapp: string | null }) {
  const [v, setV] = React.useState({ name: "", brokerage: "", city: "", team_size: "", phone: "", best_time: "", message: "", consent: false, website: "" });
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [formError, setFormError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [done, setDone] = React.useState(false);
  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setV((s) => ({ ...s, [k]: e.target.value }));
  if (done) {
    return (
      <div role="status" className="rounded-[6px] border border-line p-8" data-testid="demo-thanks">
        <CheckCircle2 className="size-8 text-green" aria-hidden />
        <h2 className="mt-3 text-[24px] font-semibold tracking-[-0.02em]">Thanks, {v.name.split(" ")[0]} — we&apos;ll be in touch.</h2>
        <p className="mt-2 text-mute">We&apos;ll contact you on {v.phone}{v.best_time ? ` (${v.best_time})` : ""} to fix a time.</p>
        {whatsapp && <a href={whatsapp} target="_blank" rel="noopener noreferrer" className="mt-5 inline-flex h-11 items-center rounded-[5px] bg-ink px-4 text-sm font-semibold text-paper">Can&apos;t wait? WhatsApp us now</a>}
      </div>
    );
  }
  return (
    <form noValidate className="space-y-4 rounded-[6px] border border-line p-6" onSubmit={async (e) => {
      e.preventDefault();
      setBusy(true);
      const r = await submitDemoRequest({ ...v, consent: v.consent ? true : undefined });
      setBusy(false);
      if (r.ok) setDone(true); else { setErrors(r.fieldErrors ?? {}); setFormError(r.error); }
    }}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Your name" htmlFor="d-name" required error={errors.name}><Input id="d-name" autoComplete="name" maxLength={80} value={v.name} onChange={set("name")} aria-invalid={!!errors.name} /></Field>
        <Field label="Brokerage" htmlFor="d-brokerage" required error={errors.brokerage}><Input id="d-brokerage" autoComplete="organization" maxLength={120} value={v.brokerage} onChange={set("brokerage")} aria-invalid={!!errors.brokerage} /></Field>
        <Field label="City" htmlFor="d-city" required error={errors.city}><Input id="d-city" autoComplete="address-level2" maxLength={80} value={v.city} onChange={set("city")} aria-invalid={!!errors.city} /></Field>
        <Field label="Team size" htmlFor="d-team" required error={errors.team_size}>
          <Select id="d-team" value={v.team_size} onChange={set("team_size")} aria-invalid={!!errors.team_size}><option value="">Choose…</option><option>1–2</option><option>3–5</option><option>6–15</option><option>16–30</option><option>30+</option></Select>
        </Field>
        <Field label="Phone / WhatsApp" htmlFor="d-phone" required error={errors.phone}><Input id="d-phone" type="tel" inputMode="tel" autoComplete="tel" placeholder="98765 43210" value={v.phone} onChange={set("phone")} aria-invalid={!!errors.phone} /></Field>
        <Field label="Best time to reach you" htmlFor="d-time"><Input id="d-time" maxLength={80} placeholder="e.g. weekdays after 6 pm" value={v.best_time} onChange={set("best_time")} /></Field>
      </div>
      <Field label="Anything we should know? (optional)" htmlFor="d-msg"><Textarea id="d-msg" rows={3} maxLength={2000} value={v.message} onChange={set("message")} placeholder="How many leads a month, where they come from, what's hardest today…" /></Field>
      <div className="absolute -left-[9999px]" aria-hidden><label>Website <input tabIndex={-1} autoComplete="off" name="website" value={v.website} onChange={set("website")} /></label></div>
      <div>
        <Checkbox checked={v.consent} onChange={(e) => setV((s) => ({ ...s, consent: e.target.checked }))} label="Connex may contact me by phone or WhatsApp about this demo request. I can ask for my details to be deleted at any time." />
        {errors.consent && <p role="alert" className="pl-8 text-xs font-medium text-red">{errors.consent}</p>}
      </div>
      {formError && <p role="alert" className="text-sm font-medium text-red">{formError}</p>}
      <Button type="submit" size="lg" variant="red" loading={busy} data-testid="demo-submit">Book my demo</Button>
    </form>
  );
}
