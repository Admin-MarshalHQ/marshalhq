"use client";

import { useState } from "react";
import { useFormState, useFormStatus } from "react-dom";
import { Button } from "@/components/ui";
import { Icon } from "@/components/Icon";
import { submitWaitlistEntryAction } from "@/app/actions/waitlist";

const roles = [
  ["MANAGER", "Manager", "I hire marshals"],
  ["MARSHAL", "Marshal", "I work as a marshal"],
  ["OTHER", "Other", "I’m interested in Setru"],
] as const;

function JoinButton() {
  const { pending } = useFormStatus();
  return (
    <>
      <Button type="submit" disabled={pending} aria-busy={pending} className="w-full sm:w-auto sm:min-w-44">
        {pending ? "Joining…" : "Join the waitlist"}
        <Icon name="arrow" className="ml-2 size-4" />
      </Button>
      <span className="sr-only" role="status">{pending ? "Sending your waitlist request…" : ""}</span>
    </>
  );
}

export default function EarlyAccessForm() {
  const [state, action] = useFormState(submitWaitlistEntryAction, null);
  const [role, select] = useState("");
  return (
    <form action={action} className="waitlist-form" aria-label="Join the private beta waitlist">
      <div className="form__grid">
        <fieldset className="field field--full">
          <legend className="field__lbl">Which best describes you?</legend>
          <div className="roles">
            {roles.map(([value, title, detail]) => (
              <label key={value} className={`role setru-action motion-safe:transition-colors motion-safe:duration-100${role === value ? " role--on" : ""}`}>
                <input type="radio" name="role" value={value} required checked={role === value} onChange={() => select(value)} />
                <span className="role__check" aria-hidden="true" />
                <span className="role__label">
                  <b>{title}</b>
                  <em className="text-sm text-ink-muted">{detail}</em>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
        <label className="field field--full">
          <span className="field__lbl">Email address</span>
          <input type="email" name="email" required maxLength={254} placeholder="you@example.co.uk"
            autoComplete="email" autoCapitalize="none" spellCheck={false} />
        </label>
      </div>
      {state?.error && <p role="alert" className="form__error mt-3">{state.error}</p>}
      <div className="form__foot">
        <p className="form__legal">
          We’ll email you a link to confirm your request. Once confirmed, you’ll get one update when places open for your role.
          You can leave using the same link. <a className="underline" href="/privacy#waitlist">Privacy notice</a>
        </p>
        <JoinButton />
      </div>
    </form>
  );
}
