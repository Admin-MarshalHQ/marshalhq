import { requireFounder } from "@/lib/access";
import FounderNav from "./FounderNav";

export default async function FounderLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // Verify the current founder session on the server independently of the proxy.
  await requireFounder();
  return (
    <div>
      <FounderNav />
      {children}
    </div>
  );
}
