"use server";

import { revalidatePath } from "next/cache";
import { guard, recordAudit } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { displayName } from "@/lib/format";
import { monthLabel } from "@/lib/service-year";
import { approvePendingReport, loadPendingReports, removePendingReports } from "@/lib/pending-reports";

export type PendingState = { ok?: string; error?: string };

/**
 * Approves or rejects late reports sent by the overseers. "approve" and
 * "reject" take the ids ticked; each approval is checked on its own, so one
 * refusal does not hold back the rest.
 */
export async function decidePending(_prev: PendingState, formData: FormData): Promise<PendingState> {
  const auth = await guard("report:write");
  if (!auth.ok) return { error: auth.error };

  const intent = String(formData.get("intent") ?? "");
  const ids = formData.getAll("id").map(String).filter(Boolean);
  if (ids.length === 0) return { error: "Tick at least one report." };

  const all = await loadPendingReports();
  const chosen = all.filter((p) => ids.includes(p.id));
  if (chosen.length === 0) return { error: "Those reports were already dealt with. Refresh the page." };

  if (intent === "reject") {
    await removePendingReports(chosen.map((p) => p.id));
    const people = await prisma.publisher.findMany({
      where: { id: { in: chosen.map((p) => p.publisherId) } },
      select: { id: true, firstName: true, middleName: true, lastName: true },
    });
    const byId = new Map(people.map((p) => [p.id, displayName(p)]));
    for (const p of chosen) {
      await recordAudit(
        auth.session.userId, "rejected", "ServiceReport", p.publisherId,
        `Rejected the ${monthLabel(p.year, p.month)} report for ${byId.get(p.publisherId) ?? "a publisher"} sent late by the group overseer`,
      );
    }
    revalidatePath("/reports", "layout");
    return { ok: `Rejected ${chosen.length} report${chosen.length === 1 ? "" : "s"}.` };
  }

  if (intent !== "approve") return { error: "Choose Approve or Reject." };
  const done: string[] = [];
  const problems: string[] = [];
  for (const p of chosen) {
    const result = await approvePendingReport(p, auth.session.userId);
    if (result.ok) done.push(p.id);
    else problems.push(result.error);
  }
  await removePendingReports(done);
  revalidatePath("/reports", "layout");
  revalidatePath("/records", "layout");
  revalidatePath("/publishers", "layout");
  const okText = done.length ? `Approved ${done.length} report${done.length === 1 ? "" : "s"}.` : "";
  return problems.length ? { ok: okText || undefined, error: problems.join(" ") } : { ok: okText };
}
