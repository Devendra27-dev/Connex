export const PROPERTY_TYPES = [
  { value: "apartment", label: "Apartment" },
  { value: "independent_house", label: "Independent house / Villa" },
  { value: "plot", label: "Plot / Land" },
  { value: "commercial_shop", label: "Commercial shop" },
  { value: "commercial_office", label: "Commercial office" },
  { value: "other", label: "Other" },
] as const;
export const BHK = ["1", "1.5", "2", "2.5", "3", "3.5", "4", "4+"] as const;
export const PURPOSES = [
  { value: "buy", label: "Buy" },
  { value: "rent", label: "Rent" },
  { value: "invest", label: "Invest" },
] as const;
export const TIMELINES = [
  { value: "immediate", label: "Immediate" },
  { value: "1_3_months", label: "1–3 months" },
  { value: "3_6_months", label: "3–6 months" },
  { value: "exploring", label: "Exploring" },
] as const;
export const CHANNELS = [
  { value: "call", label: "Call" },
  { value: "whatsapp", label: "WhatsApp" },
  { value: "sms", label: "SMS" },
  { value: "email", label: "Email" },
  { value: "visit", label: "Visit" },
  { value: "walkin", label: "Walk-in" },
  { value: "note", label: "Note" },
] as const;
export const OUTCOMES = [
  { value: "connected", label: "Connected" },
  { value: "no_answer", label: "No answer" },
  { value: "busy", label: "Busy" },
  { value: "wrong_number", label: "Wrong number" },
  { value: "interested", label: "Interested" },
  { value: "not_interested", label: "Not interested" },
  { value: "visit_booked", label: "Visit booked" },
  { value: "callback_requested", label: "Callback requested" },
  { value: "message_sent", label: "Message sent" },
  { value: "message_replied", label: "Message replied" },
] as const;
export const SOURCE_TYPES = [
  { value: "own_observation", label: "Own observation", hint: "Site visit, hoarding, call, a WhatsApp circular you received" },
  { value: "client_provided", label: "Client provided", hint: "A buyer or seller told you" },
  { value: "partner", label: "Partner", hint: "A partner broker who agreed in writing" },
  { value: "licensed", label: "Licensed data", hint: "Data you have a licence for" },
  { value: "public_register", label: "Public register", hint: "RERA or another government register" },
  { value: "portal_manual", label: "Portal (manual)", hint: "Facts typed by hand from a public listing — no copying" },
] as const;
export const VISIT_STATUSES = [
  { value: "scheduled", label: "Scheduled" },
  { value: "confirmed", label: "Confirmed" },
  { value: "visited", label: "Visited" },
  { value: "no_show", label: "No-show" },
  { value: "rescheduled", label: "Rescheduled" },
  { value: "cancelled", label: "Cancelled" },
] as const;
export const TASK_TYPES = [
  { value: "call", label: "Call" },
  { value: "whatsapp", label: "WhatsApp" },
  { value: "visit", label: "Visit" },
  { value: "other", label: "Other" },
] as const;
export const ROLES = [
  { value: "owner", label: "Owner" },
  { value: "manager", label: "Manager" },
  { value: "agent", label: "Agent" },
] as const;
export const CONSENT_STATUS = { none: "No consent recorded", given: "Consent given", withdrawn: "Consent withdrawn" } as const;

export function labelOf(list: ReadonlyArray<{ value: string; label: string }>, value: string | null | undefined) {
  if (!value) return "—";
  return list.find((x) => x.value === value)?.label ?? value;
}
export const propertyTypeLabel = (v?: string | null) => labelOf(PROPERTY_TYPES, v);
export const bhkLabel = (v?: string | null) => (v ? `${v} BHK` : "");
export const sourceTypeLabel = (v?: string | null) => labelOf(SOURCE_TYPES, v);
export const outcomeLabel = (v?: string | null) => labelOf(OUTCOMES, v);
export const channelLabel = (v?: string | null) => labelOf(CHANNELS, v);
