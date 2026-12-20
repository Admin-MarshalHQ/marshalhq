import type { Metadata } from "next";
import Link from "next/link";
import Waitlist from "../early-access/Waitlist";

export const metadata: Metadata = {
  title: "Join the waitlist",
  description: "Join the Setru private beta waitlist for UK film and TV location managers and marshals.",
  alternates: { canonical: "https://setru.co.uk/waitlist" },
};

export default function WaitlistPage() {
  return <section className="mx-auto max-w-3xl py-4 sm:py-10 setru-reveal" aria-labelledby="waitlist-heading">
    <Waitlist standalone />
    <Link className="mt-5 inline-flex min-h-11 items-center font-semibold text-coral-ink underline" href="/demo">Explore the demo</Link>
  </section>;
}
