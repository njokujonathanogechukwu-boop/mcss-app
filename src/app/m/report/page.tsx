import { displayName } from "@/lib/format";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/auth";
import { reportingMonth, monthLabel } from "@/lib/service-year";
import { statusFacts, statusForMonth } from "@/lib/pioneer-status";
import { lockedReportKeys, reportKey } from "@/lib/report-periods";
import { MobileReportList, type ReportRow } from "./mobile-report-list";

export const dynamic = "force-dynamic";

export default async function MobileReportPage() {
  await requirePermission("report:write");
  const rm = reportingMonth();
  const { year, month } = rm;

  const publishers = await prisma.publisher.findMany({
    where: { status: { in: ["ACTIVE", "IRREGULAR"] } },
    select: {
      id: true,
      firstName: true,
      middleName: true,
      lastName: true,
      pioneerStatus: true,
      group: { select: { number: true, name: true } },
      reports: {
        where: { year: rm.year, month: rm.month },
        select: { outcome: true, bibleStudies: true, hours: true, creditHours: true, pioneerStatusUsed: true, remarks: true },
      },
    },
    orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
  });
  // Each publisher stands as they did in this month; a submitted report is locked.
  const [facts, locked] = await Promise.all([statusFacts(publishers.map((p) => p.id)), lockedReportKeys()]);

  const rows: ReportRow[] = publishers.map((p) => {
    const r = p.reports[0];
    return {
      id: p.id,
      name: displayName(p),
      group: p.group ? `${p.group.number} — ${p.group.name}` : null,
      isPioneer: (() => {
        const status = statusForMonth(facts.get(p.id)!, year, month);
        const nowFullTime = p.pioneerStatus === "REGULAR" || p.pioneerStatus === "SPECIAL";
        const stored = r?.pioneerStatusUsed;
        return status === "REGULAR" || status === "SPECIAL" || ((stored === "REGULAR" || stored === "SPECIAL") && !nowFullTime);
      })(),
      locked: locked.has(reportKey(p.id, year, month)),
      outcome: r ? r.outcome : null,
      studies: r ? r.bibleStudies : null,
      hours: r ? r.hours : null,
      credit: r ? r.creditHours : null,
      aux: r ? r.pioneerStatusUsed === "AUXILIARY" : statusForMonth(facts.get(p.id)!, year, month) === "AUXILIARY",
      remarks: r ? r.remarks : null,
    };
  });

  return <MobileReportList rows={rows} month={rm} monthLabel={monthLabel(rm.year, rm.month)} />;
}
