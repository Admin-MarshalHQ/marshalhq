import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/ui";
import ReviewNotice, { showPrivacyReview } from "./ReviewNotice";

export const metadata: Metadata = { title: "Privacy" };

export default function Privacy() {
  if (showPrivacyReview()) {
    return <div className="mx-auto max-w-3xl"><PageHeader title="Privacy" /><ReviewNotice /></div>;
  }
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="Privacy" />
      <div className="prose-plain max-w-none text-[15px]">
        <p>Samuel Blake operates Setru and is the controller of the information described here. Use <Link href="/support">Support</Link> to contact him about your information. This notice covers the public demo, existing accounts and waitlist entries, and support requests. You can join the waitlist. Public account registration is paused. An individually invited participant receives the private pilot notice before registration.</p>
        <h2>Public demo and browser storage</h2>
        <p>The <Link href="/demo">demo</Link> uses sample people and shifts. It saves your choices in this browser tab’s session storage so you can move between screens. Use Reset demo to start again. You can explore without an account.</p>
        <p>Setru uses first-party cookies to protect sign-in requests, remember the page to return to and keep you signed in. The security and return-page cookies last for the browser session. Clearing cookies can sign you out.</p>
        <p>If you enable demo analytics, our server sends PostHog a count each time you apply or book in the demo. Untick the box to stop sharing. We also count new waitlist entries. Each event uses a fresh random identifier. These counts exclude your contact details, IP address and form answers.</p>
        <h2 id="waitlist">Waitlist</h2>
        <p>We use your email address and role to send a confirmation link. If you confirm, you consent to one update when private beta places open for your role. Joining does not create an account. Only Setru’s operator can review the list.</p>
        <p>Use the link in your email to leave at any time, or contact <Link href="/support">Support</Link>. Leaving stops waitlist emails for all roles at that address. When you leave using the link, we replace your address on new entries with a coded value so we can prevent further signups using that address.</p>
        <p>Earlier versions of the waitlist form asked for your name, email and role, plus optional information such as your production, region or a note. To leave or ask what information we hold, use <Link href="/support">Support</Link>.</p>
        <h2>Accounts and booking records</h2>
        <p>Setru uses your email, role, password hash and verification records to run your account. A profile can include self-reported experience, availability and travel details. Applying shares your name, relevant profile and cover note with the manager. New application alerts direct the manager to sign in. Earlier alerts could include your name.</p>
        <p>An earlier profile form accepted an optional photo link. If you supplied one, you can ask <Link href="/support">Support</Link> about the stored link. Current profiles use text only.</p>
        <p>Each acceptance gives the posting manager and that marshal access to each other’s booking email and optional phone number. This can happen while places remain open. Booking contact access ends seven days after the scheduled final wrap. If a marshal is released from future calls, it ends at the wrap of their last retained call. Withdrawal, cancellation, a pause or a disabled account can end access earlier. Setru also records decisions, individual call dates worked and eligible reviews. Ask Support if an entry is wrong.</p>
        <h2 id="support">Support, complaints and privacy requests</h2>
        <p>Setru uses your email, category and message to investigate and reply. Older requests may include a name. Signed-in requests also link to your account. The operator can see the request and record notes. Setru attempts to send a receipt to you and may alert the operator by email. Please leave out ID documents and unrelated information about other people.</p>
        <h2>Why we use this information</h2>
        <p>We use account and booking information to provide the service you request under our terms. We rely on our legitimate interests in keeping accounts secure, responding to ordinary support requests and resolving disputed records. We use information to meet our legal duties when handling data rights requests. We keep restricted case details separate from work history.</p>
        <p>We use the details you gave the waitlist for the request you made. We will check what you agreed to before sending an invitation or update. You can withdraw your request through Support. We do not use joining the list as permission for general marketing.</p>
        <h2>Service providers</h2>
        <p>Vercel hosts the website, Supabase hosts the database and Resend delivers service emails. Hosting and email services may process information outside the UK. Setru also uses security records to limit repeated requests.</p>
        <h2>How long records last</h2>
        <p>Our policy sets a six-month review for entries without a continuing request. When you withdraw, we stop contact and aim to remove the active entry within 30 days. We keep the minimum record needed to respect your objection. We review closed support and dispute records after 12 months. A live dispute, a legal duty or a legal claim can justify keeping specific records for longer.</p>
        <p>A password reset link expires after one hour and an email verification link after 24 hours. Link expiry does not delete the account. The booking record can remain after access to contact details ends. You can ask about a particular record or request its removal through Support.</p>
        <h2>Your rights</h2>
        <p>You can request a copy, correction, deletion or restriction of your information. You can also ask for a portable copy where the right applies. Booking records can concern more than one person, so deletion requests need individual review.</p>
        <p><strong>Your right to object.</strong> You can object to processing based on legitimate interests and to direct marketing. Where processing depends on your consent, you can withdraw it.</p>
        <p>Use <Link href="/support">Support</Link> while signed in or signed out to exercise a right, challenge an outcome or complain about how Setru handles your information. You can also <a href="https://ico.org.uk/make-a-complaint/">complain to the UK data protection regulator, the ICO</a>.</p>
      </div>
    </div>
  );
}
