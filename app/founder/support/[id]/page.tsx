import { requireFounder } from "@/lib/access";
import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { Alert, Card, DL, PageHeader } from "@/components/ui";
import ConfirmButton from "@/components/ConfirmButton";
import { setSupportRequestResolvedAction, withdrawWaitlistByRequest } from "@/app/actions/founder";
import { SUPPORT_CATEGORY_LABEL, type SupportCategory } from "@/lib/types";
import SupportNoteForm from "./SupportNoteForm";

export default async function FounderSupportDetailPage(props: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ triage?: string }>;
}) {
  const params = await props.params;
  const searchParams = await props.searchParams;
  await requireFounder();
  const request = await prisma.supportRequest.findUnique({
    where: { id: params.id },
    include: {
      user: {
        select: {
          id: true,
          email: true,
          role: true,
          marshalProfile: { select: { id: true, fullName: true } },
          managerProfile: { select: { id: true, companyName: true } },
        },
      },
    },
  });
  if (!request) notFound();

  const resolve = async () => {
    "use server";
    await setSupportRequestResolvedAction(request.id, true, request.revision);
  };
  const reopen = async () => {
    "use server";
    await setSupportRequestResolvedAction(request.id, false, request.revision);
  };

  const categoryLabel =
    SUPPORT_CATEGORY_LABEL[request.category as SupportCategory] ??
    request.category;

  return (
    <div>
      <PageHeader
        title={categoryLabel}
        subtitle={`Received ${request.createdAt.toLocaleString("en-GB")}`}
      />
      <div className="mb-4">
        <Link
          href="/founder/support"
          className="text-sm text-accent underline-offset-2 hover:underline"
        >
          ← Back to support
        </Link>
      </div>

      {searchParams.triage === "conflict" && <Alert tone="warn">The case changed. Review its current status and note before retrying.</Alert>}
      {searchParams.triage === "withdrawn" && <Alert tone="success">Waitlist contact stopped for every role at this address. Record your reply in the case.</Alert>}
      {searchParams.triage === "no-active-entry" && <Alert>No active entry for this address.</Alert>}
      {request.category === "PRIVACY_DELETION" && (
        <Alert tone="warn">
          Deletion requests are handled manually. Do not hard-delete records
          that would break shift, application, completion, or trust history.
        </Alert>
      )}

      <div className="mt-4 grid gap-4 md:grid-cols-2">
        <Card>
          <p className="mb-2 text-xs uppercase tracking-wide text-ink-soft">
            Request
          </p>
          <DL
            items={[
              { label: "From", value: request.email },
              {
                label: "Name",
                value: request.name ?? "\u2014",
              },
              {
                label: "User account",
                value: request.user
                  ? request.user.role === "MARSHAL" &&
                    request.user.marshalProfile
                    ? (
                        <Link
                          href={`/founder/profiles/${request.user.marshalProfile.id}`}
                          className="text-accent underline-offset-2 hover:underline"
                        >
                          {request.user.marshalProfile.fullName ??
                            request.user.email}
                        </Link>
                      )
                    : request.user.role === "MANAGER" &&
                        request.user.managerProfile
                      ? (
                          <Link
                            href={`/founder/users/${request.user.managerProfile.id}`}
                            className="text-accent underline-offset-2 hover:underline"
                          >
                            {request.user.managerProfile.companyName ??
                              request.user.email}
                          </Link>
                        )
                      : request.user.email
                  : "No linked account",
              },
              { label: "Category", value: categoryLabel },
              {
                label: "Status",
                value: request.resolvedAt
                  ? `Handled ${request.resolvedAt.toLocaleString("en-GB")}`
                  : "Open",
              },
            ]}
          />
          <div className="mt-4">
            <p className="mb-1 text-xs uppercase tracking-wide text-ink-soft">
              Message
            </p>
            <p className="whitespace-pre-wrap text-sm text-ink">
              {request.message}
            </p>
          </div>
        </Card>

        <div className="space-y-3">
          <Card>
            <p className="mb-2 text-sm font-semibold">Triage</p>
            {!request.resolvedAt && <ConfirmButton
              action={withdrawWaitlistByRequest.bind(null, request.id, request.revision)}
              triggerLabel="Withdraw waitlist request"
              title="Has this person asked to leave the waitlist?"
              description="Verify control of the request address first. This stops waitlist contact for all roles at that address and cancels pending confirmations."
              confirmLabel="Confirm verified withdrawal"
              variant="secondary"
            />}
            <p className="text-xs text-ink-soft">
              Marking as handled only updates the internal flag. It does not
              email the requester.
            </p>
            <div className="mt-3">
              {request.resolvedAt ? (
                <ConfirmButton
                  action={reopen}
                  triggerLabel="Reopen"
                  title="Reopen this request?"
                  description="It will move back to the open queue."
                  confirmLabel="Reopen"
                  variant="secondary"
                />
              ) : (
                <ConfirmButton
                  action={resolve}
                  triggerLabel="Mark as handled"
                  title="Mark this request as handled?"
                  description="It will move out of the open queue. You can reopen it later if needed."
                  confirmLabel="Mark handled"
                  variant="primary"
                />
              )}
            </div>
          </Card>
          <Card>
            <p className="mb-2 text-xs uppercase tracking-wide text-ink-soft">
              Internal note
            </p>
            <SupportNoteForm
              requestId={request.id}
              initialRevision={request.revision}
              initialNote={request.founderNote ?? ""}
            />
          </Card>
        </div>
      </div>
    </div>
  );
}
