"use server";

import { prisma } from "@/lib/db";
import { signIn, auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { safeNextPath } from "@/lib/redirect";

export type ActionState = { error?: string } | null;

export async function loginAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");
  const rawNext = formData.get("next");
  try {
    await signIn("credentials", {
      email,
      password,
      redirect: false,
    });
  } catch {
    return { error: "Invalid email or password." };
  }
  const user = await prisma.user.findUnique({
    where: { email },
    select: { role: true, emailVerifiedAt: true },
  });
  if (!user) return { error: "Invalid email or password." };
  // `next` can be user-controlled (the login page forwards it from the URL).
  // safeNextPath rejects protocol-relative and external redirects so we can't
  // be used to launder a link to an attacker-controlled host.
  const roleFallback =
    user.role === "MANAGER" ? "/manager" : user.role === "MARSHAL" ? "/marshal" : "/";
  redirect(
    user.emailVerifiedAt
      ? safeNextPath(rawNext, roleFallback)
      : "/verify-email",
  );
}

export async function markNotificationRead(id: string) {
  const session = await auth();
  if (!session?.user?.id) return;
  await prisma.notification.updateMany({
    where: { id, userId: session.user.id },
    data: { readAt: new Date() },
  });
  revalidatePath("/notifications");
}
