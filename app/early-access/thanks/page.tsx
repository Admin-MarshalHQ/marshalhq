import type { Metadata } from "next";
import Link from "next/link";
import { ButtonLink, Card, PageHeader } from "@/components/ui";

export const metadata: Metadata = { title: "Check your inbox", robots: { index: false } };

export default function EarlyAccessThanksPage() {
  return (
    <div className="mx-auto max-w-lg">
      <PageHeader title="Check your inbox" />
      <Card className="space-y-4">
        <p>For a new request, open the email from Setru and confirm your place on the waitlist.</p>
        <p className="text-sm text-ink-muted">Already joined? Keep your original email. We won’t send duplicate confirmations or restart a withdrawn request.</p>
        <p className="text-sm text-ink-muted">We retry temporary email failures automatically. If the email hasn’t arrived after ten minutes, check your junk folder, <Link className="underline" href="/waitlist">check your email address and try again</Link> or <Link className="underline" href="/support">contact support</Link>.</p>
        <ButtonLink href="/demo">View demo</ButtonLink>
      </Card>
    </div>
  );
}
