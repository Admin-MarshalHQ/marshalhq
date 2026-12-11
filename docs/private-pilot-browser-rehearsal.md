# Private-pilot browser rehearsal

Run this in a clean worktree on macOS or Linux with Node, the locked npm dependencies, PostgreSQL server binaries (`initdb`, `pg_ctl`, `postgres`) and Playwright Chromium installed. Run `npm ci` and `npx playwright install chromium` once for a fresh checkout. Run as an ordinary user with PostgreSQL on `PATH`, or set `SETRU_QA_PG_BIN` to its bin directory. `SETRU_QA_CHROMIUM` can point to an existing compatible Chromium binary.

```sh
npm run qa:browser -- --checks
```

The command creates a fresh PostgreSQL cluster on loopback, generates its own credentials, applies the current Prisma schema and the session-revocation SQL, and starts the actual Next.js development server on a separate loopback port. It launches fresh Pixel 7 browser contexts for the manager, three marshals, the founder and a signed-out visitor. It creates no production records. It refuses dotenv files in the checkout and supplies its own environment with external mail and analytics credentials absent. Browser requests are restricted to the rehearsal origin. A local deny proxy also blocks external redirects. Transactional mail is captured by the application's existing development transport in process memory and checked for recipient and content. Nothing is sent to a mailbox. The command removes the cluster after the run. `--checks` also runs the existing regression suite against a separate fresh database in the disposable cluster and runs the production build.

For a rehearsal against a freshly compiled production build, run `npm run qa:browser -- --checks --production`. This replaces the development server with a loopback-only `next start`. The isolated child process preloads a local provider fixture with a synthetic token. It intercepts mail to example.invalid in memory, refuses other external fetches and rejects the first test booking with a simulated 503. No provider credentials, real inbox or deployed queue is used.

## Evidence scope

| Step | Browser evidence |
| --- | --- |
| Admission | Role-bound codes and agreement checkboxes, retained document download, wrong-role and uninvited refusal, code reuse, existing-account login, reset link and old-session revocation, founder passcode and role isolation. |
| Home Screen launch | Open `/app` with manager, marshal, founder, revoked and anonymous sessions. Enter the sample manager view from a signed-in browser and check that the real workspace disappears and the original session still works on return. |
| Hiring | Draft and founder clearance, advert discovery, named application and redacted alert, partial and full capacity, individually released booking contacts, reserve rejection, one marshal's withdrawal, stopped recruitment and production cancellation. |
| Pending booking | Manager and founder see the affected vacancy. Only the affected booking carries a warning. Manual retry clears the warning. The compiled run checks the failed and successful provider requests share one delivery key and the other marshal receives exactly one send. Development mode seeds an unsent row after local mail capture. |
| Overnight | Next-day final wrap on the original advert, individual future call release, and the resulting final wrap in both marshals' dashboard, applications, booking and availability. |
| Attendance | Manager records per-call outcomes. Participant history separates partial, unresolved, worked, legacy blank and did-not-work. Founder corrects one disputed call. The corrected booking alone qualifies for reciprocal reviews. |
| End of cover | While the vacancy remains live in the fixture and the admission switch stays on, shorten the staffed window to the past. Verify paused registration, hidden pending names and selection, the operator hold and both sides of a current booking. Restore synthetic cover before continuing. |
| Continuity | Admission pause, existing logins and saved terms, support submission and operator queue, private case boundaries, and continuation of attendance correction. Existing tests cover notification retries and obsolete-notice suppression. |

The fixture pre-provisions the founder identity, whose account still signs in by emailed passcode. Participants create accounts, accept documents, post, apply, select, change and settle bookings through normal browser forms. The runner advances the overnight example by placing its call dates first in progress and then in the past. It also shifts the recorded release boundary to the corresponding elapsed call and seeds two historical completed bookings with legacy blank and did-not-work outcomes. This exercises rendering and transitions once call dates have elapsed and preserves the original applied brief. Actual work and agreement to a real reschedule require separate evidence. The production build and database regressions are separate from the browser's Next development server.

## iPhone Home Screen

Setru is an online web app. Its manifest always starts at `/app`. Setru checks the current session on launch. The installation link adds `?install=1` for signed-in users so they can see the instructions. No session, invitation, booking or reset link is stored in the manifest. There is no service worker, offline copy of private pages or background submission queue.

Test the production build locally with two terminals. Use the same isolated configuration as the browser rehearsal. Install Playwright WebKit once with `npx playwright install webkit`.

1. Run `npm run build` and then `npm start`.
2. Run `node scripts/browser/iphone.mjs`. Set `PORT` to use a different local port or `SETRU_QA_WEBKIT` for a compatible WebKit executable.

This checks the public launch page, decoded icon sizes, install metadata, login link, both demo routes and a sample application through to booking. It exercises the standalone CSS by substituting the media condition in a separate test context. The test does not install anything on a device.

For a physical check, open `https://setru.co.uk/app` in iPhone Safari, tap Share, then Add to Home Screen. Keep Open as Web App enabled and tap Add. Launch the radio icon and check the title, standalone window, portrait and landscape safe areas, both sample dashboards and Exit demo. Quit and relaunch. Use only approved test accounts for private checks.

## Controlled production follow-up

Use the [live pre-invite smoke check](pre-invite-smoke-check.md). First confirm the current production revision and database target, a separately cleared synthetic vacancy and staffed UTC window, the manager and two role-bound marshal inboxes, the versioned paperwork and live schema drift. Check the support alias from a controlled inbox through receipt and a human reply. Confirm the production retry worker runs when due and verify actual inbox receipt for the expected lifecycle messages. Preserve the public signup and waitlist holds. Record elapsed attendance, individual correction, the stop and continuity checks and authorised fixture cleanup in Evidence and gates. The approval to run a synthetic rehearsal does not clear a genuine vacancy, named applicant disclosure or post-acceptance coordination.
