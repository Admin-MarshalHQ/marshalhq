import type { Application, Shift } from "@prisma/client";
import { prisma } from "./db";
import { beforeCall } from "./state";
import { clearedFor, type Clearance } from "./vacancy-brief";

// Presentation only. Never substitute a display hold for the stored pause:
// accepted pairs must keep their contact and attendance rights during a hold.
export function currentClearance() {
  return prisma.vacancyRelease.findUnique({
    where: { activeSlot: "GB-pilot" },
    select: {
      activeSlot: true, briefVersion: true, expiresAt: true,
      viewers: true, applicants: true, bookable: true,
    },
  });
}

export function hiringHeld(shift: Shift, release: Clearance | null) {
  return (shift.status === "OPEN" || shift.status === "FILLED") &&
    beforeCall(shift) && !clearedFor(shift, release, "advert");
}

export function applicationHeld(
  shift: Shift,
  application: Pick<Application, "status" | "termsVersion">,
  marshalId: string,
  release: Clearance | null,
) {
  return application.status === "APPLIED" && beforeCall(shift) &&
    (!clearedFor(shift, release, "apply", marshalId) || application.termsVersion !== release?.briefVersion);
}

export async function marshalApplications(marshalId: string) {
  const [applications, release] = await Promise.all([
    prisma.application.findMany({
      where: { marshalId }, orderBy: { appliedAt: "desc" }, include: { shift: true },
    }),
    currentClearance(),
  ]);
  return applications.map(app => ({
    ...app,
    shift: { ...app.shift, hiringHeld: applicationHeld(app.shift, app, marshalId, release) },
  }));
}
