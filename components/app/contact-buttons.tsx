"use client";
import * as React from "react";
import { MessageCircle, Phone, PenLine } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/dialog";
import { Field, Select, Textarea } from "@/components/ui/form";
import { fillTemplate, telLink, whatsAppLink } from "@/lib/phone";
import { copyText, cn } from "@/lib/utils";
import { toast } from "sonner";
import { useOutcome, type OutcomeLead } from "./outcome-sheet";
import { useOrgData, useWorkspace } from "./workspace";

export function ContactButtons({
  lead,
  compact,
  className,
  property,
}: {
  lead: OutcomeLead;
  compact?: boolean;
  className?: string;
  property?: string;
}) {
  const { open } = useOutcome();
  const { readOnly } = useWorkspace();
  const [wa, setWa] = React.useState(false);
  const blocked = lead.consent_status === "withdrawn";
  const size = compact ? "sm" : "md";

  return (
    <div className={cn("flex items-center gap-2", className)}>
      <Button asChild variant="outline" size={size} aria-label={`Call ${lead.name}`}>
        <a
          href={telLink(lead.phone_e164)}
          onClick={() => {
            if (!readOnly) setTimeout(() => open(lead, { channel: "call" }), 400);
          }}
        >
          <Phone className="size-4" aria-hidden />
          {!compact && "Call"}
        </a>
      </Button>
      <Button
        variant="outline"
        size={size}
        aria-label={blocked ? `WhatsApp disabled: ${lead.name} withdrew consent` : `WhatsApp ${lead.name}`}
        title={blocked ? "Consent withdrawn — messaging is blocked for this lead" : undefined}
        disabled={blocked}
        onClick={() => setWa(true)}
      >
        <MessageCircle className="size-4" aria-hidden />
        {!compact && "WhatsApp"}
      </Button>
      {!readOnly && (
        <Button size={size} aria-label={`Log contact with ${lead.name}`} onClick={() => open(lead, { channel: "call" })} data-testid="log-button">
          <PenLine className="size-4" aria-hidden />
          Log
        </Button>
      )}
      {wa && <WhatsAppComposer lead={lead} property={property} onClose={() => setWa(false)} onSent={() => !readOnly && open(lead, { channel: "whatsapp", outcome: "message_sent" })} />}
    </div>
  );
}

function WhatsAppComposer({ lead, property, onClose, onSent }: { lead: OutcomeLead; property?: string; onClose: () => void; onSent: () => void }) {
  const { me, ws } = useWorkspace();
  const { templates } = useOrgData();
  const vars = { name: lead.name.split(" ")[0], agent: me.profile.name || "your agent", brokerage: ws.name, property: property ?? "your requirement" };
  const [tpl, setTpl] = React.useState<string>("");
  const [text, setText] = React.useState(fillTemplate(ws.settings.whatsapp_default_text ?? "", vars));
  return (
    <Modal
      open
      onOpenChange={(o) => !o && onClose()}
      title={`WhatsApp ${lead.name}`}
      description="Opens WhatsApp with this message. Nothing is sent automatically — you press send in WhatsApp."
      footer={
        <>
          <Button variant="outline" onClick={async () => { if (await copyText(text)) toast.success("Message copied"); }}>Copy text</Button>
          <Button asChild variant="outline">
            <a href={whatsAppLink(lead.phone_e164)} target="_blank" rel="noopener noreferrer" onClick={() => { onClose(); onSent(); }}>Open without text</a>
          </Button>
          <Button asChild>
            <a href={whatsAppLink(lead.phone_e164, text.trim() || undefined)} target="_blank" rel="noopener noreferrer" onClick={() => { onClose(); onSent(); }}>
              Open WhatsApp
            </a>
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {templates.length > 0 && (
          <Field label="Template" htmlFor="wa-tpl">
            <Select id="wa-tpl" value={tpl} onChange={(e) => {
              setTpl(e.target.value);
              const t = templates.find((x) => x.id === e.target.value);
              if (t) setText(fillTemplate(t.body, vars));
            }}>
              <option value="">Default greeting</option>
              {templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </Select>
          </Field>
        )}
        <Field label="Message (editable)" htmlFor="wa-text">
          <Textarea id="wa-text" rows={5} value={text} maxLength={1000} onChange={(e) => setText(e.target.value)} />
        </Field>
      </div>
    </Modal>
  );
}
