"use server";

import { prisma } from "@/lib/db";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireRole } from "@/lib/access";
import { auth } from "@/lib/auth";
import {
  ManagerProfileSchema,
  parseMarshalInput, marshalFields,
  PhoneSchema,
} from "@/lib/zod";

export type ProfileActionState = {
  error?: string;
  fieldErrors?: Partial<Record<string, string>>;
} | null;

export async function saveMarshalProfileAction(
  _prev: ProfileActionState,
  formData: FormData,
): Promise<ProfileActionState> {
  const { id: userId } = await requireRole("MARSHAL");

  const parsed = parseMarshalInput(formData);
  if (!parsed.success) {
    return {
      error: parsed.error.issues[0]?.message ?? "Invalid input",
      fieldErrors: parsed.error.issues.reduce(
        (acc, i) => {
          acc[i.path.join(".")] = i.message;
          return acc;
        },
        {} as Record<string, string>,
      ),
    };
  }
  const data = marshalFields(parsed.data);
  await prisma.marshalProfile.upsert({
    where: { userId }, create: { userId, ...data }, update: data,
  });
  revalidatePath("/marshal/profile");
  revalidatePath("/marshal");
  redirect("/marshal/profile");
}

export async function saveManagerProfileAction(
  _prev: ProfileActionState,
  formData: FormData,
): Promise<ProfileActionState> {
  const { id: userId } = await requireRole("MANAGER");

  const parsed = ManagerProfileSchema.safeParse({
    companyName: formData.get("companyName"),
    displayName: formData.get("displayName"),
  });
  if (!parsed.success) {
    return {
      error: parsed.error.issues[0]?.message ?? "Invalid input",
      fieldErrors: parsed.error.issues.reduce(
        (acc, i) => {
          acc[i.path.join(".")] = i.message;
          return acc;
        },
        {} as Record<string, string>,
      ),
    };
  }
  const d = parsed.data;
  await prisma.managerProfile.update({
    where: { userId },
    data: {
      companyName: d.companyName,
      displayName: d.displayName,
    },
  });
  revalidatePath("/manager");
  revalidatePath("/settings");
  redirect("/manager");
}

export async function saveAccountPhoneAction(
  _prev: ProfileActionState,
  formData: FormData,
): Promise<ProfileActionState> {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");
  const parsed = PhoneSchema.safeParse({
    phone: formData.get("phone") ?? "",
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid phone" };
  }
  await prisma.user.update({
    where: { id: session.user.id },
    data: { phone: parsed.data.phone },
  });
  revalidatePath("/settings");
  redirect("/settings");
}
