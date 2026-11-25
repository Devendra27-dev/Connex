import { z } from "zod";
import { normalisePhone } from "./phone";

const uuid = z.string().uuid();

export const leadFormSchema = z
  .object({
    name: z.string().trim().min(2, "Name needs at least 2 characters").max(80, "Name is too long (max 80)"),
    phone: z.string().trim().min(1, "Enter a phone number"),
    phone_country: z.string().default("IN"),
    alt_phone: z.string().trim().optional().default(""),
    email: z.union([z.literal(""), z.string().trim().email("Enter a valid email")]).optional().default(""),
    source_id: z.string().min(1, "Choose a source"),
    owner_id: z.string().optional().default(""),
    stage_id: z.string().min(1, "Choose a stage"),
    is_hot: z.boolean().default(false),
    purpose: z.string().optional().default(""),
    property_type: z.string().optional().default(""),
    bhk: z.string().optional().default(""),
    budget_min: z.number().int().positive().nullable().default(null),
    budget_max: z.number().int().positive().nullable().default(null),
    preferred_location_ids: z.array(uuid).default([]),
    timeline: z.string().optional().default(""),
    notes: z.string().max(5000, "Notes are too long (max 5,000)").optional().default(""),
    tags: z.array(z.string().trim().min(1).max(30)).max(20).default([]),
    consent: z.boolean().default(false),
    consent_channel: z.string().default("call"),
  })
  .superRefine((v, ctx) => {
    const p = normalisePhone(v.phone, v.phone_country as never);
    if (!p.ok) ctx.addIssue({ code: "custom", path: ["phone"], message: p.error });
    if (v.alt_phone) {
      const a = normalisePhone(v.alt_phone, v.phone_country as never);
      if (!a.ok) ctx.addIssue({ code: "custom", path: ["alt_phone"], message: a.error });
    }
    if (v.budget_min && v.budget_max && v.budget_min > v.budget_max) {
      ctx.addIssue({ code: "custom", path: ["budget_max"], message: "Max budget must be at least the min budget" });
    }
  });
export type LeadFormValues = z.input<typeof leadFormSchema>;

export const rivalSchema = z.object({
  agency_id: z.string().min(1, "Choose or add an agency"),
  property_type: z.string().min(1, "Choose a property type"),
  bhk: z.string().optional().default(""),
  area_sqft: z.number().int().min(50, "Area looks too small").max(1_000_000).nullable().default(null),
  location_id: z.string().min(1, "Choose or add a pocket"),
  price: z.number({ message: "Enter the asking price" }).int().positive("Enter the asking price"),
  observed_at: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick the date seen"),
  source_type: z.string().min(1, "Choose where this came from"),
  source_note: z.string().max(200, "Keep the note under 200 characters").optional().default(""),
  status: z.enum(["active", "sold", "withdrawn"]).default("active"),
});
export type RivalFormValues = z.input<typeof rivalSchema>;

export const demoRequestSchema = z.object({
  name: z.string().trim().min(2, "Enter your name").max(80),
  brokerage: z.string().trim().min(2, "Enter your brokerage").max(120),
  city: z.string().trim().min(2, "Enter your city").max(80),
  team_size: z.string().min(1, "Choose your team size"),
  phone: z.string().trim().min(1, "Enter your phone / WhatsApp number"),
  best_time: z.string().max(80).optional().default(""),
  message: z.string().max(2000).optional().default(""),
  consent: z.literal(true, { message: "Please agree so we can contact you" }),
  website: z.string().max(0).optional().default(""), // honeypot
});

export const publicFormSchema = z.object({
  name: z.string().trim().min(2, "Enter your name").max(80),
  phone: z.string().trim().min(1, "Enter your phone number"),
  email: z.union([z.literal(""), z.string().trim().email("Enter a valid email")]).optional().default(""),
  interest: z.string().max(120).optional().default(""),
  message: z.string().max(1000).optional().default(""),
  consent: z.literal(true, { message: "Please tick the consent box" }),
  website: z.string().max(0).optional().default(""),
});

export const passwordSchema = z
  .object({
    password: z.string().min(10, "Use at least 10 characters").max(72),
    confirm: z.string(),
  })
  .refine((v) => v.password === v.confirm, { path: ["confirm"], message: "Passwords don't match" });

export const apiLeadSchema = z.object({
  name: z.string().trim().min(2).max(80),
  phone: z.string().trim().min(5).max(20),
  phone_country: z.string().length(2).optional(),
  email: z.string().email().optional(),
  source: z.string().max(60).optional(),
  stage: z.enum(["new", "contacted", "site_visit", "negotiation", "dormant"]).optional(),
  owner_email: z.string().email().optional(),
  budget_min: z.number().int().positive().optional(),
  budget_max: z.number().int().positive().optional(),
  property_type: z.enum(["apartment", "independent_house", "plot", "commercial_shop", "commercial_office", "other"]).optional(),
  bhk: z.enum(["1", "1.5", "2", "2.5", "3", "3.5", "4", "4+"]).optional(),
  notes: z.string().max(5000).optional(),
  consent: z.boolean().optional(),
  consent_channel: z.enum(["call", "whatsapp", "sms", "email", "web_form", "in_person", "other"]).optional(),
}).strict();

export const apiEventSchema = z.object({
  id: z.string().uuid().optional(),
  channel: z.enum(["call", "whatsapp", "sms", "email", "visit", "walkin", "note"]),
  direction: z.enum(["outbound", "inbound"]).optional(),
  outcome: z.enum(["connected", "no_answer", "busy", "wrong_number", "interested", "not_interested", "visit_booked", "callback_requested", "message_sent", "message_replied"]).optional(),
  note: z.string().max(1000).optional(),
  occurred_at: z.string().datetime({ offset: true }).optional(),
}).strict();

export const apiRivalSchema = z.object({
  agency: z.string().trim().min(2).max(100),
  location: z.string().trim().min(1).max(80),
  property_type: z.enum(["apartment", "independent_house", "plot", "commercial_shop", "commercial_office", "other"]),
  bhk: z.enum(["1", "1.5", "2", "2.5", "3", "3.5", "4", "4+"]).optional(),
  area_sqft: z.number().int().min(50).max(1_000_000).optional(),
  price: z.number().int().positive(),
  observed_at: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  source_type: z.enum(["own_observation", "client_provided", "partner", "licensed", "public_register"]),
  source_note: z.string().max(200).optional(),
}).strict();
