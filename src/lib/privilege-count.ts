/**
 * When a brother's count toward privileges of service starts: the day his
 * reproof was marked completed, or his restrictions were lifted, whichever is
 * latest. Nothing has started while a reproof is not yet completed or a
 * restriction is still running. The elders weigh the time themselves; this
 * only says from when, and how long it has been.
 */
type Entry = {
  kind: string;
  eventDate: Date;
  liftedDate: Date | null;
};

export type CountStart =
  | { state: "none" }
  | { state: "waiting"; reason: string }
  | { state: "counting"; since: Date; from: "reproof" | "restrictions" };

export function privilegeCountStart(entries: Entry[]): CountStart {
  const relevant = entries.filter((e) => e.kind === "REPROVED" || e.kind === "RESTRICTION");
  if (relevant.length === 0) return { state: "none" };
  const open = relevant.filter((e) => !e.liftedDate);
  if (open.some((e) => e.kind === "REPROVED")) return { state: "waiting", reason: "Reproof not yet completed" };
  if (open.length) return { state: "waiting", reason: "Restrictions still running" };
  const latest = relevant.reduce((a, b) => (b.liftedDate!.getTime() > a.liftedDate!.getTime() ? b : a));
  return { state: "counting", since: latest.liftedDate!, from: latest.kind === "REPROVED" ? "reproof" : "restrictions" };
}

/** "1 year 3 months", "5 months", "2 weeks" since a date. */
export function timeSince(since: Date, now = new Date()): string {
  let months = (now.getUTCFullYear() - since.getUTCFullYear()) * 12 + (now.getUTCMonth() - since.getUTCMonth());
  if (now.getUTCDate() < since.getUTCDate()) months--;
  if (months < 1) {
    const days = Math.max(0, Math.floor((now.getTime() - since.getTime()) / 86_400_000));
    const weeks = Math.floor(days / 7);
    return weeks >= 1 ? `${weeks} week${weeks === 1 ? "" : "s"}` : `${days} day${days === 1 ? "" : "s"}`;
  }
  const y = Math.floor(months / 12);
  const m = months % 12;
  return [y ? `${y} year${y === 1 ? "" : "s"}` : "", m ? `${m} month${m === 1 ? "" : "s"}` : ""].filter(Boolean).join(" ");
}
