import { quickAttemptLimit, unconfirmedWaitlist } from "@/lib/waitlist-delivery";
import { prisma } from "@/lib/db";
import { dispatchDelivery } from "@/lib/notify";
import { shiftMailTopic, verifiedJob } from "@/lib/shift-mail-retry";

class PendingDelivery extends Error {
  constructor(readonly retryAt: Date) {
    super("Email still pending");
  }
}

export async function processShiftRetry(payload: unknown, metadata: { topicName: string }) {
  if (metadata.topicName !== shiftMailTopic) return;
  const id = verifiedJob(payload);
  if (!id) return;
  // The same atomic lease, eligibility checks and Resend key apply to all
  // three paths. Never force a job early or replay a superseded booking.
  if (await dispatchDelivery(id) === null) return;
  const pending = await prisma.mailDelivery.findFirst({
    where: { id, sentAt: null, OR: [
      { shiftId: { not: null } },
      { waitlist: { is: unconfirmedWaitlist }, attempts: { lt: quickAttemptLimit } },
    ] },
    select: { retryAt: true },
  });
  if (pending) throw new PendingDelivery(pending.retryAt);
}

export function retryTiming(error: unknown, metadata: { deliveryCount: number }) {
  if (metadata.deliveryCount >= 12) {
    console.error("[mail] Retry limit reached. Check pending emails.");
    return { acknowledge: true } as const;
  }
  return { afterSeconds: error instanceof PendingDelivery
    ? Math.max(1, Math.ceil((+error.retryAt - Date.now()) / 1000)) : 60 };
}
