import { validShiftWindow } from "./state";
import { z } from "zod";
import { normalisePhone, PHONE_INVALID_MESSAGE } from "./phone";
import { CONTACT_LEAK_MESSAGE, detectContactLeak } from "./contact-detect";

// Phone input is normalised to stored form at the schema boundary so downstream
// code sees one canonical shape. Any non-UK or unrecognisable number is rejected
// with the same user-facing message.
const phoneField = z
  .string()
  .trim()
  .min(1, "Enter a phone number")
  .transform((v) => normalisePhone(v))
  .refine((v): v is string => v !== null, {
    message: PHONE_INVALID_MESSAGE,
  });

// Reject free-text fields that contain contact details or contact-seeking
// instructions. Used on every pre-acceptance visible field so a manager or
// marshal can't slip an email/phone/social handle into a shift description,
// cover note, or profile summary. Support requests intentionally do not use
// this — they're founder-facing, and we need users to be able to send their
// own contact details in a support ticket.
const noContactLeak = (schema: z.ZodString) =>
  schema.refine((v) => detectContactLeak(v).ok, {
    message: CONTACT_LEAK_MESSAGE,
  });

const optionalNoContactLeak = (schema: z.ZodString) =>
  z
    .union([
      schema.refine((v) => detectContactLeak(v).ok, {
        message: CONTACT_LEAK_MESSAGE,
      }),
      z.literal(""),
    ])
    .optional();

export const SignupSchema = z
  .object({
    email: z.string().trim().toLowerCase().email(),
    password: z.string().min(8, "Use at least 8 characters"),
    role: z.enum(["MANAGER", "MARSHAL"]),
    // Company and display name appear on every shift card a marshal sees
    // before acceptance, so they get the contact-leak guard too.
    companyName: optionalNoContactLeak(z.string().trim().max(120)),
    displayName: optionalNoContactLeak(z.string().trim().max(120)),
  })
  .refine(
    (v) =>
      v.role !== "MANAGER" || (!!v.companyName && !!v.displayName),
    {
      message: "Company and your name are required for manager accounts",
      path: ["companyName"],
    },
  );

export const ShiftDraftSchema = z
  .object({
    productionName: noContactLeak(z.string().trim().min(1, "Required").max(140)),
    location: noContactLeak(z.string().trim().min(1, "Required").max(200)),
    // A shift posts as a single block: startDate..endDate (inclusive), with
    // the same daily window each day. One-day shifts pass the same value for
    // both dates.
    startDate: z.string().min(1, "Required"),
    endDate: z.string().min(1, "Required"),
    dailyStartTime: z
      .string()
      .regex(/^\d{2}:\d{2}$/, "Use HH:mm"),
    dailyEndTime: z
      .string()
      .regex(/^\d{2}:\d{2}$/, "Use HH:mm"),
    marshalsNeeded: z.coerce
      .number()
      .int("Enter a whole number")
      .min(1, "At least one marshal is required"),
    rate: z.coerce.number().min(0.01, "Enter at least £0.01").multipleOf(0.01, "Enter a rate in pounds and pence"),
    rateUnit: z.enum(["HOUR", "DAY"]),
    duties: noContactLeak(
      z.string().trim().min(1, "Describe the duties").max(2000),
    ),
    engagementTerms: optionalNoContactLeak(z.string().trim().max(3000)),
    parkingTravel: optionalNoContactLeak(z.string().trim().max(500)),
    experienceNotes: optionalNoContactLeak(z.string().trim().max(500)),
  })
  .superRefine((v, ctx) => {
    const start = new Date(v.startDate);
    const end = new Date(v.endDate);
    for (const name of ["startDate", "endDate"] as const) {
      const value = v[name];
      const date = new Date(value);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(+date) || date.toISOString().slice(0, 10) !== value) {
        ctx.addIssue({ code: "custom", path: [name], message: "Enter a valid call date." });
        return;
      }
    }
    if (end < start) {
      ctx.addIssue({ code: "custom", path: ["endDate"], message: "The last call must be on or after the first call date." });
    } else if (!validShiftWindow(start, end, v.dailyStartTime, v.dailyEndTime)) {
      ctx.addIssue({ code: "custom", path: ["dailyEndTime"], message: "Use different call and wrap times that exist on every scheduled date in London." });
    }
  });

export const MarshalProfileSchema = z.object({
  fullName: noContactLeak(z.string().trim().min(1, "Required").max(120)),
  baseLocation: noContactLeak(z.string().trim().min(1, "Required").max(120)),
  travelRadiusMiles: z.coerce.number().int().min(0).max(500),
  experienceSummary: noContactLeak(
    z
      .string()
      .trim()
      .min(10, "A short summary helps managers decide")
      .max(2000),
  ),
  availability: z.enum(["ACTIVELY_LOOKING", "OPEN_TO_WORK", "UNAVAILABLE"]),
  hasTransport: z
    .union([z.literal("true"), z.literal("false"), z.literal(""), z.undefined()])
    .optional(),
  hasDriversLicence: z
    .union([z.literal("true"), z.literal("false"), z.literal(""), z.undefined()])
    .optional(),
  training: optionalNoContactLeak(z.string().trim().max(500)),
});

export const PhoneSchema = z.object({
  phone: z
    .union([phoneField, z.literal("")])
    .transform((v) => (v === "" ? null : v)),
});

export const ManagerProfileSchema = z.object({
  companyName: noContactLeak(z.string().trim().min(1, "Required").max(120)),
  displayName: noContactLeak(z.string().trim().min(1, "Required").max(120)),
});

export const ApplySchema = z.object({
  shiftId: z.string().min(1),
  coverNote: optionalNoContactLeak(z.string().trim().max(1000)),
});

// Two-way reviews. Rating is 1-5; the comment is optional public free-text so it
// gets the same contact-leak guard as cover notes and shift descriptions.
export const ReviewSchema = z.object({
  shiftId: z.string().min(1),
  rating: z.coerce
    .number()
    .int("Choose a star rating")
    .min(1, "Choose a star rating")
    .max(5, "Rating is out of 5"),
  comment: optionalNoContactLeak(z.string().trim().max(1000)),
});

// Marshal availability block: an inclusive date range the marshal is
// unavailable. Reuses the same start/end ordering check as ShiftDraftSchema.
export const AvailabilityBlockSchema = z
  .object({
    startDate: z.string().min(1, "Required"),
    endDate: z.string().min(1, "Required"),
    note: optionalNoContactLeak(z.string().trim().max(200)),
  })
  .superRefine((v, ctx) => {
    const start = new Date(v.startDate);
    const end = new Date(v.endDate);
    if (
      Number.isNaN(start.getTime()) ||
      Number.isNaN(end.getTime()) ||
      end.getTime() < start.getTime()
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["endDate"],
        message: "End date can’t be before start date",
      });
    }
  });

// Saved shift alert. Every criterion is optional; an empty alert matches every
// newly published shift. Keyword/location are matched case-insensitively in
// lib/alerts.ts. minRate is compared against the shift's rate regardless of
// rate unit, so it's a coarse floor rather than a normalised hourly figure.
export const ShiftAlertSchema = z.object({
  keyword: z.string().trim().max(120).optional().or(z.literal("")),
  location: z.string().trim().max(120).optional().or(z.literal("")),
  minRate: z.preprocess(
    (v) => (v === "" || v === null || v === undefined ? undefined : v),
    z.coerce.number().nonnegative("Rate can’t be negative").optional(),
  ),
});

export const ForgotPasswordSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
});

export const ResetPasswordSchema = z.object({
  token: z.string().trim().min(1),
  password: z.string().min(8, "Use at least 8 characters"),
});

export const SupportRequestSchema = z.object({
  // For logged-out submitters; logged-in users have this prefilled server-side.
  email: z.string().trim().toLowerCase().email("Enter a valid email"),
  name: z.string().trim().max(120).optional().or(z.literal("")),
  category: z.enum([
    "ACCOUNT_ACCESS",
    "SHIFT_ISSUE",
    "APPLICATION_ISSUE",
    "CONTACT_BOOKING",
    "PROFILE_ISSUE",
    "PRIVACY_DELETION",
    "TRUST_SAFETY",
    "OTHER",
  ]),
  message: z
    .string()
    .trim()
    .min(1, "Enter a short request or case reference")
    .max(4000),
});

export const FounderNoteSchema = z.object({
  note: z.string().trim().max(1000).optional().or(z.literal("")),
});

// Early access waitlist intake. Public form with no auth; every field is
// validated server-side here and submissions never create accounts.
export const WaitlistEntrySchema = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email address").max(254, "Enter a shorter email address"),
  role: z.enum(["MANAGER", "MARSHAL", "OTHER"], {
    errorMap: () => ({ message: "Choose your role" }),
  }),
});

export function parseShiftInput(fd: FormData) {
  return ShiftDraftSchema.safeParse({
    productionName: fd.get("productionName"),
    location: fd.get("location"),
    startDate: fd.get("startDate"),
    endDate: fd.get("endDate"),
    dailyStartTime: fd.get("dailyStartTime"),
    dailyEndTime: fd.get("dailyEndTime"),
    marshalsNeeded: fd.get("marshalsNeeded"),
    rate: fd.get("rate"),
    rateUnit: fd.get("rateUnit"),
    duties: fd.get("duties"),
    engagementTerms: fd.get("engagementTerms") ?? "",
    parkingTravel: fd.get("parkingTravel") ?? "",
    experienceNotes: fd.get("experienceNotes") ?? "",
  });
}

function parseBool(v: unknown): boolean | null {
  if (v === "true") return true;
  if (v === "false") return false;
  return null;
}

export function parseMarshalInput(formData: FormData) {
  return MarshalProfileSchema.safeParse({
    fullName: formData.get("fullName"),
    baseLocation: formData.get("baseLocation"),
    travelRadiusMiles: formData.get("travelRadiusMiles"),
    experienceSummary: formData.get("experienceSummary"),
    availability: formData.get("availability"),
    hasTransport: formData.get("hasTransport") ?? "",
    hasDriversLicence: formData.get("hasDriversLicence") ?? "",
    training: formData.get("training") ?? "",
  });
}

export function marshalFields(d: z.infer<typeof MarshalProfileSchema>) {
  return { ...d, hasTransport: parseBool(d.hasTransport),
    hasDriversLicence: parseBool(d.hasDriversLicence), training: d.training || null };
}
