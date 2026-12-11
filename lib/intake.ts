// Legacy fixture intake is never available on deployed builds.
// Public registration uses a separate gate in beta-registration.ts.
export function intakeHeld() {
  return process.env.SETRU_FIXTURE_INTAKE !== "1" || process.env.NODE_ENV === "production" || Boolean(process.env.VERCEL_ENV);
}

// Waitlist signups never create accounts, sessions, pilot codes or agreements.
// Pausing new entries does not prevent people leaving the list.
export function waitlistOpen() {
  if (process.env.SETRU_WAITLIST_PAUSED === "1") return false;
  if (process.env.VERCEL_ENV === "production") {
    return Boolean(process.env.RESEND_API_KEY && (process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET));
  }
  if (process.env.VERCEL_ENV || process.env.VERCEL) return false;
  if (!intakeHeld()) return true;
  return process.env.SETRU_QA_WAITLIST === "1" &&
    process.env.RESEND_API_KEY === "setru-qa-local" &&
    /^postgresql:\/\/[^/]+@127\.0\.0\.1:\d+\/setru_browser$/.test(process.env.DATABASE_URL || "");
}
