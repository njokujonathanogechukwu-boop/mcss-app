import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/auth";
import { can } from "@/lib/rbac";
import {
  reportingMonth, monthLabel, currentServiceYear, serviceYearMonths,
  serviceYearLabel, serviceYearOptions, serviceYearOf, calendarMonth,
} from "@/lib/service-year";
import { displayName, formatDate } from "@/lib/format";
import { auxCovers } from "@/lib/auxiliary";
import { PageHeader, Section, EmptyState } from "@/components/shell";
import { Button } from "@/components/ui";
import { ReportSheet, type SheetRow } from "./report-sheet";
import {
  getPeriod, outstandingLateReports, collectingMonth, lateReportDetails, parseLateKeys, clearedLateReports,
  lockedReportKeys, reportKey,
} from "@/lib/report-periods";
import { planRealignment, statusFacts, statusForMonth } from "@/lib/pioneer-status";
import { LateReports } from "./late-reports";
import { CloseMonthButton, ReopenMonthButton } from "./close-month";
import { CollectingMonthForm } from "./collecting-month";
import { HubFigures } from "./hub-figures";
import { congregationSummary } from "@/lib/pdf/s1";

import { loadPendingReports } from "@/lib/pending-reports";

export const dynamic = "force-dynamic";

export default async function ReportsPage({
  searchParams,
}: {
  searchParams: Promise<{ period?: string; group?: string }>;
}) {
  const user = await requirePermission("report:read");
  const pendingCount = can(user.role, "report:write") ? (await loadPendingReports()).length : 0;
  const sp = await searchParams;

  const fallback = reportingMonth();
  const [yStr, mStr] = (sp.period ?? `${fallback.year}-${fallback.month}`).split("-");
  const year = Number(yStr) || fallback.year;
  const month = Number(mStr) || fallback.month;
  const serviceYear = serviceYearOf(year, month);

  const [publishers, groups, approvals] = await Promise.all([
    prisma.publisher.findMany({
      where: {
        status: { in: ["ACTIVE", "IRREGULAR"] },
        ...(sp.group ? { groupId: sp.group } : {}),
      },
      include: {
        group: { select: { number: true, name: true } },
        reports: { where: { year, month } },
      },
      orderBy: [{ group: { number: "asc" } }, { lastName: "asc" }, { firstName: "asc" }],
    }),
    prisma.serviceGroup.findMany({ where: { active: true }, orderBy: { number: "asc" } }),
    prisma.auxiliaryPioneer.findMany({
      select: { publisherId: true, startYear: true, startMonth: true, months: true },
    }),
  ]);

  // Each row stands as the publisher did in this month, not as they do today,
  // and a report the branch already has is shown locked.
  const [facts, locked, realign] = await Promise.all([
    statusFacts(publishers.map((p) => p.id)),
    lockedReportKeys(),
    planRealignment(),
  ]);
  // Reports of this month saved under today's standing that a recorded start
  // of regular pioneer service puts on another line of the S-1.
  const misplaced = realign.filter((c) => c.year === year && c.month === month);

  // A publisher recorded as moving in or starting after this month was not on
  // the roll yet, so no report is expected of them for it.
  const monthEnd = new Date(Date.UTC(year, month, 0, 23, 59, 59));
  const rows: SheetRow[] = publishers
    .filter((p) => !p.sinceDate || p.sinceDate <= monthEnd)
    .map((p) => {
      const existing = p.reports[0];
      return {
        id: p.id,
        name: displayName(p),
        group: p.group ? `Group ${p.group.number}` : "No group",
        ...(() => {
          const status = statusForMonth(facts.get(p.id)!, year, month);
          const stored = existing?.pioneerStatusUsed;
          const nowFullTime = p.pioneerStatus === "REGULAR" || p.pioneerStatus === "SPECIAL";
          // A report kept as a regular pioneer's for someone no longer pioneering is their history.
          const regular =
            status === "REGULAR" || status === "SPECIAL" ||
            ((stored === "REGULAR" || stored === "SPECIAL") && !nowFullTime);
          return {
            regular,
            auxDefault: existing ? stored === "AUXILIARY" : status === "AUXILIARY",
          };
        })(),
        locked: locked.has(reportKey(p.id, year, month)),
        existing: existing
          ? {
              outcome: existing.outcome,
              bibleStudies: existing.bibleStudies,
              hours: existing.hours,
              creditHours: existing.creditHours,
              pioneerStatusUsed: existing.pioneerStatusUsed,
              remarks: existing.remarks,
            }
          : null,
      };
    });

  const shared = rows.filter((r) => r.existing?.outcome === "SHARED").length;
  const didNotPreach = rows.filter((r) => r.existing?.outcome === "DID_NOT_PREACH").length;
  const noReport = rows.filter((r) => r.existing?.outcome === "NO_REPORT").length;
  const outstanding = rows.length - rows.filter((r) => r.existing).length;
  const isOpenMonth = year === fallback.year && month === fallback.month;
  const [period, outstandingLate, collecting, closedPeriods, hub, congregationOutstanding] = await Promise.all([
    getPeriod(year, month),
    outstandingLateReports(),
    collectingMonth(),
    prisma.reportPeriod.findMany({ select: { year: true, month: true } }),
    congregationSummary(year, month),
    // Across every group, whatever the sheet is filtered to: the hub figures
    // are the congregation's.
    sp.group
      ? prisma.publisher.count({
          where: {
            status: { in: ["ACTIVE", "IRREGULAR"] },
            OR: [{ sinceDate: null }, { sinceDate: { lte: monthEnd } }],
            reports: { none: { year, month } },
          },
        })
      : Promise.resolve(outstanding),
  ]);
  // The late reports behind the count: the ones this month absorbed once it is
  // closed, or the ones waiting to roll into it while it is open.
  const [lateDetails, clearedDetails] = await Promise.all([
    lateReportDetails(period ? parseLateKeys(period.lateKeys) : outstandingLate),
    period ? Promise.resolve([]) : clearedLateReports().then(lateReportDetails),
  ]);
  const canWrite = can(user.role, "report:write");
  const hasEnded = year * 12 + month <= fallback.year * 12 + fallback.month;
  const periodOptions = [
    ...serviceYearMonths(currentServiceYear()),
    ...serviceYearMonths(currentServiceYear() - 1),
  ];

  // The months a link could still be pointed at: the year behind this one, up
  // to the month the congregation is living in, minus whatever has gone to the
  // branch already.
  const nowMonth = calendarMonth();
  const closed = new Set(closedPeriods.map((p) => `${p.year}-${p.month}`));
  const collectingOptions = Array.from({ length: 13 }, (_, i) => {
    const d = new Date(Date.UTC(nowMonth.year, nowMonth.month - 1 - i, 1));
    const y = d.getUTCFullYear();
    const m = d.getUTCMonth() + 1;
    return { year: y, month: m, label: monthLabel(y, m) };
  }).filter((o) => !closed.has(`${o.year}-${o.month}`));

  return (
    <>
      <PageHeader
        title="Field service reports"
        description={`${shared} shared · ${didNotPreach} did not preach · ${noReport} no report · ${outstanding} not yet recorded for ${monthLabel(year, month)}.`}
        actions={
          <>
            {can(user.role, "export:run") && (
              <a href={`/api/exports/s1?year=${year}&month=${month}`} target="_blank" rel="noopener">
                <Button size="sm">Download S-1 for {monthLabel(year, month)}</Button>
              </a>
            )}
            {pendingCount > 0 && (
              <Link href="/reports/pending">
                <Button size="sm">Late reports to approve ({pendingCount})</Button>
              </Link>
            )}
            <Link href={`/reports/audit?period=${year}-${month}`}>
              <Button variant="secondary" size="sm">Audit before submitting</Button>
            </Link>
            <Link href={`/reports/reminders?period=${year}-${month}`}>
              <Button variant="secondary" size="sm">Who has not reported</Button>
            </Link>
            <Link href={`/reports/auxiliary?period=${year}-${month}`}>
              <Button variant="secondary" size="sm">Auxiliary pioneers</Button>
            </Link>
            <Link href={`/reports/summary?sy=${serviceYear}`}>
              <Button variant="secondary" size="sm">Service year summary</Button>
            </Link>
            <Link href={`/reports/s10?sy=${serviceYear}`}>
              <Button variant="secondary" size="sm">Congregation analysis (S-10)</Button>
            </Link>
            <Link href={`/reports/pioneers?sy=${serviceYear}`}>
              <Button variant="secondary" size="sm">Pioneer review</Button>
            </Link>
          </>
        }
      />

      <div className="mb-6 rounded border border-rule bg-surface px-4 py-3 text-sm">
        {period ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-ink-soft">
              <span className="font-medium text-pine-dark">Submitted to the branch</span> on{" "}
              {formatDate(period.submittedAt)}. {period.onTimeIds.length} reported on time
              {period.lateKeys.length
                ? `; ${period.lateKeys.length} late report(s) rolled into this month’s figure`
                : ""}
              . Reports you add for {monthLabel(year, month)} now are treated as late and roll into
              the next month you close.
            </p>
            {canWrite && <ReopenMonthButton year={year} month={month} />}
          </div>
        ) : null}
        {period && (
          <LateReports
            reports={lateDetails}
            summary={`View the ${lateDetails.length} late report${lateDetails.length === 1 ? "" : "s"} rolled into ${monthLabel(year, month)}`}
          />
        )}
        {period ? null : (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-ink-soft">
              {isOpenMonth
                ? `The congregation's report for ${monthLabel(year, month)} is due to the branch office by the 20th. `
                : `${monthLabel(year, month)} has not been submitted to the branch yet. `}
              {outstandingLate.length > 0 &&
                `${outstandingLate.length} late report(s) from earlier months will roll into this month when you close it. `}
              A report that comes in after you close is added to the following month&rsquo;s report
              and marked late — it does not make a publisher irregular.
            </p>
            {canWrite && hasEnded && <CloseMonthButton year={year} month={month} />}
          </div>
        )}
        {!period && (
          <LateReports
            reports={lateDetails}
            cleared={clearedDetails}
            canClear={canWrite}
            summary={
              lateDetails.length
                ? `View the ${lateDetails.length} late report${lateDetails.length === 1 ? "" : "s"} waiting to roll into the next month you close${clearedDetails.length ? ` · ${clearedDetails.length} cleared` : ""}`
                : `View the ${clearedDetails.length} cleared late report${clearedDetails.length === 1 ? "" : "s"}`
            }
          />
        )}
      </div>

      {canWrite && (
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded border border-rule bg-surface px-4 py-3">
          <p className="text-sm text-ink-soft">
            <span className="font-medium text-ink">
              The group links are collecting {monthLabel(collecting.year, collecting.month)}.
            </span>{" "}
            An overseer can send reports for that month through his group&rsquo;s own link; every
            earlier month is there for reading only.
          </p>
          <CollectingMonthForm current={collecting} options={collectingOptions} />
        </div>
      )}

      <form method="get" className="mb-6 grid gap-3 rounded border border-rule bg-surface p-4 sm:grid-cols-3">
        <div>
          <label htmlFor="period" className="field-label">Reporting month</label>
          <select id="period" name="period" defaultValue={`${year}-${month}`} className="field-input">
            {periodOptions.map((p) => (
              <option key={`${p.year}-${p.month}`} value={`${p.year}-${p.month}`}>{p.label}</option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="group" className="field-label">Group</label>
          <select id="group" name="group" defaultValue={sp.group ?? ""} className="field-input">
            <option value="">Every group</option>
            {groups.map((g) => (
              <option key={g.id} value={g.id}>{g.number} — {g.name}</option>
            ))}
          </select>
        </div>
        <div className="flex items-end">
          <Button type="submit" variant="secondary" className="w-full">Show the sheet</Button>
        </div>
      </form>

      {/* The congregation's figures, so the sheet's group filter does not narrow them. */}
      {misplaced.length > 0 && (
        <div className="mb-3 rounded border border-clay/30 bg-clay-light px-4 py-3 text-sm text-clay">
          {misplaced.length} report{misplaced.length === 1 ? " for this month is" : "s for this month are"} on the
          wrong line of the S-1: saved under the publisher's standing today, though their regular pioneer
          service began later.{" "}
          <Link href="/reports/pioneers" className="font-medium underline">Correct them on the pioneer review</Link>.
        </div>
      )}
      <HubFigures s={hub} outstanding={congregationOutstanding} />

      {rows.length === 0 ? (
        <EmptyState
          title="No publishers to report on"
          description="Add publishers or choose a different group to see the report sheet."
          action={<Link href="/publishers/new"><Button variant="secondary">Add a publisher</Button></Link>}
        />
      ) : can(user.role, "report:write") ? (
        <ReportSheet rows={rows} year={year} month={month} monthLabel={monthLabel(year, month)} />
      ) : (
        <Section>
          <p className="rounded border border-rule bg-surface px-4 py-5 text-sm text-ink-soft">
            Your account can view reports but not record them. Ask the secretary for access.
          </p>
        </Section>
      )}
    </>
  );
}
