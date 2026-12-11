import { redirect } from "next/navigation";
import { requireUser } from "@/lib/access";
import { matchesPack, privateAddress, publicCover } from "@/lib/beta-registration";
import { prisma } from "@/lib/db";
import { Card, PageHeader } from "@/components/ui";
import ShiftForm from "@/components/ShiftForm";
import MarshalProfileForm from "@/app/marshal/profile/edit/MarshalProfileForm";
import { submitBetaDraft, prepareBetaProfile } from "@/app/actions/beta-preparation";

export default async function Prepare() {
  const user = await requireUser();
  const r = await prisma.betaRegistration.findUnique({ where: { userId: user.id },
    select: { role: true, revision: true, status: true, termsVersion: true, noticeVersion: true, hirerRef: true } });
  if (!r || !user.emailVerifiedAt || privateAddress(user.email) || !matchesPack(r) ||
      !publicCover() || user.role !== r.role || r.status !== "APPROVED") redirect("/registration");
  const manager = r.role === "MANAGER";
  if (manager && (!r.hirerRef || await prisma.shift.count({ where: { managerId: user.id, status: "DRAFT" } }))) redirect("/registration");
  const profile = manager ? null : await prisma.marshalProfile.findUnique({ where: { userId: user.id },
    select: { fullName: true, baseLocation: true, travelRadiusMiles: true, experienceSummary: true,
      availability: true, hasTransport: true, hasDriversLicence: true, training: true } });
  return <div className="mx-auto max-w-2xl">
    <PageHeader back={{ href: "/registration", label: "Your registration" }}
      title={manager ? "Submit a brief for review" : "Prepare your profile"}
      subtitle={manager ? "Up to three places. Only Setru can review this draft. Contact support if your submitted brief changes." :
        "Your profile stays private until you apply for a cleared vacancy. Hiring is currently closed."} />
    <Card>{manager
      ? <ShiftForm betaDraft action={submitBetaDraft.bind(null, r.revision)} submitLabel="Submit for review" />
      : <MarshalProfileForm profile={profile} save={prepareBetaProfile.bind(null, r.revision)} />}
    </Card>
  </div>;
}
