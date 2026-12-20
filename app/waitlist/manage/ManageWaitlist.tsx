"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useFormState, useFormStatus } from "react-dom";
import { manageWaitlistAction } from "@/app/actions/waitlist";
import { Alert, Button, ButtonLink, Card, PageHeader } from "@/components/ui";

function Choices({ confirmed }: { confirmed: boolean }) {
  const { pending } = useFormStatus();
  return <div className="flex flex-col gap-3">
    {!confirmed && <Button type="submit" name="choice" value="confirm" disabled={pending}>Confirm my place</Button>}
    <Button type="submit" name="choice" value="leave" variant="secondary" disabled={pending}>Leave the waitlist</Button>
    {pending && <p role="status">Saving your choice…</p>}
  </div>;
}

export default function ManageWaitlist() {
  const [proof, setProof] = useState<string | null>(null);
  useEffect(() => {
    // The private proof is in the fragment, outside request URLs and referrers.
    const update = () => setProof(window.location.hash.slice(1));
    update();
    window.addEventListener("hashchange", update);
    return () => window.removeEventListener("hashchange", update);
  }, []);
  return <RequestForm key={proof} proof={proof} />;
}

function RequestForm({ proof }: { proof: string | null }) {
  const [result, action] = useFormState(manageWaitlistAction, null);
  const left = result === "withdrawn";
  const confirmed = result === "confirmed";
  const invalid = proof === "" || result === "invalid";
  const title = left ? "You’ve left the waitlist" : confirmed ? "You’re on the waitlist" : "Your waitlist request";
  return (
    <div className="mx-auto max-w-lg">
      <PageHeader title={title} />
      <Card className="space-y-4">
        {proof === null ? <p>Opening your request…</p> : invalid ?
          <p role="alert">Open the full link in your Setru email or contact support for help.</p> : left ?
          <Alert tone="success">We’ve stopped waitlist emails for this address across all roles.</Alert> : <>
            {confirmed ?
              <Alert tone="success">Your email is confirmed. We’ll send one update when private beta places open for your role.</Alert> :
              <p role="status">Confirm to receive one update when private beta places open for your role. This won’t create an account.</p>}
            <p className="text-sm text-ink-muted">Leaving stops waitlist emails for this address across all roles.</p>
            {result === "retry" && <p role="alert">We couldn’t save your choice. Please retry or contact support.</p>}
            <form action={action}>
              <input type="hidden" name="proof" value={proof} />
              <Choices confirmed={confirmed} />
            </form>
          </>}
        {(confirmed || left) && <ButtonLink href="/demo">View demo</ButtonLink>}
        <div><Link className="inline-flex min-h-11 items-center underline text-sm" href="/support">Contact support</Link></div>
      </Card>
    </div>
  );
}
