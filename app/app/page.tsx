import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { BrandLogo } from "@/components/BrandLogo";
import { Icon } from "@/components/Icon";
import { auth } from "@/lib/auth";
import { isFounderSession } from "@/lib/founder-identity";
import { productions } from "../demo/model";
import "./launch.css";

export const metadata: Metadata = {
  title: { absolute: "Setru" },
  description: "Add Setru to your iPhone, log in or try a sample shift.",
  robots: { index: false },
};

export default async function AppHome({ searchParams }: { searchParams: { install?: string } }) {
  const session = await auth();
  // A launch never carries a saved booking URL or chooses a role for an account.
  // The destination still enforces its own current access and invitation checks.
  if (session?.user?.id && searchParams.install !== "1") {
    if (isFounderSession(session.user)) redirect("/founder");
    if (!session.user.emailVerifiedAt) redirect("/verify-email");
    if (session.user.role === "MANAGER") redirect("/manager");
    if (session.user.role === "MARSHAL") redirect("/marshal");
    redirect("/pilot-access");
  }

  const sample = productions[0];
  return (
    <div className="app-launch">
      <div className="flex items-center justify-between gap-3">
        <a href="/" className="brand-link" aria-label="About Setru"><BrandLogo alt="" /></a>
        <a href="/support" className="shell-link text-ink-muted">Support</a>
      </div>

      <div className="launch-intro">
        <h1 className="text-3xl font-extrabold tracking-[-0.04em]">
          <span className="browser-only">Setru on iPhone</span>
          <span className="installed-only">Welcome to Setru</span>
        </h1>
        <p className="mt-1.5 text-ink-muted">Location marshal shifts for UK film and TV.</p>
        <a href={session?.user?.id ? "/app" : "/login"} className="launch-login">
          {session?.user?.id ? "Open my workspace" : "Log in to Setru"} <Icon name="arrow" />
        </a>
      </div>

      <section className="browser-only launch-install" aria-labelledby="install-title">
        <h2 id="install-title" className="flex items-center gap-2 font-bold">
          <svg width="20" height="22" viewBox="0 0 20 22" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.7" aria-hidden="true">
            <path d="M6 8H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-9a2 2 0 0 0-2-2h-2M10 14V1m-4 4 4-4 4 4" />
          </svg>
          Add to your Home Screen
        </h2>
        <ol className="ml-5 mt-2 list-decimal space-y-1 text-sm leading-relaxed text-ink-muted">
          <li>Open this page in Safari and tap <strong>Share</strong>.</li>
          <li>Choose <strong>Add to Home Screen</strong>.</li>
          <li>Keep <strong>Open as Web App</strong> on and tap <strong>Add</strong>.</li>
        </ol>
      </section>

      <section aria-labelledby="sample-title" className="launch-demo">
        <div className="launch-scene">
          <p className="text-xs font-bold uppercase tracking-widest text-[#ffb7a6]">Sample shift</p>
          <h2 id="sample-title" className="mt-2 text-[1.65rem] font-bold leading-tight tracking-tight">{sample.productionName}</h2>
          <p className="mt-1 flex items-center gap-1 text-sm"><Icon name="pin" className="size-4" />{sample.location}</p>
        </div>
        <dl className="grid grid-cols-3 gap-2 border-b border-line px-4 py-3">
          {[
            ["Call", sample.dailyStartTime], ["Wrap", sample.dailyEndTime], ["Day rate", `£${sample.rate}`],
          ].map(([label, value]) => <div key={label}>
            <dt className="text-xs font-medium text-ink-muted">{label}</dt>
            <dd className="text-xl font-bold tabular-nums tracking-tight">{value}</dd>
          </div>)}
        </dl>
        <p className="px-4 pb-1 pt-3 text-sm text-ink-muted">Try both sides of a booking with sample data.</p>
        <div className="grid grid-cols-2 gap-2 p-3 pt-2">
          {/* A full navigation gives the demo a fresh, anonymous layout. */}
          <a href="/demo" className="launch-role"><Icon name="person" />Marshal demo</a>
          <a href="/demo#manager" className="launch-role"><Icon name="people" />Manager demo</a>
        </div>
      </section>
    </div>
  );
}
