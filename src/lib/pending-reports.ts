import "server-only";

import { randomBytes } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { recordAudit } from "@/lib/auth";
import { displayName, type ReportOutcome } from "@/lib/format";
import { statusFacts, statusToStore } from "@/lib/pioneer-status";
import { lockedMessage, lockedReportKeys, reportKey } from "@/lib/report-periods";
import { monthLabel } from "@/lib/service-year";

/**
 * Reports for earlier months, sent by a group's overseer through the group's
 * link. They do not touch the records until the secretary approves them; until
 * then they wait here, in one congregation setting, so no change to the
 * database is needed. One per publisher and month: sending again replaces it.
 */
export const PENDING_REPORTS_KEY = "reports:pendingFromGroups";

export type PendingReport = {
  id: string;
  publisherId: string;
  groupId: string;
  year: number;
  month: number;
  outcome: ReportOutcome;
  studies: number;
  hours: number | null;
  credit: number | null;
  aux: boolean;
  remarks: string | null;
  sentAt: string;
};

export async function loadPendingReports(): Promise<PendingReport[]> {
  const row = await prisma.congregationSetting.findUnique({ where: { key: PENDING_REPORTS_KEY } });
  if (!row) return [];
  try {
    const parsed: unknown = JSON.parse(row.value);
    return Array.isArray(parsed)
      ? (parsed as PendingReport[]).filter((p) => p && typeof p.id === "string" && typeof p.publisherId === "string")
      : [];
  } catch {
    return [];
  }
}

async function storePendingReports(list: PendingReport[]) {
  const value = JSON.stringify(list);
  await prisma.congregationSetting.upsert({
    where: { key: PENDING_REPORTS_KEY },
    update: { value },
    create: { key: PENDING_REPORTS_KEY, value },
  });
}

/** Adds one, replacing any earlier one for the same publisher and month. */
export async function addPendingReport(entry: Omit<PendingReport, "id" | "sentAt">): Promise<{ replaced: boolean }> {
  const list = await loadPendingReports();
  const rest = list.filter(
    (p) => !(p.publisherId === entry.publisherId && p.year === entry.year && p.month === entry.month),
  );
  rest.push({ ...entry, id: randomBytes(9).toString("base64url"), sentAt: new Date().toISOString() });
  await storePendingReports(rest);
  return { replaced: rest.length === list.length };
}

export async function removePendingReports(ids: string[]) {
  if (ids.length === 0) return;
  const drop = new Set(ids);
  const list = await loadPendingReports();
  await storePendingReports(list.filter((p) => !drop.has(p.id)));
}

/**
 * Writes one pending report into the records, as the secretary approving it.
 * Refuses a month that is locked or that already has a report on file (other
 * than a noted "no report"); a month already submitted to the branch takes it
 * as a late report, to be added to the next month closed.
 */
export async function approvePendingReport(
  p: PendingReport,
  approverId: string,
): Promise<{ ok: true; name: string } | { ok: false; error: string }> {
  const publisher = await prisma.publisher.findUnique({
    where: { id: p.publisherId },
    select: { id: true, firstName: true, middleName: true, lastName: true },
  });
  if (!publisher) return { ok: false, error: "That publisher is no longer on the records." };
  const name = displayName(publisher);
  const label = monthLabel(p.year, p.month);

  if ((await lockedReportKeys()).has(reportKey(p.publisherId, p.year, p.month))) {
    return { ok: false, error: lockedMessage(name, label) };
  }
  const existing = await prisma.serviceReport.findUnique({
    where: { publisherId_year_month: { publisherId: p.publisherId, year: p.year, month: p.month } },
    select: { outcome: true, pioneerStatusUsed: true },
  });
  if (existing && existing.outcome !== "NO_REPORT") {
    return { ok: false, error: `${name} already has a ${label} report on file. Reject this one, or change the record itself.` };
  }

  const shared = p.outcome === "SHARED";
  const pioneerStatusUsed = statusToStore(
    (await statusFacts([p.publisherId])).get(p.publisherId)!, p.year, p.month,
    { shared, auxTicked: p.aux, existing: existing?.pioneerStatusUsed ?? null },
  );
  const data = {
    outcome: p.outcome,
    bibleStudies: shared ? p.studies : 0,
    hours: shared && pioneerStatusUsed !== "NONE" ? p.hours : null,
    creditHours: shared && pioneerStatusUsed !== "NONE" && p.credit ? p.credit : null,
    pioneerStatusUsed: pioneerStatusUsed as "NONE" | "AUXILIARY" | "REGULAR" | "SPECIAL",
    remarks: p.remarks,
    source: "FORM" as const,
    submittedById: approverId,
  };
  await prisma.serviceReport.upsert({
    where: { publisherId_year_month: { publisherId: p.publisherId, year: p.year, month: p.month } },
    create: { publisherId: p.publisherId, year: p.year, month: p.month, ...data },
    update: data,
  });
  await recordAudit(
    approverId, "approved", "ServiceReport", p.publisherId,
    `Approved the ${label} report for ${name} sent late by the group overseer`,
  );
  return { ok: true, name };
}
