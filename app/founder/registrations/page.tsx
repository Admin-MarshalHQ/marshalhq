import Link from "next/link";
import { Pagination, pageNumber, pageSize } from "@/components/Pagination";
import { Card, Field, Button, Kicker, PageHeader } from "@/components/ui";
import { reviewRegistration } from "@/app/actions/registration-review";
import { requireFounder } from "@/lib/access";
import { publicCover, matchesPack } from "@/lib/beta-registration";
import { prisma } from "@/lib/db";

const messages = new Map([
  ["saved", "Registration decision saved."],
  ["full", "Two direct hirers already have approval. No change made."],
  ["changed", "That record has changed. Review its latest status."],
  ["ineligible", "Check account eligibility and the current terms before approving."],
  ["uncovered", "Staffed cover has ended. You can still hold a registration."],
  ["invalid", "Use private record references of 2–64 letters, numbers, dashes or underscores."],
]);

export default async function Registrations({ searchParams }: {
  searchParams: { filter?: string; page?: string; result?: string };
}) {
  await requireFounder();
  const filter = searchParams.filter === "approved" ? "APPROVED" : searchParams.filter === "held" ? "HELD" : "PENDING";
  const where = { status: filter };
  const total = await prisma.betaRegistration.count({ where });
  const page = pageNumber(searchParams.page, total);
  const rows = await prisma.betaRegistration.findMany({
    where, orderBy: [{ acceptedAt: "asc" }, { userId: "asc" }], skip: (page-1)*pageSize, take: pageSize,
    select: { role: true, userId: true, revision: true, hirerRef: true, termsVersion: true, noticeVersion: true,
      user: { select: { email: true, disabledAt: true, managerProfile: { select: { displayName: true, companyName: true } } } },
      decisions: { orderBy: { revision: "desc" }, take: 1, select: { evidence: true, createdAt: true } },
    },
  });
  const message = messages.get(searchParams.result ?? "");
  return <div className="mx-auto max-w-2xl space-y-4">
    <PageHeader title="Public registrations" back={{ href: "/founder", label: "Founder panel" }}
      subtitle="Check the role and evidence before approving. Approval alone leaves hiring closed." />
    {message && <p role="status" className="font-semibold">{message}</p>}
    <nav className="flex gap-4" aria-label="Registration status">
      {["Pending", "Approved", "Held"].map(label => <Link key={label}
        aria-current={filter === label.toUpperCase() ? "page" : undefined}
        className={filter === label.toUpperCase() ? "font-bold" : "underline"}
        href={"/founder/registrations?filter=" + label.toLowerCase()}>{label}</Link>)}
    </nav>
    {!rows.length && <p>No registrations in this view.</p>}
    {rows.map(r => <Card key={r.userId + r.revision} className="space-y-3">
      <Kicker>Location {r.role.toLowerCase()}</Kicker>
      <p className="break-all font-semibold">{r.user.email}</p>
      {r.user.managerProfile && <p className="break-words">{r.user.managerProfile.displayName} · {r.user.managerProfile.companyName}</p>}
      {r.hirerRef && <p>Hirer record · {r.hirerRef}</p>}
      {r.decisions[0] && <p className="break-all text-sm">Last decision · {r.decisions[0].createdAt.toISOString().slice(0,10)} · {r.decisions[0].evidence}</p>}
      {(!publicCover() || r.user.disabledAt || !matchesPack(r)) && <p>Check cover, account and current terms before approval.</p>}
      <form action={reviewRegistration.bind(null, r.userId, r.revision)} className="space-y-3">
        <Field label="Evidence reference" hint="Use the restricted record ID. Keep personal details out.">
          <input name="evidence" required minLength={2} maxLength={64} />
        </Field>
        {filter !== "APPROVED" && r.role === "MANAGER" &&
          <Field label="Direct hirer reference" hint="Required for approval. Reuse the checked organisation ID for the same hirer.">
            <input name="hirerRef" maxLength={64} />
          </Field>}
        <div className="flex flex-wrap gap-3">
          {filter !== "APPROVED" && <Button type="submit" name="decision" value="APPROVED">Approve role</Button>}
          {filter !== "HELD" && <Button type="submit" name="decision" value="HELD" variant="secondary">Hold</Button>}
        </div>
      </form>
    </Card>)}
    <Pagination total={total} page={page} base={"/founder/registrations?filter=" + filter.toLowerCase()} />
  </div>;
}
