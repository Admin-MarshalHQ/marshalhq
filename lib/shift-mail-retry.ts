import { createHmac, timingSafeEqual } from "node:crypto";

// PostgreSQL owns delivery state. The queue carries only a signed wake-up,
// never a recipient, vacancy, booking, message body or contact detail.
// The existing topic also carries confirmation retries. Keep the deployed
// topic name and payload stable across releases.
export const shiftMailTopic = "setru-shift-mail";
const lifetime = 7200;

function signature(id: string, until: number) {
  const secret = process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET;
  if (!secret) throw new Error("Missing signing key");
  return createHmac("sha256", secret)
    .update([shiftMailTopic, process.env.VERCEL_ENV, id, until].join("/"))
    .digest("hex");
}

export function verifiedJob(payload: unknown): string | null {
  if (!payload || typeof payload !== "object") return null;
  const { id, until, proof } = payload as Record<string, unknown>;
  if (typeof id !== "string" || !/^[a-z0-9]{1,64}$/.test(id) ||
      typeof until !== "number" || !Number.isSafeInteger(until) || until <= Date.now() ||
      typeof proof !== "string" || !/^[0-9a-f]{64}$/.test(proof)) return null;
  return timingSafeEqual(Buffer.from(proof), Buffer.from(signature(id, until))) ? id : null;
}

export async function scheduleShiftRetry(id: string, retryAt: Date) {
  if (process.env.VERCEL_ENV !== "production") return;
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    const { send } = await import("@vercel/queue");
    const until = Date.now() + lifetime * 1000;
    const publish = send(shiftMailTopic, { id, until, proof: signature(id, until) }, {
      idempotencyKey: "shift-mail-" + id,
      delaySeconds: Math.max(1, Math.ceil((retryAt.getTime() - Date.now()) / 1000)),
      retentionSeconds: lifetime,
    });
    // Never hold the manager's screen open indefinitely on a second outage.
    await Promise.race([publish, new Promise<never>((_, reject) => {
      timeout = setTimeout(() => reject(new Error("Queue publish timeout")), 2500);
    })]);
  } catch {
    // The original change is committed. Manual retry and the daily sweep
    // still work even when publication of the faster wake-up fails.
    console.error("[mail] Retry could not be scheduled. Check pending emails.");
  } finally {
    clearTimeout(timeout);
  }
}
