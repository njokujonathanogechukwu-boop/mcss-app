import type { Metadata } from "next";
import { gatherReminders } from "@/lib/reminders";
import { statusSignatureOk } from "@/lib/status-link";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Field service report status",
  robots: { index: false, follow: false },
};

/**
 * Who is yet to submit their field service report for one month, group by
 * group: names only, nothing of what anyone reported. Behind the link in the
 * status message the secretary posts; the signature in the address is the
 * whole authority, and it opens only the month it was made for.
 */
export default async function ReportStatusPage({
  params,
  searchParams,
}: {
  params: Promise<{ period: string }>;
  searchParams: Promise<{ sig?: string }>;
}) {
  const { period } = await params;
  const { sig } = await searchParams;
  const match = /^(\d{4})-(\d{1,2})$/.exec(period);
  const year = match ? Number(match[1]) : 0;
  const month = match ? Number(match[2]) : 0;
  const valid = match !== null && month >= 1 && month <= 12 && statusSignatureOk(year, month, sig);

  const digest = valid ? await gatherReminders(year, month) : null;
  const byTitle = new Map(
    (digest?.groups ?? []).map((g) => [g.number ? `Group ${g.number}` : "No group", g]),
  );
  const total = digest?.summary.reduce((t, g) => t + g.missing, 0) ?? 0;
  const members = digest?.summary.reduce((t, g) => t + g.members, 0) ?? 0;

  return (
    <main className="min-h-screen bg-paper px-4 py-10">
      <div className="mx-auto grid max-w-2xl gap-6">
        <header className="grid gap-1 text-center">
          <p className="text-xs font-medium uppercase tracking-wide text-ink-faint">Maitama Congregation</p>
          <h1 className="font-serif text-2xl text-ink">Field service report status</h1>
          {digest && <p className="text-sm text-ink-soft">{digest.label}</p>}
        </header>

        {!digest ? (
          <div className="rounded border border-clay/40 bg-clay-light px-6 py-8 text-center">
            <p className="font-serif text-lg text-clay">This link is not valid</p>
            <p className="mt-1 text-sm text-ink-soft">Please use the link from the latest status message.</p>
          </div>
        ) : (
          <>
            <p className="rounded border border-rule bg-surface px-4 py-3 text-center text-sm text-ink">
              {total
                ? `${total} of ${members} publishers are yet to submit their report.`
                : `All ${members} publishers have submitted their report. Thank you!`}
              {digest.closed && (
                <span className="mt-1 block text-xs text-ink-soft">
                  This month has been sent to the branch office. A report still to come can be given to
                  your group overseer.
                </span>
              )}
            </p>

            <ul className="grid gap-3">
              {digest.summary.map((s) => {
                const g = byTitle.get(s.title);
                const names = g?.missing ?? [];
                return (
                  <li key={s.title} className="rounded border border-rule bg-surface">
                    <div className="flex items-baseline justify-between gap-2 px-4 py-3">
                      <h2 className="font-serif text-base text-ink">{s.title}</h2>
                      <span className={`text-xs ${s.missing ? "text-clay" : "text-pine"}`}>
                        {s.missing ? `${s.missing} of ${s.members} yet to submit` : "All submitted ✅"}
                      </span>
                    </div>
                    {names.length > 0 && (
                      <ol className="grid gap-1 border-t border-rule px-4 py-3 text-sm text-ink sm:grid-cols-2">
                        {names.map((n, i) => (
                          <li key={`${n.name}-${i}`}>
                            {i + 1}. {n.name}
                            {n.hoursOnly && <span className="text-xs text-ink-faint"> (hours still to add)</span>}
                          </li>
                        ))}
                      </ol>
                    )}
                  </li>
                );
              })}
            </ul>

            <p className="text-center text-xs text-ink-faint">
              If your report is already with your group overseer, thank you; it will show here once it
              is recorded. Please do not forward this link outside the congregation.
            </p>
          </>
        )}
      </div>
    </main>
  );
}
