"use client";

import { useState } from "react";
import { useFormState, useFormStatus } from "react-dom";
import { saveAccountPhoneAction, type ProfileActionState } from "@/app/actions/profile";
import { Alert, Button, Field } from "@/components/ui";

function PhoneFields({ phone, state }: { phone: string | null; state: ProfileActionState }) {
  const { pending } = useFormStatus();
  const [lastEdited, setLastEdited] = useState<ProfileActionState>(null);
  return (
    <>
      {!pending && state !== lastEdited && state?.error && <Alert tone="danger">{state.error}</Alert>}
      <Field label="Phone" hint="Released only after a booking is confirmed">
        <input
          type="tel"
          name="phone"
          defaultValue={phone ?? ""}
          autoComplete="tel"
          placeholder="07911 123456"
          readOnly={pending}
          onChange={() => setLastEdited(state)}
        />
      </Field>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" variant="secondary">{pending ? "Saving…" : "Save phone"}</Button>
        {!pending && state !== lastEdited && state?.saved && <Alert tone="success">Phone details saved.</Alert>}
      </div>
    </>
  );
}

export default function PhoneForm({ phone }: { phone: string | null }) {
  const [state, action] = useFormState(saveAccountPhoneAction, null);
  return (
    <form action={action} className="space-y-3">
      <PhoneFields phone={phone} state={state} />
    </form>
  );
}
