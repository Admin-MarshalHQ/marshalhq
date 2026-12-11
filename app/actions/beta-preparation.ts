"use server";

import type { Prisma } from "@prisma/client";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/access";
import { matchesPack, privateAddress, publicCover } from "@/lib/beta-registration";
import { prisma } from "@/lib/db";
import { isShiftSchedulable } from "@/lib/state";
import { marshalFields, parseMarshalInput, parseShiftInput } from "@/lib/zod";

type Result = { error?: string; fieldErrors?: Partial<Record<string, string>> } | null;

// Registration reviews and account changes take the same user lock. An old
// form cannot outlive a hold, a changed role, a new decision or changed terms.
async function prepare(role: "MANAGER" | "MARSHAL", revision: number,
  save: (tx: Prisma.TransactionClient, id: string) => Promise<Result>) {
  const user = await requireUser();
  const denied = { error: "Access has changed or cover has ended. Check your registration." };
  if (user.role !== role || !publicCover()) return denied;
  const result = await prisma.$transaction(async tx => {
    await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${user.id} FOR UPDATE`;
    const record = await tx.betaRegistration.findUnique({
      where: { userId: user.id },
      select: { role: true, revision: true, status: true, hirerRef: true, termsVersion: true, noticeVersion: true,
        user: { select: { email: true, disabledAt: true, role: true, emailVerifiedAt: true } } },
    });
    if (!record || record.revision !== revision || record.status !== "APPROVED" ||
        record.role !== role || record.user.role !== role || record.user.disabledAt ||
        !record.user.emailVerifiedAt || privateAddress(record.user.email) ||
        !matchesPack(record) || !publicCover() || (role === "MANAGER" && !record.hirerRef)) return denied;
    return save(tx, user.id);
  });
  if (result) return result;
  revalidatePath("/registration");
  redirect("/registration");
}

export async function submitBetaDraft(revision: number, _prev: Result, form: FormData): Promise<Result> {
  return prepare("MANAGER", revision, async (tx, managerId) => {
    const parsed = parseShiftInput(form);
    if (!parsed.success) return { error: parsed.error.issues[0].message };
    const data = { ...parsed.data, startDate: new Date(parsed.data.startDate), endDate: new Date(parsed.data.endDate) };
    if (data.marshalsNeeded > 3) return { error: "A beta brief can have up to three places." };
    if (!data.engagementTerms) return { error: "Include engagement terms for the review." };
    if (!isShiftSchedulable(data)) return { error: "Choose a future call time." };
    if (await tx.shift.count({ where: { managerId, status: "DRAFT" } })) {
      return { error: "Your brief is already with Setru. Contact support to change it." };
    }
    await tx.shift.create({ data: { ...data, managerId, status: "DRAFT" } });
    return null;
  });
}

export async function prepareBetaProfile(revision: number, _prev: Result, form: FormData): Promise<Result> {
  return prepare("MARSHAL", revision, async (tx, userId) => {
    const parsed = parseMarshalInput(form);
    if (!parsed.success) return { error: parsed.error.issues[0].message };
    const data = marshalFields(parsed.data);
    const exists = await tx.marshalProfile.findUnique({ where: { userId }, select: { id: true } });
    if (!exists) await tx.marshalProfile.create({ data: { ...data, userId } });
    else {
      const result = await tx.marshalProfile.updateMany({ where: { userId, paused: false }, data });
      if (!result.count) return { error: "Your profile is paused. Contact support for help." };
    }
    return null;
  });
}
