"use client";
import * as React from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabaseBrowser } from "@/lib/supabase/client";
import { errorMessage } from "@/lib/utils";
import { formatDateTime } from "@/lib/time";
import { Button } from "@/components/ui/button";
import { Checkbox, Field, Input, Select, Textarea, Toggle } from "@/components/ui/form";
import { Badge } from "@/components/ui/misc";
import { useWorkspace } from "../workspace";
import { Section, useSaveSettings } from "./common";

const sb = () => supabaseBrowser();

export function ProfileSection() {
  const { me, refreshMe } = useWorkspace();
  const [name, setName] = React.useState(me.profile.name);
  const [phone, setPhone] = React.useState(me.profile.phone ?? "");
  const [busy, setBusy] = React.useState(false);
  return (
    <Section title="Your profile" description="Your name appears on ledger entries, quotes and WhatsApp templates.">
      <div className="grid max-w-xl gap-4 sm:grid-cols-2">
        <Field label="Name" htmlFor="pf-name"><Input id="pf-name" maxLength={80} value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label="Phone" htmlFor="pf-phone"><Input id="pf-phone" type="tel" maxLength={20} value={phone} onChange={(e) => setPhone(e.target.value)} /></Field>
        <Field label="Email" htmlFor="pf-email" hint="Ask your workspace owner or Connex to change your login email."><Input id="pf-email" value={me.profile.email} disabled /></Field>
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        <Button loading={busy} disabled={name.trim().length < 2} onClick={async () => {
          setBusy(true);
          const { error } = await sb().from("profiles").update({ name: name.trim(), phone: phone.trim() || null }).eq("id", me.user_id);
          setBusy(false);
          if (error) return toast.error(errorMessage(error));
          await refreshMe();
          toast.success("Profile saved");
        }}>Save profile</Button>
        <Button asChild variant="outline"><Link href="/account/password">Change password</Link></Button>
      </div>
    </Section>
  );
}

const TIMEZONES = ["Asia/Kolkata", "Asia/Dubai", "Asia/Singapore", "Europe/London", "America/New_York", "America/Chicago", "America/Los_Angeles", "Australia/Sydney"];

/** Downscale an uploaded logo to ≤256 px PNG data URL (keeps the row small; no storage bucket needed). */
async function logoToDataUrl(file: File): Promise<string> {
  if (!/^image\/(png|jpeg|webp|svg\+xml)$/.test(file.type)) throw new Error("Use a PNG, JPG, WebP or SVG image");
  if (file.size > 2 * 1024 * 1024) throw new Error("Logo must be 2 MB or smaller");
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error("Couldn't read that image")); i.src = url; });
    const scale = Math.min(1, 256 / Math.max(img.width, img.height));
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(img.width * scale));
    c.height = Math.max(1, Math.round(img.height * scale));
    c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL("image/png");
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function WorkspaceSection() {
  const { ws } = useWorkspace();
  const save = useSaveSettings();
  const [v, setV] = React.useState({ name: ws.name, city: ws.city ?? "", timezone: ws.timezone, currency: ws.currency, week_start: 1, logo: ws.logo_data_url });
  const [busy, setBusy] = React.useState(false);
  return (
    <Section title="Workspace" description="Shown on quotes, the public lead form and share pages.">
      <div className="grid max-w-2xl gap-4 sm:grid-cols-2">
        <Field label="Brokerage name" htmlFor="ws-name" required><Input id="ws-name" maxLength={120} value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} /></Field>
        <Field label="City" htmlFor="ws-city"><Input id="ws-city" maxLength={80} value={v.city} onChange={(e) => setV({ ...v, city: e.target.value })} /></Field>
        <Field label="Time zone" htmlFor="ws-tz" hint="Due dates, 'today' and reports use this zone."><Select id="ws-tz" value={v.timezone} onChange={(e) => setV({ ...v, timezone: e.target.value })}>{TIMEZONES.map((t) => <option key={t} value={t}>{t}</option>)}</Select></Field>
        <Field label="Currency" htmlFor="ws-cur" hint="Existing amounts keep their own currency."><Select id="ws-cur" value={v.currency} onChange={(e) => setV({ ...v, currency: e.target.value as typeof v.currency })}><option value="INR">₹ INR (Lakh / Crore)</option><option value="USD">$ USD</option><option value="GBP">£ GBP</option></Select></Field>
        <Field label="Week starts on" htmlFor="ws-week"><Select id="ws-week" value={v.week_start} onChange={(e) => setV({ ...v, week_start: Number(e.target.value) })}><option value={1}>Monday</option><option value={0}>Sunday</option></Select></Field>
        <Field label="Logo" htmlFor="ws-logo" hint="PNG/JPG/SVG, resized to 256 px.">
          <div className="flex items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element -- local data URL preview */}
            {v.logo && <img src={v.logo} alt="Current logo" className="h-10 w-auto rounded border border-line" />}
            <Input id="ws-logo" type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" className="h-11 py-2"
              onChange={async (e) => { const f = e.target.files?.[0]; if (!f) return; try { setV({ ...v, logo: await logoToDataUrl(f) }); } catch (err) { toast.error((err as Error).message); } }} />
            {v.logo && <Button size="sm" variant="ghost" onClick={() => setV({ ...v, logo: null })}>Remove</Button>}
          </div>
        </Field>
      </div>
      <Button className="mt-4" loading={busy} disabled={v.name.trim().length < 2} onClick={async () => {
        setBusy(true);
        await save(null, { name: v.name.trim(), city: v.city.trim() || null, timezone: v.timezone, currency: v.currency, week_start: v.week_start, logo_data_url: v.logo });
        setBusy(false);
      }}>Save workspace</Button>
    </Section>
  );
}

export function RulesSection() {
  const { ws } = useWorkspace();
  const save = useSaveSettings();
  const s = ws.settings;
  const [v, setV] = React.useState({ sla_hours: s.sla_hours ?? 2, no_contact_days: s.no_contact_days ?? 7, dormant_days: s.dormant_days ?? 30, auto_stage_on_contact: s.auto_stage_on_contact ?? true, shared_pool: s.shared_pool ?? false, digest_hour: s.digest_hour ?? 20 });
  const [busy, setBusy] = React.useState(false);
  const num = (k: keyof typeof v, min: number, max: number) => (e: React.ChangeEvent<HTMLInputElement>) => setV({ ...v, [k]: Math.min(max, Math.max(min, Number(e.target.value) || min)) });
  return (
    <Section title="Rules & SLA" description="These drive the red 'Not contacted' queue, the dormant revival list and the daily digest. Due times are computed live, so changes apply immediately.">
      <div className="grid max-w-2xl gap-4 sm:grid-cols-2">
        <Field label="First-contact SLA (hours)" htmlFor="r-sla" hint="A new lead turns red if nobody logs a contact within this time."><Input id="r-sla" type="number" min={1} max={72} value={v.sla_hours} onChange={num("sla_hours", 1, 72)} /></Field>
        <Field label="Flag after no contact for (days)" htmlFor="r-nc"><Input id="r-nc" type="number" min={1} max={60} value={v.no_contact_days} onChange={num("no_contact_days", 1, 60)} /></Field>
        <Field label="Dormant after (days without contact)" htmlFor="r-dm"><Input id="r-dm" type="number" min={7} max={365} value={v.dormant_days} onChange={num("dormant_days", 7, 365)} /></Field>
        <Field label="Daily digest hour (local time)" htmlFor="r-dg"><Select id="r-dg" value={v.digest_hour} onChange={(e) => setV({ ...v, digest_hour: Number(e.target.value) })}>{Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{String(h).padStart(2, "0")}:00</option>)}</Select></Field>
      </div>
      <div className="mt-2 max-w-2xl">
        <Toggle checked={v.auto_stage_on_contact} onChange={(x) => setV({ ...v, auto_stage_on_contact: x })} label="Move New → Contacted automatically on the first logged contact" />
        <Toggle checked={v.shared_pool} onChange={(x) => setV({ ...v, shared_pool: x })} label="Shared pool: agents can see and claim unassigned leads" />
      </div>
      <p className="mt-2 text-xs text-mute">Working-hours SLA clocks (pausing overnight) are not in this version — the SLA counts wall-clock hours.</p>
      <Button className="mt-4" loading={busy} onClick={async () => { setBusy(true); await save(v); setBusy(false); }}>Save rules</Button>
    </Section>
  );
}

export function ConsentSection() {
  const { orgId, ws, me } = useWorkspace();
  const save = useSaveSettings();
  const qc = useQueryClient();
  const [lang, setLang] = React.useState("en");
  const q = useQuery({
    queryKey: ["consent-texts", orgId],
    queryFn: async () => {
      const { data, error } = await sb().from("consent_texts").select("id,language,version,body,created_at").eq("org_id", orgId).order("version", { ascending: false });
      if (error) throw error;
      return data as Array<{ id: string; language: string; version: number; body: string; created_at: string }>;
    },
  });
  const current = q.data?.find((c) => c.language === lang);
  const [body, setBody] = React.useState<string | null>(null);
  const text = body ?? current?.body ?? "";
  const [busy, setBusy] = React.useState(false);
  return (
    <Section title="Consent notice" description="Shown on your public lead form and recorded (with its version number) on every consent. Changing the text creates a new version; old versions stay on record.">
      <div className="mb-3 flex gap-2">
        {[["en", "English"], ["mr", "मराठी"], ["hi", "हिन्दी"]].map(([k, l]) => <Button key={k} size="sm" variant={lang === k ? "primary" : "outline"} onClick={() => { setLang(k); setBody(null); }}>{l}</Button>)}
      </div>
      <Field label={`Notice text (${current ? `current v${current.version}` : "not set"})`} htmlFor="cn-body" hint="Plain language: who you are, why you'll contact them, how to withdraw.">
        <Textarea id="cn-body" rows={5} maxLength={3000} value={text} onChange={(e) => setBody(e.target.value)} />
      </Field>
      <Button className="mt-3" loading={busy} disabled={!text.trim() || text === current?.body || text.trim().length < 10} onClick={async () => {
        setBusy(true);
        const next = (q.data?.filter((c) => c.language === lang)[0]?.version ?? 0) + 1;
        const { error } = await sb().from("consent_texts").insert({ org_id: orgId, language: lang, version: next, body: text.trim(), created_by: me.user_id });
        if (error) { setBusy(false); return toast.error(errorMessage(error)); }
        if (lang === "en") await save({ consent_text_version: next });
        setBusy(false);
        setBody(null);
        void qc.invalidateQueries({ queryKey: ["consent-texts", orgId] });
        toast.success(`Saved as version ${next}`);
      }}>Save as new version</Button>
      <h3 className="mb-2 mt-6 text-sm font-semibold">Version history</h3>
      <ul className="space-y-2 text-sm">
        {q.data?.map((c) => (
          <li key={c.id} className="rounded-[5px] border border-line p-3">
            <p className="text-xs text-mute">{c.language.toUpperCase()} · v{c.version} · {formatDateTime(c.created_at, ws.timezone)}{c.language === "en" && c.version === ws.settings.consent_text_version && <Badge tone="green" className="ml-2">current</Badge>}</p>
            <p className="mt-1">{c.body}</p>
          </li>
        ))}
      </ul>
    </Section>
  );
}

export const PORTAL_MANUAL_ACCEPTANCE =
  "I understand that \"Portal (manual)\" entries may only contain facts typed by a person (agency, type, pocket, price, date seen) from a publicly visible listing. We will never copy descriptions, photos, listing text, seller names, phone numbers or links, never bulk-copy a portal, and never use automated tools. Portal terms of use may still restrict this; my brokerage accepts that risk, and we will remove any entry within 72 hours of a takedown request.";

export function RivalSettingsSection() {
  const { ws, me } = useWorkspace();
  const save = useSaveSettings();
  const [accept, setAccept] = React.useState(false);
  const allowed = ws.country === "IN" && ws.features?.portal_manual_allowed;
  const accepted = !!ws.settings.portal_manual_accepted_at;
  return (
    <Section title="Rival data sources" description="Every rival entry needs a source. Green sources (own observation, client-provided, partner, licensed, public register) are always available.">
      {ws.country !== "IN" ? (
        <p className="text-sm text-mute">The “Portal (manual)” source is not available for workspaces outside India.</p>
      ) : !allowed ? (
        <p className="text-sm text-mute">The “Portal (manual)” source is off for your workspace. Contact Connex if you want it reviewed.</p>
      ) : (
        <div className="max-w-2xl space-y-3">
          <p className="rounded-[5px] border border-amber/40 bg-[#fbf1dc] p-3 text-sm">{PORTAL_MANUAL_ACCEPTANCE}</p>
          {!accepted && <Checkbox checked={accept} onChange={(e) => setAccept(e.target.checked)} label="I accept this on behalf of my brokerage" />}
          {accepted && <p className="text-xs text-mute">Accepted {formatDateTime(ws.settings.portal_manual_accepted_at!, ws.timezone)}.</p>}
          <Toggle checked={!!ws.settings.portal_manual_enabled} disabled={!accepted && !accept} label="Allow the “Portal (manual)” source"
            onChange={async (on) => {
              await save(on && !accepted ? { portal_manual_enabled: true, portal_manual_accepted_at: new Date().toISOString(), ...({ portal_manual_accepted_by: me.user_id } as object) } : { portal_manual_enabled: on });
            }} />
        </div>
      )}
      <p className="mt-4 text-sm">Read the <Link href="/data-policy" className="font-semibold underline underline-offset-4" target="_blank">Data Sources Policy</Link>. Connex never scrapes or auto-imports any website.</p>
    </Section>
  );
}
