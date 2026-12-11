import Link from "next/link";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/access";
import { matchesPack, publicCover, privateAddress } from "@/lib/beta-registration";
import { prisma } from "@/lib/db";
import { Card, Kicker, PageHeader, ButtonLink } from "@/components/ui";

export default async function RegistrationPage() {
  const user = await requireUser();
  const receipt = await prisma.betaRegistration.findUnique({ where: { userId: user.id },
    select: { role: true, status: true, termsVersion: true, noticeVersion: true } });
  if (!receipt) redirect("/pilot-access");
  const held = !user.emailVerifiedAt || privateAddress(user.email) || receipt.status === "HELD" || user.role !== receipt.role || !matchesPack(receipt);
  const approved = receipt.status === "APPROVED" && !held;
  const manager = user.role === "MANAGER";
  const draft = manager && await prisma.shift.findFirst({ where: { managerId: user.id, status: "DRAFT" },
    select: { productionName: true } });
  const profile = !manager && await prisma.marshalProfile.findUnique({ where: { userId: user.id },
    select: { paused: true } });
  return <div className="mx-auto max-w-lg space-y-4">
    <PageHeader kicker="Setru · Public beta" title={held ? "Registration on hold" : approved ? "Account reviewed" : "Awaiting review"}
      subtitle={held ? "Contact support to check your registration." : approved ?
        "Your role has been approved. Public hiring remains closed." :
        "Your email is verified. We’ll check your role before you can take part. Return here to see the decision."} />
    <Card variant="highlight" className="space-y-2">
      <Kicker>Location {receipt.role.toLowerCase()}</Kicker>
      <p className="break-all font-semibold">{user.email}</p>
      <a href="/registration/download" className="block text-sm underline">Download your terms and privacy notice</a>
    </Card>
    {draft && <Card><p className="font-semibold">Brief submitted for review</p>
      <p className="break-words">{draft.productionName} · Private draft</p>
      <p className="text-sm">Contact support if the brief changes.</p></Card>}
    {profile && <p role="status">{profile.paused ? "Your profile is paused." : "Your private profile is saved."}</p>}
    {approved && !draft && !(profile && profile.paused) && (publicCover() ?
      <ButtonLink href="/registration/prepare">{manager ? "Prepare a brief" : profile ? "Edit your profile" : "Prepare your profile"}</ButtonLink>
      : <p>New submissions are paused outside staffed hours.</p>)}
    <div className="flex flex-wrap gap-4"><Link href="/demo" className="underline">View demo</Link>
      <Link href="/support" className="underline">Contact support</Link></div>
  </div>;
}
