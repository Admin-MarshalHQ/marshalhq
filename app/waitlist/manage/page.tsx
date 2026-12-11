import type { Metadata } from "next";
import ManageWaitlist from "./ManageWaitlist";

export const metadata: Metadata = { title: "Your waitlist request", robots: { index: false, follow: false }, referrer: "no-referrer" };

export default function ManagePage() {
  return <ManageWaitlist />;
}
