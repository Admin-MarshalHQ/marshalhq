"use client";

import { useFormStatus } from "react-dom";
import type { ButtonHTMLAttributes } from "react";

/** Lock this form while React submits it. For a choice of actions (e.g.
 * confirm or leave), only the submitter should show a progress indicator. */
export function SubmitControl({ disabled, name, value, ...props }: ButtonHTMLAttributes<HTMLButtonElement>) {
  const { pending, data } = useFormStatus();
  const sending = pending && (!name || data?.get(name) === String(value ?? ""));
  return (
    <button
      {...props}
      type="submit"
      name={name}
      value={value}
      disabled={disabled || pending}
      aria-busy={sending || undefined}
    />
  );
}
