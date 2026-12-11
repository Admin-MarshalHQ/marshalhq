import Link from "next/link";
import { waitlistOpen } from "@/lib/intake";
import EarlyAccessForm from "./EarlyAccessForm";

export default function Waitlist({ standalone = false }: { standalone?: boolean }) {
  const Heading = standalone ? "h1" : "h2";
  const open = waitlistOpen();
  return (
    <div className="mx-auto w-full max-w-3xl">
      <Heading id="waitlist-heading" className="text-2xl font-extrabold tracking-tight sm:text-3xl">
        {open ? "Join the private beta waitlist" : "Waitlist signups are paused"}
      </Heading>
      {open && <>
        <p className="mt-2 text-ink-muted">For UK film and TV location managers and marshals. Joining the list is free. Invitations are separate.</p>
        <EarlyAccessForm />
      </>}
      <p className="mt-4 text-sm text-ink-muted">Already joined? Use the link in your email or <Link href="/support" className="underline">contact support</Link> to update or remove your request.</p>
    </div>
  );
}
