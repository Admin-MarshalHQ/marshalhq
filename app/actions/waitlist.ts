"use server";

import { countEvent } from "@/lib/product-analytics";
import { waitlistOpen } from "@/lib/intake";
import { suppressedAddress, waitlistId, waitlistSource } from "@/lib/waitlist-access";
import { revalidatePath } from "next/cache";

import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { sendEmail } from "@/lib/mail";
import { flushNotificationEmails } from "@/lib/notify";
import { WaitlistEntrySchema } from "@/lib/zod";
import { allowRequest } from "@/lib/request-budget";

export type ActionState = { error?: string } | null;

// Public waitlist intake. Mirrors the support flow ([app/actions/recovery.ts])
// but explicitly never creates a user, never starts a session, and never
// touches auth. The founder reviews entries manually.
export async function submitWaitlistEntryAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  if (!waitlistOpen()) return { error: "New waitlist entries are paused." };
  const parsed = WaitlistEntrySchema.safeParse({
    email: formData.get("email"), role: formData.get("role"),
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check your email and role." };
  const v = parsed.data;
  // The original columns are required by the historic schema. Never accept
  // or retain names, free text or consent flags supplied by a public client.
  const data = {
    email: v.email, role: v.role, name: "", location: "", note: "",
    consentToContact: false, source: waitlistSource,
  };

  let createdId: string;
  let deliveryId: string | undefined;
  if (!(await allowRequest("waitlist", v.email))) return { error: "Too many requests. Please try again later." };
  try {
    const created = await prisma.$transaction(async tx => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${"waitlist:" + v.email}, 0))`;
      const withdrawn = await tx.waitlistEntry.count({ where: {
        withdrawnAt: { not: null },
        OR: [{ email: { equals: v.email, mode: "insensitive" } }, { email: suppressedAddress(v.email) }],
      } });
      if (withdrawn) return null;
      const exists = await tx.waitlistEntry.findFirst({ where: { email: { equals: v.email, mode: "insensitive" }, role: v.role }, select: { id: true, source: true, delivery: { select: { id: true } } } });
      if (exists) {
        // Historical confirmations have no trustworthy dispatch status.
        // Only retry tracked deliveries, never replay the historical list.
        if (exists.source === waitlistSource) deliveryId = exists.delivery?.id;
        return null;
      }
      const entry = await tx.waitlistEntry.create({ data });
      const delivery = await tx.mailDelivery.create({ data: { waitlistId: entry.id } });
      deliveryId = delivery.id;
      return entry;
    });
    createdId = created?.id ?? "";
  } catch (err) {
    console.error("[waitlist] could not record entry", {
      errName: err instanceof Error ? err.name : "unknown",
    });
    return { error: "Something went wrong saving your interest. Try again." };
  }

  if (deliveryId) await flushNotificationEmails([deliveryId], true);
  if (!createdId) redirect("/early-access/thanks");
  const notifyTo = process.env.SUPPORT_NOTIFY_EMAIL?.trim();
  const founderNotify = notifyTo
    ? sendEmail({
        to: notifyTo,
        subject: "New Setru waitlist entry",
        body: "A new entry is ready to review in the founder waitlist dashboard.",
      }).then((result) => {
        if (!result.ok) {
          console.error("[waitlist] founder notification failed", {
            reason: result.reason,
          });
        }
      })
    : Promise.resolve();

  await Promise.allSettled([founderNotify, countEvent("waitlist_entry_created")]);

  redirect("/early-access/thanks");
}

export type WaitlistResult = "confirmed" | "withdrawn" | "invalid" | "retry" | null;

// Deliberate POST only. Email previewers, link scanners and page refreshes
// cannot confirm a request or take anyone off the list.
export async function manageWaitlistAction(_previous: WaitlistResult, form: FormData): Promise<WaitlistResult> {
  const id = waitlistId(form.get("proof"));
  const choice = form.get("choice");
  if (!id || (choice !== "confirm" && choice !== "leave")) return "invalid";
  let result: WaitlistResult;
  try {
    result = await prisma.$transaction(async tx => {
      const entry = await tx.waitlistEntry.findFirst({
        where: { id, source: waitlistSource }, select: { email: true, withdrawnAt: true },
      });
      if (!entry) return "invalid" as const;
      if (entry.withdrawnAt) return "withdrawn" as const;
      const email = entry.email;
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${"waitlist:" + email}, 0))`;
      if (choice === "confirm") {
        const updated = await tx.waitlistEntry.updateMany({
          where: { id, email, source: waitlistSource, withdrawnAt: null },
          data: { consentToContact: true },
        });
        return updated.count ? "confirmed" as const : "withdrawn" as const;
      }
      const entries = await tx.waitlistEntry.findMany({
        where: { email: { equals: email, mode: "insensitive" }, withdrawnAt: null },
        select: { id: true, source: true },
      });
      const ids = entries.map(row => row.id);
      // Match the existing founder withdrawal policy across roles. Preserve
      // the older support history, never rewrite an older opt-out decision.
      await tx.waitlistEntry.updateMany({
        where: { id: { in: ids }, withdrawnAt: null },
        data: { status: "WITHDRAWN", withdrawnAt: new Date(), consentToContact: false },
      });
      await tx.waitlistEntry.updateMany({
        where: { id: { in: ids }, source: waitlistSource },
        data: { email: suppressedAddress(email) },
      });
      await tx.mailDelivery.deleteMany({ where: { waitlistId: { in: ids }, sentAt: null } });
      return "withdrawn" as const;
    });
  } catch {
    return "retry";
  }
  revalidatePath("/founder/waitlist");
  return result;
}
