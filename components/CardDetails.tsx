import type { Shift } from "@prisma/client";
import { formatRate } from "@/lib/format";
import styles from "./CardDetails.module.css";

type Fact = [label: string, value: string | null | undefined];

export function CardDetails({ label, subject, facts, preview }: {
  label: string;
  subject: string;
  facts: Fact[];
  preview?: string;
}) {
  return (
    <>
      <details className={`${styles.details} border-t border-line`}>
        <summary className="setru-action flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 rounded-md px-2 text-sm font-semibold text-coral-ink hover:bg-coral-soft">
          <span>{label}<span className="sr-only"> for {subject}</span></span>
          <span className={styles.toggle} aria-hidden="true" />
        </summary>
        <dl className="space-y-3 px-2 pb-3 pt-1 text-sm">
          {facts.map(([name, value]) => value && (
            <div key={name}>
              <dt className="font-semibold">{name}</dt>
              <dd className="mt-0.5 whitespace-pre-wrap text-ink-muted">{value}</dd>
            </div>
          ))}
        </dl>
      </details>
      {preview && (
        <p className={`${styles.preview} mx-2 mb-3 line-clamp-2 text-sm text-ink-muted`}>
          {preview.length > 160 ? preview.slice(0, 160).trimEnd() + "…" : preview}
        </p>
      )}
    </>
  );
}

// Only show fields already available on the corresponding detail page.
// Application rows keep the retained dates visible above this disclosure.
export function ShiftBrief({ shift, application = false, preview = false }: {
  shift: Pick<Shift, "productionName" | "duties" | "engagementTerms" | "parkingTravel" | "experienceNotes" | "rate" | "rateUnit">;
  application?: boolean;
  preview?: boolean;
}) {
  return (
    <CardDetails label="Shift brief" subject={shift.productionName} preview={preview ? shift.duties : undefined} facts={[
      ["Rate", application ? formatRate(shift.rate, shift.rateUnit) : null],
      ["Duties", shift.duties],
      ["Parking and travel", shift.parkingTravel],
      ["Experience and notes", application ? null : shift.experienceNotes],
      ["Engagement terms", shift.engagementTerms],
    ]} />
  );
}
