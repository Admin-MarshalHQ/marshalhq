import { registrationWindow } from "@/lib/beta-registration";
import type { Metadata } from "next";
import Link from "next/link";
import { Card, PageHeader } from "@/components/ui";
import SignupForm from "./SignupForm";

export const metadata: Metadata = { title: "Create an account" };

export default function SignupPage({searchParams}: {searchParams: {role?: string}}) {
  const window = registrationWindow();
  if (!window) {
    return <div className="mx-auto max-w-lg">
      <PageHeader title="Registration is paused" subtitle="Explore Setru with sample shifts and profiles. No account is needed." />
      <Card><Link className="underline" href="/waitlist">Waitlist</Link> · <Link className="underline" href="/demo">View demo</Link> · <Link className="underline" href="/login">Log in to an existing account</Link></Card>
    </div>;
  }
  return (
    <div className="mx-auto max-w-lg">
      <PageHeader
        kicker="Setru · Public beta"
        title="Create your account"
        subtitle="Free for location managers and marshals in Great Britain. We review each account before hiring access."
      />
      <Card>
        <SignupForm docs={window.docs} initialRole={searchParams.role === "MANAGER" || searchParams.role === "MARSHAL" ? searchParams.role : null} />
      </Card>
      <p className="mt-4 text-center text-sm text-ink-muted">
        Have a private invitation? <Link href="/pilot/join" className="underline">Use your invitation</Link><br />Already have an account?{" "}
        <Link href="/login" className="text-accent underline">
          Log in
        </Link>
      </p>
    </div>
  );
}
