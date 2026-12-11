import Link from "next/link";
import { PageHeader } from "@/components/ui";
import { requireUser } from "@/lib/access";
import { prisma } from "@/lib/db";
import { redirect } from "next/navigation";

export default async function PilotAccessPage() {
  const user = await requireUser();
  if (await prisma.betaRegistration.findUnique({ where: { userId: user.id }, select: { userId: true } })) redirect("/registration");
  return <div className="mx-auto max-w-xl">
    <PageHeader title="Pilot access is by invitation" subtitle="Your account is registered. Hiring access requires a separate invitation. You can explore sample shifts in the public demo." />
    <p><Link className="underline" href="/pilot/agreement">Review your pilot terms and saved copies</Link></p>
    <Link className="underline" href="/support">Contact support about pilot access</Link>
  </div>;
}
