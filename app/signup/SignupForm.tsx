"use client";

import { useState } from "react";
import { useFormState, useFormStatus } from "react-dom";
import { requestPublicCode, signupAction } from "@/app/actions/public-registration";
import { Alert, Button, Field, Kicker } from "@/components/ui";

type Role = "MANAGER" | "MARSHAL";
type Props = {
  initialRole: Role | null;
  docs: { terms: string; notice: string; termsVersion: string; noticeVersion: string };
};

function Submit({ label }: { label: string }) {
  const { pending } = useFormStatus();
  return <Button type="submit" disabled={pending} className="w-full">{pending ? "Please wait…" : label}</Button>;
}

function Documents({ docs }: Pick<Props, "docs">) {
  return <div className="space-y-2 border-y border-line py-3 text-sm">
    <details><summary className="cursor-pointer font-semibold">Beta terms</summary>
      <p className="mt-3 whitespace-pre-line break-words">{docs.terms}</p>
    </details>
    <details><summary className="cursor-pointer font-semibold">Privacy notice</summary>
      <p className="mt-3 whitespace-pre-line break-words">{docs.notice}</p>
    </details>
  </div>;
}

export default function SignupForm({ docs, initialRole }: Props) {
  const [key, reset] = useState(0);
  return <Steps key={key} docs={docs} initialRole={initialRole} restart={() => reset(key + 1)} />;
}

function Steps({ docs, initialRole, restart }: Props & { restart: () => void }) {
  const [state, request] = useFormState(requestPublicCode, null);
  const [result, register] = useFormState(signupAction, null);
  const [role, setRole] = useState(initialRole);
  if (!state || "error" in state) return (
    <form action={request} className="space-y-4">
      <Kicker>1 of 2 · Your role</Kicker>
      <fieldset className="min-w-0 space-y-2">
        <legend className="sr-only">Choose your role</legend>
        {(["MANAGER", "MARSHAL"] as const).map(value => (
          <label key={value} className={`flex cursor-pointer items-center gap-3 rounded-lg border p-3 ${role === value ? "border-coral-action bg-coral-soft" : "border-line-control"}`}>
            <input type="radio" name="role" required value={value} checked={role === value} onChange={() => setRole(value)} className="size-4 shrink-0" />
            <span className="text-sm font-semibold">{value === "MANAGER" ? "Location manager" : "Location marshal"}
              <span className="block text-xs font-normal text-ink-muted">{value === "MANAGER" ? "I hire marshals for a production." : "I work on location."}</span>
            </span>
          </label>
        ))}
      </fieldset>
      <Field label="Email address"><input name="email" type="email" maxLength={254} autoComplete="email" required /></Field>
      <p className="text-sm text-ink-muted">We’ll use your email to check your address and send a one-time code. Joining the waitlist is separate.</p>
      <Documents docs={docs} />
      {state && <div role="alert"><Alert tone="danger">{state.error}</Alert></div>}
      <Submit label="Email me a code" />
    </form>
  );

  const account = state.request;
  return (
    <form action={register} className="space-y-4">
      <Kicker>2 of 2 · Location {account.role.toLowerCase()}</Kicker>
      <div role="status" className="text-sm text-ink-muted">Check this inbox for an eight-digit code. <strong className="my-1 block break-all text-ink">{account.email}</strong>Use the code within ten minutes and before registration closes. Already registered? Log in instead.</div>
      <button className="text-sm font-semibold underline" type="button" onClick={restart}>Change details or request another code</button>
      <input type="hidden" name="email" value={account.email} />
      <input type="hidden" name="role" value={account.role} />
      <input type="hidden" name="termsVersion" value={docs.termsVersion} />
      <input type="hidden" name="noticeVersion" value={docs.noticeVersion} />
      <Field label="Email code"><input autoComplete="one-time-code" name="code" inputMode="numeric" pattern="[0-9]{8}" maxLength={8} required /></Field>
      {account.role === "MANAGER" && <>
        <Field label="Your name"><input name="displayName" autoComplete="name" maxLength={120} required /></Field>
        <Field label="Hiring organisation"><input name="companyName" autoComplete="organization" maxLength={120} required /></Field>
      </>}
      <Field label="Password" hint="At least 8 characters"><input type="password" name="password" autoComplete="new-password" minLength={8} maxLength={72} required /></Field>
      <Documents docs={docs} />
      <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="agreeTerms" value="yes" className="mt-0.5 size-4" required />I agree to the beta terms.</label>
      <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="receiveNotice" value="yes" className="mt-0.5 size-4" required />I’ve received the privacy notice.</label>
      {result?.error && <div role="alert"><Alert tone="danger">{result.error}</Alert></div>}
      <Submit label="Create account" />
    </form>
  );
}
