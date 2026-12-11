import { createHmac, timingSafeEqual } from "node:crypto";

// Only these entries can be confirmed from an email. Older requests retain
// their original scope. The token conveys no account or pilot permissions.
export const waitlistSource = "waitlist:one-role-update:v2";

function sign(value: string) {
  const secret = process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET;
  if (!secret) throw new Error("Waitlist signing is unavailable");
  return createHmac("sha256", secret).update(value).digest("base64url");
}

export function waitlistProof(id: string) {
  return id + "." + sign("setru/waitlist/manage/v2/" + id);
}

export function waitlistId(proof: unknown) {
  if (typeof proof !== "string" || !/^[a-z0-9]{16,48}\.[A-Za-z0-9_-]{43}$/.test(proof)) return null;
  const id = proof.split(".")[0];
  return timingSafeEqual(Buffer.from(proof), Buffer.from(waitlistProof(id))) ? id : null;
}

// Keep the suppression check after a self-service withdrawal without keeping
// a contactable address in the new waitlist row.
export function suppressedAddress(email: string) {
  return "withdrawn:" + sign("setru/waitlist/suppress/v2/" + email.trim().toLowerCase());
}
