import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/auth";
import { displayName, formatDate } from "@/lib/format";
import { monthLabel } from "@/lib/service-year";
import { loadPendingReports } from "@/lib/pending-reports";
import { PageHeader, Section, EmptyState } from "@/components/shell";
import { PendingForm, type PendingRow } from "./pending-form";

export const dynamic = "force-dynamic";

/**
 * Late reports the group overseers sent for earlier months, waiting for the
 * secretary. Approving one writes it into the records; a month already
 * submitted to the branch takes it as a late report for the next S-1.
 */
export default async function PendingReportsPage() {
  await requirePermission("report:write");
  const pending = await loadPendingReports();

  const [publishers, groups, periods, onFile] = await Promise.all([
    prisma.publisher.findMany({
      where: { id: { in: pending.map((p) => p.publisherId) } },
      select: { id: true, firstName: true, middleName: true, lastName: true },
    }),
    prisma.serviceGroup.findMany({ select: { id: true, number: true, name: true } }),
    prisma.reportPeriod.findMany({ select: { year: true, month: true } }),
    pending.length
      ? prisma.serviceReport.findMany({
          where: { OR: pending.map((p) => ({ publisherId: p.publisherId, year: p.year, month: p.month })) },
          select: { publisherId: true, year: true, month: true, outcome: true },
        })
      : Promise.resolve([]),
  ]);
  const names = new Map(publishers.map((p) => [p.id, displayName(p)]));
  const groupNames = new Map(groups.map((g) => [g.id, `Group ${g.number} — ${g.name}`]));
  const closed = new Set(periods.map((p) => `${p.year}-${p.month}`));

  const rows: PendingRow[] = [...pending]
    .sort((a, b) => a.year * 12 + a.month - (b.year * 12 + b.month) || a.sentAt.localeCompare(b.sentAt))
    .map((p) => {
      const existing = onFile.find((r) => r.publisherId === p.publisherId && r.year === p.year && r.month === p.month);
      const parts =
        p.outcome === "SHARED"
          ? [
              "Shared",
              p.aux ? "auxiliary pioneer" : null,
              p.hours != null ? `${p.hours} h` : null,
              p.credit ? `${p.credit} h credit` : null,
              `${p.studies} Bible stud${p.studies === 1 ? "y" : "ies"}`,
            ]
          : ["Did not preach"];
      return {
        id: p.id,
        publisherId: p.publisherId,
        name: names.get(p.publisherId) ?? "Unknown publisher",
        group: groupNames.get(p.groupId) ?? "",
        month: monthLabel(p.year, p.month),
        closed: closed.has(`${p.year}-${p.month}`),
        summary: parts.filter(Boolean).join(" · "),
        remarks: p.remarks,
        sent: formatDate(new Date(p.sentAt)),
        conflict: existing && existing.outcome !== "NO_REPORT" ? "A report is already on file for this month" : null,
      };
    });

  return (
    <>
      <PageHeader
        title="Late reports awaiting approval"
        description="Reports the group overseers sent for earlier months. Nothing is recorded until you approve it."
        back={{ href: "/reports", label: "Field service reports" }}
      />
      {rows.length === 0 ? (
        <EmptyState title="Nothing waiting" description="When an overseer sends a missing report for an earlier month, it appears here for you to approve." />
      ) : (
        <Section
          title={`${rows.length} waiting`}
          description="Tick the ones to approve or reject. A month already submitted to the branch takes the report as a late report, added to the next S-1 you submit."
        >
          <PendingForm rows={rows} />
        </Section>
      )}
    </>
  );
}
