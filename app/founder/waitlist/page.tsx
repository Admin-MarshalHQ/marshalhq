import { waitlistSource } from "@/lib/waitlist-access";
import { Pagination, pageNumber, pageSize } from "@/components/Pagination";
import { requireFounder } from "@/lib/access";
import { prisma } from "@/lib/db";
import { Card, PageHeader } from "@/components/ui";
import {
  WAITLIST_AVAILABILITY_LABEL,
  WAITLIST_EXPECTED_NEED_LABEL,
  WAITLIST_MARSHAL_EXPERIENCE_LABEL,
  WAITLIST_ROLE_LABEL,
  WAITLIST_STATUS_LABEL,
  type WaitlistAvailability,
  type WaitlistExpectedNeed,
  type WaitlistMarshalExperience,
  type WaitlistRole,
  type WaitlistStatus,
} from "@/lib/types";

export default async function FounderWaitlistPage({ searchParams }: { searchParams: { page?: string; filter?: string } }) {
  await requireFounder();
  const total = await prisma.waitlistEntry.count();
  const page = pageNumber(searchParams.page, total);
  const entries = await prisma.waitlistEntry.findMany({
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: pageSize, skip: (page - 1) * pageSize,
  });

  const current = { source: waitlistSource, withdrawnAt: null };
  const [roles, awaiting] = await Promise.all([
    prisma.waitlistEntry.groupBy({ by: ["role"], where: { ...current, consentToContact: true }, _count: true }),
    prisma.waitlistEntry.count({ where: { ...current, consentToContact: false } }),
  ]);
  const count = (role: string) => roles.find(row => row.role === role)?._count ?? 0;

  return (
    <div>
      <PageHeader
        title="Early access waitlist"
        subtitle={`Confirmed for one update · ${count("MANAGER")} managers · ${count("MARSHAL")} marshals · ${count("OTHER")} other. Awaiting confirmation · ${awaiting}.`}
      />
      <Card>
        <div className="overflow-x-auto">
          <table className="min-w-full text-sm">
            <thead>
              <tr className="border-b border-line text-left text-xs uppercase tracking-wide text-ink-soft">
                <th className="py-2 pr-4">Received</th>
                <th className="py-2 pr-4">Name</th>
                <th className="py-2 pr-4">Email</th>
                <th className="py-2 pr-4">Role</th>
                <th className="py-2 pr-4">Location</th>
                <th className="py-2 pr-4">Detail</th>
                <th className="py-2 pr-4">Note</th>
                <th className="py-2">Status</th>
              </tr>
            </thead>
            <tbody>
              {entries.map((e) => {
                const isManager = e.role === "MANAGER";
                const isMarshal = e.role === "MARSHAL";
                const detail: string[] = [];
                if (e.managerRole) {
                  detail.push(`Company/production: ${e.managerRole}`);
                }
                if (isManager) {
                  if (e.expectedNeed) {
                    detail.push(
                      WAITLIST_EXPECTED_NEED_LABEL[
                        e.expectedNeed as WaitlistExpectedNeed
                      ] ?? e.expectedNeed,
                    );
                  }
                }
                if (isMarshal) {
                  if (e.marshalExperience) {
                    detail.push(
                      WAITLIST_MARSHAL_EXPERIENCE_LABEL[
                        e.marshalExperience as WaitlistMarshalExperience
                      ] ?? e.marshalExperience,
                    );
                  }
                  if (e.availability) {
                    detail.push(
                      WAITLIST_AVAILABILITY_LABEL[
                        e.availability as WaitlistAvailability
                      ] ?? e.availability,
                    );
                  }
                }
                return (
                  <tr key={e.id} className="border-b border-line/60 align-top">
                    <td className="py-2 pr-4 text-ink-muted">
                      {e.createdAt.toLocaleString("en-GB")}
                    </td>
                    <td className="py-2 pr-4 font-medium text-ink">
                      {e.name || "—"}
                    </td>
                    <td className="py-2 pr-4 text-ink-muted">{e.withdrawnAt && e.source === waitlistSource ? "Withdrawn" : e.email}</td>
                    <td className="py-2 pr-4 text-ink-muted">
                      {WAITLIST_ROLE_LABEL[e.role as WaitlistRole] ?? e.role}
                    </td>
                    <td className="py-2 pr-4 text-ink-muted">
                      {e.location || "Not provided"}
                    </td>
                    <td className="py-2 pr-4 text-ink-muted">
                      {detail.length ? detail.join(" / ") : "Not provided"}
                    </td>
                    <td className="py-2 pr-4 text-ink">
                      <span className="block max-w-md whitespace-pre-wrap">
                        {e.note || "No note supplied."}
                      </span>
                    </td>
                    <td className="py-2">
                      <span className="rounded-full bg-surface-sunken px-2 py-0.5 text-xs text-ink-muted">
                        {e.source === waitlistSource && !e.withdrawnAt
                          ? (e.consentToContact ? "Confirmed" : "Awaiting confirmation")
                          : (WAITLIST_STATUS_LABEL[e.status as WaitlistStatus] ?? e.status)}
                      </span>
                    </td>
                  </tr>
                );
              })}
              {entries.length === 0 && (
                <tr>
                  <td
                    colSpan={8}
                    className="py-6 text-center text-sm text-ink-muted"
                  >
                    No waitlist entries yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>
      <Pagination page={page} total={total} base={"/founder/waitlist"} />
    </div>
  );
}
