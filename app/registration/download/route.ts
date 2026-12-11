import { requireUser } from "@/lib/access";
import { prisma } from "@/lib/db";

export async function GET() {
  const user = await requireUser();
  const receipt = await prisma.betaRegistration.findUnique({ where: { userId: user.id } });
  if (!receipt) return new Response(null, { status: 404, headers: { "Cache-Control": "private, no-store" } });
  const text = [
    "Setru public beta", receipt.role, receipt.acceptedAt.toISOString(),
    "Terms accepted · " + receipt.termsVersion, receipt.terms,
    "Privacy notice received · " + receipt.noticeVersion, receipt.notice,
  ].join("\n\n");
  return new Response(text, { headers: {
    "Content-Type": "text/plain; charset=utf-8",
    "Content-Disposition": 'attachment; filename="Setru-beta-registration.txt"',
    "Cache-Control": "private, no-store",
  } });
}
