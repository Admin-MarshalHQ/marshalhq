"use server";

import { revalidatePath } from "next/cache";
import { requireFounder } from "@/lib/access";
import { flushNotificationEmails } from "@/lib/notify";

export async function retryWaitlistConfirmation(id: string, attempt: number) {
  await requireFounder(true, "/founder/waitlist");
  if (typeof id !== "string" || !/^[a-z0-9]{16,48}$/.test(id) ||
      !Number.isSafeInteger(attempt) || attempt < 1 || attempt > 2147483646) return;
  // The atomic claim checks the source, attempt, lease and consent again.
  await flushNotificationEmails([id], { waitlistAttempt: attempt });
  revalidatePath("/founder/waitlist");
  revalidatePath("/founder");
}
