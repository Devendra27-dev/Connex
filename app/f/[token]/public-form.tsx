"use client";
import * as React from "react";
import { CheckCircle2 } from "lucide-react";
import { submitPublicForm } from "@/server/public-actions";
import { Button } from "@/components/ui/button";
import { Checkbox, Field, Input, Textarea } from "@/components/ui/form";
import { PhoneInput } from "@/components/ui/inputs";

export function PublicLeadForm({ token, orgName, consentText, consentVersion }: { token: string; orgName: string; consentText: string; consentVersion: number }) {
  const [v, setV] = React.useState({ name: "", phone: "", email: "", interest: "", message: "", consent: false, website: "" });
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [formError, setFormError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [done, setDone] = React.useState(false);
  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setV((s) => ({ ...s, [k]: e.target.value }));
  if (done) {
    return (
      <div role="status" className="rounded-[6px] border border-line p-6 text-center" data-testid="form-thanks">
        <CheckCircle2 className="mx-auto size-8 text-green" aria-hidden />
        <p className="mt-3 text-lg font-semibold">Thank you — we&apos;ve got your details.</p>
        <p className="mt-1 text-sm text-mute">Someone from {orgName} will contact you soon.</p>
      </div>
    );
  }
  return (
    <form noValidate className="space-y-4" onSubmit={async (e) => {
      e.preventDefault();
      setBusy(true);
      const r = await submitPublicForm(token, { ...v, consent: v.consent ? true : undefined, consent_version: consentVersion });
      setBusy(false);
      if (r.ok) setDone(true);
      else { setErrors(r.fieldErrors ?? {}); setFormError(r.error); }
    }}>
      <Field label="Your name" htmlFor="pf-name" required error={errors.name}><Input id="pf-name" autoComplete="name" value={v.name} onChange={set("name")} aria-invalid={!!errors.name} /></Field>
      <Field label="Phone / WhatsApp" htmlFor="pf-phone" required error={errors.phone}>
        <PhoneInput id="pf-phone" value={v.phone} error={errors.phone} onChange={(raw) => setV((s) => ({ ...s, phone: raw }))} />
      </Field>
      <Field label="Email (optional)" htmlFor="pf-email" error={errors.email}><Input id="pf-email" type="email" autoComplete="email" value={v.email} onChange={set("email")} /></Field>
      <Field label="What are you looking for?" htmlFor="pf-interest"><Input id="pf-interest" maxLength={120} placeholder="e.g. 2 BHK near College Road" value={v.interest} onChange={set("interest")} /></Field>
      <Field label="Message (optional)" htmlFor="pf-msg"><Textarea id="pf-msg" rows={3} maxLength={1000} value={v.message} onChange={set("message")} /></Field>
      <div className="absolute -left-[9999px]" aria-hidden><label>Website <input tabIndex={-1} autoComplete="off" value={v.website} onChange={set("website")} name="website" /></label></div>
      <div className="rounded-[5px] bg-wash p-3">
        <Checkbox checked={v.consent} onChange={(e) => setV((s) => ({ ...s, consent: e.target.checked }))} label={<span className="text-sm">{consentText}</span>} />
        <p className="pl-8 text-xs text-mute">Notice version {consentVersion}</p>
        {errors.consent && <p role="alert" className="pl-8 text-xs font-medium text-red">{errors.consent}</p>}
      </div>
      {formError && <p role="alert" className="text-sm font-medium text-red">{formError}</p>}
      <Button type="submit" size="lg" className="w-full" loading={busy} data-testid="pf-submit">Send enquiry</Button>
    </form>
  );
}
