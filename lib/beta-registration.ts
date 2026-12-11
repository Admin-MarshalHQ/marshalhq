import { createHmac } from "node:crypto";
import { z } from "zod";
import { utcCutoff } from "./pilot-cover";
import { digest } from "./pilot-documents";
import { invitedRole, isPilotParticipant } from "./pilot-participant";
import { isFounderEmail } from "./founder-identity";

const pack = z.object({
  terms: z.string().trim().min(1).max(20000),
  notice: z.string().trim().min(1).max(20000),
});

// This release permits registration and review only. Neither opens hiring.
// Use the approved public copy verbatim. Never substitute private pilot terms.
export function publicPack() {
  let raw: unknown;
  try { raw = JSON.parse(process.env.SETRU_PUBLIC_DOCUMENTS ?? "null"); }
  catch { return null; }
  const result = pack.safeParse(raw);
  if (!result.success) return null;
  const { terms, notice } = result.data;
  return { terms, notice, termsVersion: digest(terms), noticeVersion: digest(notice) };
}

export function publicCover(now = new Date()) {
  const end = utcCutoff(process.env.SETRU_PUBLIC_COVER_UNTIL);
  return end && end > now ? end : null;
}

export function registrationWindow(now = new Date()) {
  if (process.env.SETRU_PUBLIC_REGISTRATION !== "1" ||
      !process.env.RESEND_API_KEY || !process.env.EMAIL_FROM ||
      !(process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET)) return null;
  // No previews. The local rehearsal uses the intercepted QA provider only.
  if (process.env.VERCEL_ENV !== "production" && (
    process.env.VERCEL || process.env.VERCEL_ENV ||
    process.env.RESEND_API_KEY !== "setru-qa-local" ||
    !/^postgresql:\/\/[^/]+@127\.0\.0\.1:\d+\/setru_(browser|qa)$/.test(process.env.DATABASE_URL || "")
  )) return null;
  const end = publicCover(now);
  const docs = publicPack();
  return end && docs ? { end, docs } : null;
}

export function matchesPack(receipt: { termsVersion: string; noticeVersion: string }, docs = publicPack()) {
  return !!docs && receipt.termsVersion === docs.termsVersion && receipt.noticeVersion === docs.noticeVersion;
}

// Exclude role-bound, legacy and conflicting invitations from both public steps.
export function privateAddress(email: string) {
  return isFounderEmail(email) || !!invitedRole(email) || isPilotParticipant(email);
}

export function registrationHash(...fields: string[]) {
  const secret = process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET;
  if (!secret) throw new Error("Registration is unavailable");
  return createHmac("sha256", secret).update(JSON.stringify(["beta-registration-v1", ...fields])).digest("hex");
}
