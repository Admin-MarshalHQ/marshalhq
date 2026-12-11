import Link from "next/link";
import { prisma } from "@/lib/db";
import { requireFounder, requireRole } from "@/lib/access";
import { retryShiftEmailAction } from "@/app/actions/shifts";
import { Alert, Button } from "@/components/ui";

export async function ShiftEmailStatus({ shiftId }: { shiftId: string }) {
  const waiting = await prisma.mailDelivery.count({ where: { shiftId, sentAt: null } });
  if (!waiting) return null;
  return <div className="mb-4" role="status">
    <Alert tone="warn">
      <p className="font-bold">{waiting} shift {waiting === 1 ? "email pending" : "emails pending"}</p>
      <p className="mt-1">The update is saved in Setru. We can’t confirm email delivery.
        If the call is close, confirm directly using the contact details on the booking.
        If you can’t reach someone, contact support now.</p>
      <form action={retryShiftEmailAction.bind(null, shiftId)} className="mt-3 flex flex-wrap items-center gap-4">
        <Button variant="secondary" type="submit">Retry shift emails</Button>
        <Link className="underline" href="/support">Contact support</Link>
      </form>
    </Alert>
  </div>;
}

// Never pass raw notifications, contact details or an unscoped list of
// vacancies to a client. The manager sees only their own affected shifts.
export async function PendingShiftEmails({ founder = false }: { founder?: boolean }) {
  let managerId: string | undefined;
  if (founder) await requireFounder();
  else managerId = (await requireRole("MANAGER")).id;
  const pending = await prisma.mailDelivery.findMany({
    where: { sentAt: null, shiftId: { not: null } },
    select: { shiftId: true }, distinct: ["shiftId"],
  });
  if (!pending.length) return null;
  const shifts = await prisma.shift.findMany({
    where: { managerId, id: { in: pending.flatMap(item => item.shiftId ? [item.shiftId] : []) } },
    orderBy: { startDate: "asc" }, select: { id: true, productionName: true },
  });
  if (!shifts.length) return null;
  return <div className="mb-5" role="status">
    <Alert tone="warn">
      <p className="font-bold">Shift emails pending</p>
      <p>{founder ? "Check the affected shifts. If an urgent update cannot reach the people booked, hold new activity and confirm arrangements directly."
        : "Open the shift to retry. Confirm urgent changes directly with booked marshals."}</p>
      <ul className="mt-2">
        {shifts.map(shift => <li key={shift.id}><Link
          className="inline-block py-2 font-semibold underline"
          href={`/${founder ? "founder" : "manager"}/shifts/${shift.id}`}
        >{shift.productionName}</Link></li>)}
      </ul>
    </Alert>
  </div>;
}
