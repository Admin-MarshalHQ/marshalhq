"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireFounder, isReservedSignupEmail } from "@/lib/access";
import { matchesPack, privateAddress, publicCover } from "@/lib/beta-registration";
import { prisma } from "@/lib/db";

const path = "/founder/registrations";
const reference = /^[A-Z0-9][A-Z0-9_-]{1,63}$/;

export async function reviewRegistration(userId: string, revision: number, form: FormData) {
  const founder = await requireFounder(true, path);
  const decision = form.get("decision");
  const evidence = String(form.get("evidence") ?? "").trim().toUpperCase();
  const organisation = String(form.get("hirerRef") ?? "").trim().toUpperCase();
  if ((decision !== "APPROVED" && decision !== "HELD") || !reference.test(evidence) ||
      !Number.isSafeInteger(revision) || revision < 0 || typeof userId !== "string") redirect(path + "?result=invalid");

  const result = await prisma.$transaction(async tx => {
    // All approval and hold decisions share a lock, including different founders'
    // sessions. Count distinct verified hirers, never self-entered company names.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended('setru:beta-hirers', 0))`;
    await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${userId} FOR UPDATE`;
    const record = await tx.betaRegistration.findUnique({
      where: { userId },
      select: { role: true, status: true, revision: true, termsVersion: true, noticeVersion: true,
        user: { select: { email: true, role: true, disabledAt: true, emailVerifiedAt: true } } },
    });
    if (!record || record.revision !== revision || record.status === decision) return "changed";
    const approving = decision === "APPROVED";
    const hirerRef = approving && record.role === "MANAGER" ? organisation : null;
    if (approving) {
      const u = record.user;
      if (u.disabledAt || !u.emailVerifiedAt || u.role !== record.role || !["MANAGER", "MARSHAL"].includes(record.role) ||
          privateAddress(u.email) || isReservedSignupEmail(u.email) || !matchesPack(record)) return "ineligible";
      if (hirerRef !== null) {
        if (!reference.test(hirerRef)) return "invalid";
        const others = await tx.betaRegistration.groupBy({
          by: ["hirerRef"], where: { status: "APPROVED", role: "MANAGER", hirerRef: { not: hirerRef } },
        });
        if (others.length >= 2) return "full";
      }
      if (!publicCover()) return "uncovered";
    }
    // Holds must remain available after cover ends. Store the review in the
    // same transaction as the change. It confers no vacancy or pilot rights.
    const updated = await tx.betaRegistration.updateMany({
      where: { userId, revision },
      data: { status: decision, revision: { increment: 1 }, hirerRef },
    });
    if (updated.count !== 1) return "changed";
    await tx.betaDecision.create({ data: { userId, revision: revision + 1, reviewer: founder.id, decision, evidence, hirerRef } });
    return "saved";
  });
  revalidatePath(path);
  revalidatePath("/registration");
  redirect(path + "?result=" + result);
}
