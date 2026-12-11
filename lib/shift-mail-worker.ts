import { prisma } from "@/lib/db";
import { dispatchDelivery } from "@/lib/notify";
import { shiftMailTopic, verifiedJob } from "@/lib/shift-mail-retry";

class PendingDelivery extends Error {
  constructor(readonly retryAt: Date) {
    super("Shift email still pending");
  }
}

export async function processShiftRetry(payload: unknown, metadata: { topicName: string }) {
  if (metadata.topicName !== shiftMailTopic) return;
  const id = verifiedJob(payload);
  if (!id) return;
  // The same atomic lease, eligibility checks and Resend key apply to all
  // three paths. Never force a job early or replay a superseded booking.
  await dispatchDelivery(id);
  const pending = await prisma.mailDelivery.findFirst({
    where: { id, sentAt: null, shiftId: { not: null } }, select: { retryAt: true },
  });
  if (pending) throw new PendingDelivery(pending.retryAt);
}

export function retryTiming(error: unknown, metadata: { deliveryCount: number }) {
  if (metadata.deliveryCount >= 12) {
    console.error("[mail] Shift wake-up limit reached. Check pending shift emails.");
    return { acknowledge: true } as const;
  }
  return { afterSeconds: error instanceof PendingDelivery
    ? Math.max(1, Math.ceil((+error.retryAt - Date.now()) / 1000)) : 60 };
}
