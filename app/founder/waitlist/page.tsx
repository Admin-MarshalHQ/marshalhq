import Link from "next/link";
import { retryWaitlistConfirmation } from "@/app/actions/retry-waitlist";
import { pendingWaitlist, unconfirmedWaitlist } from "@/lib/waitlist-delivery";
import RetryButton from "./RetryButton";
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

export default async function FounderWaitlistPage(props: {
  searchParams: Promise<{ page?: string; filter?: string }>;
}) {
  const searchParams = await props.searchParams;
  await requireFounder();
  const current = { source: waitlistSource, withdrawnAt: null };
  const confirmed = { ...current, consentToContact: true };
  const awaiting = { ...unconfirmedWaitlist, delivery: { is: { sentAt: { not: null } } } };
  const filters = [
    { id: "all", label: "All", where: {} },
    { id: "pending", label: "Pending email", where: pendingWaitlist },
    { id: "awaiting", label: "Awaiting confirmation", where: awaiting },
    { id: "confirmed", label: "Confirmed", where: confirmed },
  ];
  const selected = filters.find(f => f.id === searchParams.filter) ?? filters[0];
  const path = (filter: string) => filter === "all" ? "/founder/waitlist" : "/founder/waitlist?filter=" + filter;
  const [roles, counts] = await Promise.all([
    prisma.waitlistEntry.groupBy({ by: ["role"], where: confirmed, _count: true }),
    Promise.all(filters.map(f => prisma.waitlistEntry.count({ where: f.where }))),
  ]);
  const total = counts[filters.indexOf(selected)];
  const page = pageNumber(searchParams.page, total);
  const entries = await prisma.waitlistEntry.findMany({
    where: selected.where,
    orderBy: [{ createdAt: selected.id === "pending" ? "asc" : "desc" }, { id: "desc" }],
    include: { delivery: { select: { id: true, attempts: true, sentAt: true, retryAt: true, lease: true } } },
    take: pageSize, skip: (page - 1) * pageSize,
  });
  const count = (role: string) => roles.find(row => row.role === role)?._count ?? 0;
  const date = (value: Date) => value.toLocaleString("en-GB", {
    timeZone: "Europe/London", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit",
  });

  return (
    <div>
      <PageHeader title="Early access waitlist"
        subtitle={`Confirmed for one update · ${count("MANAGER")} managers · ${count("MARSHAL")} marshals · ${count("OTHER")} other`} />
      <nav className="mb-4 flex flex-wrap gap-2" aria-label="Waitlist filters">
        {filters.map((filter, i) => <Link key={filter.id} href={path(filter.id)}
          aria-current={selected === filter ? "page" : undefined}
          className={`rounded-md border px-3 py-3 text-sm font-semibold ${selected === filter ? "border-ink bg-ink text-white" : "border-line bg-white text-ink"}`}>
          {filter.label} ({counts[i]})
        </Link>)}
      </nav>
      <p className="mb-4 text-sm text-ink-muted">
        Pending emails haven’t been accepted by the email provider. Only confirmed requests count towards a role update.
        Times are shown in London time.
      </p>
      <Card>
        <ul className="divide-y divide-line">
        {entries.map(e => {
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
          const active = e.source === waitlistSource && !e.withdrawnAt;
          const job = active && !e.consentToContact ? e.delivery : null;
          const pending = job && !job.sentAt;
          const sending = pending && job.lease && job.retryAt > new Date();
          const status = !active ? (WAITLIST_STATUS_LABEL[e.status as WaitlistStatus] ?? e.status)
            : e.consentToContact ? "Confirmed" : pending ? "Pending email"
            : job?.sentAt ? "Awaiting confirmation" : "Check delivery";
          return <li key={e.id} className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0 space-y-1">
              <p className="text-xs font-semibold text-ink-muted">
                {WAITLIST_ROLE_LABEL[e.role as WaitlistRole] ?? e.role} · {date(e.createdAt)}
              </p>
              <p className="break-all font-semibold">{e.withdrawnAt ? "Withdrawn" : e.email}</p>
              {job?.sentAt && <p className="text-sm text-ink-muted">Provider accepted · {date(job.sentAt)}</p>}
              {pending && <p className="text-sm text-ink-muted">
                {sending ? "Sending…" : `${job.attempts} attempt${job.attempts === 1 ? "" : "s"} · ${job.retryAt > new Date() ? "Next retry eligible " + date(job.retryAt) : "Retry available"}`}
              </p>}
              {!e.withdrawnAt && (e.name || e.location || detail.length > 0 || e.note) && <details className="text-sm">
                <summary className="cursor-pointer text-accent">Original signup details</summary>
                <p className="mt-1 break-words">{[e.name, e.location, ...detail].filter(Boolean).join(" · ")}</p>
                {e.note && <p className="whitespace-pre-wrap break-words">{e.note}</p>}
              </details>}
            </div>
            <div className="flex shrink-0 flex-wrap items-center gap-3 sm:justify-end">
              <span className={`rounded-md px-2 py-1 text-xs font-semibold ${pending ? "bg-warn-soft text-warn" : active && e.consentToContact ? "bg-ok-soft text-ok" : "bg-surface-sunken text-ink-muted"}`}>{status}</span>
              {pending && !sending && job.attempts > 0 &&
                <form action={retryWaitlistConfirmation.bind(null, job.id, job.attempts)}><RetryButton /></form>}
            </div>
          </li>;
        })}
        </ul>
        {entries.length === 0 && <p className="py-4 text-sm text-ink-muted">
          {selected.id === "pending" ? "No pending emails." : "No entries in this view."}
        </p>}
      </Card>
      <Pagination page={page} total={total} base={path(selected.id)} />
    </div>
  );
}
