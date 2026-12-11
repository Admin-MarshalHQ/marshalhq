# Public registration and founder review

This change stops at private preparation. Registration is off by default. Even an approved public account cannot publish a shift, browse the pilot, disclose an application or make a booking. A separate release must connect the approved account to each of those permissions. Keep the public waitlist, private invitations and registration independent.

## Rehearsal

Run `npm run qa:browser -- --production --checks` using the [isolated rehearsal setup](private-pilot-browser-rehearsal.md). This runs the SQL on disposable PostgreSQL databases, checks the schema against Prisma and exercises the compiled app with intercepted mail. The public test pack contains synthetic text and must stay confined to the rehearsal. No hosted inbox test or participant clearance follows from passing it.

## Deployment order

1. Verify the database target, access restrictions, recent encrypted offsite retrieval and isolated restore using the [recovery procedure](database-recovery.md). Check the current schema against the previous release. Review the additive [SQL](../prisma/public-registration.sql). It creates three private tables, indexes, constraints and row security. No release script runs it automatically.
2. Apply that SQL once through the authorised database operator before the app changes. Confirm row security and restricted grants on all three tables. Check for drift with the new Prisma schema. Verify database and backup identities can retrieve the intended records. Deploy with public registration off. Existing signed-in pages query the new tables even when intake is paused.
3. Confirm that registration is paused, existing sign-in, waitlist and private invitations still follow their own settings, and the founder can see the empty registration queue. Never use a preview deployment against live participant data to rehearse this.
4. A future controlled opening needs the approved public terms and privacy notice as a JSON object with plain text fields `terms` and `notice` in `SETRU_PUBLIC_DOCUMENTS`, a UTC end time in `SETRU_PUBLIC_COVER_UNTIL`, the transactional mail sender, provider key and auth secret. `SETRU_PUBLIC_REGISTRATION=1` controls account creation only. Previews refuse registrations. Do not enable on the strength of this change alone. Record actual release authority, scope and checks in the register.

## Operator procedure

Use **Founder → Public registrations**. Check the role and restricted evidence first. Give each direct hirer a stable, canonical reference. Reuse it for another manager at the same hirer. Each review needs a fresh founder session and a case reference. The two-hirer cap counts distinct approved public hirer references. Matching a real organisation to the right reference remains a human check. Reconcile any pilot hirers before permitting a combined cohort. A hold keeps its history and frees the organisation’s place only once no other approved manager represents it.

An approved manager may submit one private draft for review in **Founder → Shifts**. Changes to a submitted brief go through support. Approved marshals can prepare their own private profile. Participants see their status on sign-in and can download their original documents. If the pack changes, preparation is held for new acknowledgement. Renewals, public vacancy clearance, application and booking are follow-up work.

## Stop and recovery

Set the registration flag to 0 and redeploy to stop new requests and code redemption. End public cover to stop new approvals and private submissions as well. A founder can still place a hold. Check the live page and a previously loaded form. Retain support routes, stored copies, decision history and prior bookings. If a rollback is necessary, revert the app with intake disabled and keep the additive tables. Confirm the previous release’s private and waitlist paths. Reconcile holds and pending notifications before any retry or restore.
