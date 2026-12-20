"use client";

import { useEffect, useState } from "react";
import { useFormState, useFormStatus } from "react-dom";
import { updateSupportRequestNoteAction } from "@/app/actions/founder";
import { Alert, Button, Field } from "@/components/ui";

function Submit({ savedRevision }: { savedRevision?: number }) {
  const { pending } = useFormStatus();
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Button type="submit">{pending ? "Saving…" : "Save note"}</Button>
      {!pending && savedRevision !== undefined && <Alert key={savedRevision} tone="success">Note saved.</Alert>}
    </div>
  );
}

export default function SupportNoteForm({
  requestId,
  initialNote, initialRevision,
}: {
  requestId: string;
  initialNote: string; initialRevision: number;
}) {
  const bound = updateSupportRequestNoteAction.bind(null, requestId);
  const [state, action] = useFormState(bound, null);
  const [note, setNote] = useState(initialNote);
  const [submittedNote, setSubmittedNote] = useState<string | null>(null);
  const [revision, setRevision] = useState(initialRevision);
  useEffect(() => {
    if (state?.savedRevision !== undefined) setRevision(state.savedRevision);
  }, [state]);
  return (
    <form action={action} onSubmit={() => setSubmittedNote(note)} className="space-y-3">
      {state?.error && <Alert tone="danger">{state.error}</Alert>}
      <input type="hidden" name="revision" value={revision} />
      {state?.needsLogin && <a className="underline" target="_blank" rel="noopener" href={`/login/founder?next=${encodeURIComponent("/founder/support/" + requestId)}`}>Sign in again in a new tab</a>}
      {state?.conflict && <div>
        <p>Current case: {state.conflict.resolvedAt ? "Handled" : "Open"}</p>
        <p className="whitespace-pre-wrap">Current note: {state.conflict.founderNote || "Empty"}</p>
        {revision !== state.conflict.revision && <button type="button" className="setru-action min-h-11 underline" onClick={() => setRevision(state.conflict!.revision)}>Use this revision for my next save</button>}
      </div>}
      <Field label="Note">
        <textarea name="note" rows={4} maxLength={1000} value={note} onChange={e => setNote(e.target.value)} />
      </Field>
      <Submit savedRevision={note === submittedNote ? state?.savedRevision : undefined} />
    </form>
  );
}
