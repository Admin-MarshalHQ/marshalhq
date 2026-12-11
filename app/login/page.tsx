import { registrationWindow } from "@/lib/beta-registration";
import type { Metadata } from "next";
import Link from "next/link";
import { Card, PageHeader } from "@/components/ui";
import LoginForm from "./LoginForm";

export const metadata: Metadata = { title: "Log in" };

export default function LoginPage({
  searchParams,
}: {
  searchParams: { next?: string; reset?: string; verified?: string };
}) {
  const next = searchParams?.next ?? "/";
  const resetSuccess = searchParams?.reset === "1";
  const verifiedSuccess = searchParams?.verified === "1";
  return (
    <div className="mx-auto max-w-md">
      <PageHeader
        kicker="Setru"
        title="Log in"
      />
      <Card>
        <LoginForm
          next={next}
          resetSuccess={resetSuccess}
          verifiedSuccess={verifiedSuccess}
        />
      </Card>
      <p className="mt-4 text-center text-sm">
        <Link href="/login/founder" className="shell-link text-coral-ink">
          Founder login
        </Link>
      </p>
      <p className="mt-4 text-center text-sm text-ink-muted">
        {registrationWindow() && <><Link href="/signup" className="underline">Create your account</Link> · </>}
        <Link href="/waitlist" className="text-accent underline">
          Join the waitlist
        </Link>
      </p>
    </div>
  );
}
