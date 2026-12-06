import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { readSession } from "@/lib/session";
import { can } from "@/lib/rbac";
import { loadCircuitOverseer } from "@/lib/circuit-overseer";
import { emergencyContactsPdf, emergencyContactsXlsx, loadEmergencyContacts } from "@/lib/emergency-contacts";

export const dynamic = "force-dynamic";

/**
 * The emergency contact list, group by group: ?format=xlsx (default) or pdf,
 * ?group= one group only. For those who may edit publisher records.
 */
export async function GET(request: Request) {
  const session = await readSession();
  if (!session) return new NextResponse("Sign in first.", { status: 401 });
  if (!can(session.role, "publisher:write")) {
    return new NextResponse("Your account cannot download the emergency contact list.", { status: 403 });
  }

  const url = new URL(request.url);
  const groupId = url.searchParams.get("group") || null;
  let suffix = "";
  if (groupId) {
    const group = await prisma.serviceGroup.findUnique({ where: { id: groupId }, select: { number: true } });
    if (!group) return new NextResponse("No such group.", { status: 404 });
    suffix = `_Group_${group.number}`;
  }

  const [groups, co] = await Promise.all([loadEmergencyContacts(groupId), loadCircuitOverseer()]);
  const stamp = new Date().toISOString().slice(0, 10);

  if (url.searchParams.get("format") === "pdf") {
    const pdf = await emergencyContactsPdf(groups, co);
    return new NextResponse(Buffer.from(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="Emergency_Contacts${suffix}_${stamp}.pdf"`,
        "Cache-Control": "no-store",
      },
    });
  }

  const xlsx = await emergencyContactsXlsx(groups, co);
  return new NextResponse(Buffer.from(xlsx), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="Emergency_Contacts${suffix}_${stamp}.xlsx"`,
      "Cache-Control": "no-store",
    },
  });
}
