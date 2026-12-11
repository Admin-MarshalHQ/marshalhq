"use server";

import { randomInt } from "node:crypto";
import bcrypt from "bcryptjs";
import { Prisma } from "@prisma/client";
import { redirect } from "next/navigation";
import { z } from "zod";
import { isReservedSignupEmail } from "@/lib/access";
import { matchesPack, privateAddress, registrationHash, registrationWindow } from "@/lib/beta-registration";
import { prisma } from "@/lib/db";
import { sendEmail } from "@/lib/mail";
import { flushNotificationEmails, saveNotice } from "@/lib/notify";
import { allowRequest } from "@/lib/request-budget";
import { SignupSchema } from "@/lib/zod";

const paused = { error: "New registrations are paused." };
const invalid = { error: "Check the code, email and role or request another code." };
const identity = z.object({
  email: z.string().trim().toLowerCase().max(254).email(),
  role: z.enum(["MANAGER", "MARSHAL"]),
});
type Request = z.infer<typeof identity>;
export type CodeState = { error: string } | { request: Request } | null;

export async function requestPublicCode(_prev: CodeState, form: FormData): Promise<CodeState> {
  const window = registrationWindow();
  if (!window) return paused;
  const input = identity.safeParse({ email: form.get("email"), role: form.get("role") });
  if (!input.success) return { error: "Choose a role and enter a valid email address." };
  const { email, role } = input.data;
  // Never reveal whether the address already has an account or an invitation.
  const response = { request: input.data };
  if (!await allowRequest("betaIssue", email) || isReservedSignupEmail(email) || privateAddress(email) ||
      await prisma.user.findUnique({ where: { email }, select: { id: true } })) return response;

  const code = randomInt(100_000_000).toString().padStart(8, "0");
  const inboxHash = registrationHash(email);
  const tokenHash = registrationHash(email, role, code);
  const now = new Date();
  if (window.end <= now) return paused;
  const expiresAt = new Date(Math.min(+window.end, +now + 10 * 60_000));
  await prisma.betaSignupCode.deleteMany({ where: { expiresAt: { lte: now } } });
  const created = await prisma.betaSignupCode.createMany({ data: [{ inboxHash, tokenHash, expiresAt }], skipDuplicates: true });
  if (!created.count) return response;
  const result = await sendEmail({
    to: email, subject: "Your Setru registration code",
    body: `Use this code to register as a location ${role.toLowerCase()} on Setru.\n\n${code}\n\nIt expires at ${expiresAt.toISOString().slice(11, 19)} UTC. Only enter it on Setru. If you didn't request this code, ignore this email.`,
  });
  // A failed resend must not invalidate a prior usable code.
  if (!result.ok) await prisma.betaSignupCode.deleteMany({ where: { tokenHash } });
  return response;
}

export async function signupAction(_prev: { error?: string } | null, form: FormData) {
  const window = registrationWindow();
  if (!window) return paused;
  const { docs } = window;
  if (form.get("agreeTerms") !== "yes" || form.get("receiveNotice") !== "yes" ||
      form.get("termsVersion") !== docs.termsVersion || form.get("noticeVersion") !== docs.noticeVersion) {
    return { error: "Review the current terms and privacy notice. Refresh the page if either has changed." };
  }
  const parsed = SignupSchema.safeParse({
    email: form.get("email"), role: form.get("role"), password: form.get("password"),
    companyName: form.get("companyName") ?? "", displayName: form.get("displayName") ?? "",
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the account details." };
  const { email, role, password, companyName, displayName } = parsed.data;
  if (Buffer.byteLength(password) > 72) return { error: "Use a shorter password, up to 72 bytes." };
  const code = String(form.get("code") ?? "").trim();
  if (!/^\d{8}$/.test(code) || email.length > 254 || !await allowRequest("betaVerify", email) ||
      isReservedSignupEmail(email) || privateAddress(email)) return invalid;
  const tokenHash = registrationHash(email, role, code);
  const inboxHash = registrationHash(email);
  const match = { tokenHash, inboxHash };
  if (!await prisma.betaSignupCode.findFirst({ where: { ...match, expiresAt: { gt: new Date() } } })) return invalid;
  const passwordHash = await bcrypt.hash(password, 10);
  try {
    const job = await prisma.$transaction(async tx => {
      // Serialise competing codes for the same inbox, including different roles.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${inboxHash}, 0))`;
      const now = new Date();
      const current = registrationWindow(now);
      if (!current || !matchesPack(docs, current.docs) || privateAddress(email) || isReservedSignupEmail(email)) return null;
      const removed = await tx.betaSignupCode.deleteMany({ where: { ...match, expiresAt: { gt: now } } });
      if (!removed.count) return null;
      const user = await tx.user.create({
        data: { email, role, passwordHash, emailVerifiedAt: now,
          betaRegistration: { create: { role, ...docs } },
          ...(role === "MANAGER" && { managerProfile: { create: { companyName: companyName!, displayName: displayName! } } }),
        },
      });
      await tx.betaSignupCode.deleteMany({ where: { inboxHash } });
      return saveNotice(tx, {
        userId: user.id, kind: "BETA_REGISTRATION", subject: "Your Setru registration",
        body: "Your email is verified. Your account is waiting for review. Sign in to see your status and download the terms and privacy notice you accepted.",
        link: "/registration",
      });
    });
    if (!job) return invalid;
    await flushNotificationEmails([job]);
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return invalid;
    throw error;
  }
  redirect("/login?verified=1&next=/registration");
}
