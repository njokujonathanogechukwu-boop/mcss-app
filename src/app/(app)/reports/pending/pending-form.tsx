"use client";

import { useActionState, useRef, useState } from "react";
import { SubmitButton } from "@/components/ui";
import { decidePending, type PendingState } from "./actions";

export type PendingRow = {
  id: string;
  name: string;
  publisherId: string;
  group: string;
  month: string;
  closed: boolean;
  summary: string;
  remarks: string | null;
  sent: string;
  conflict: string | null;
};

export function PendingForm({ rows }: { rows: PendingRow[] }) {
  const [state, action] = useActionState<PendingState, FormData>(decidePending, {});
  // A button's own name/value does not reach the action; the choice goes in a hidden field.
  const intent = useRef<HTMLInputElement>(null);
  const choose = (value: "approve" | "reject") => {
    if (intent.current) intent.current.value = value;
  };
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const all = picked.size === rows.length && rows.length > 0;
  const toggle = (id: string) =>
    setPicked((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  return (
    <form action={action} className="grid gap-3">
      <input type="hidden" name="intent" ref={intent} defaultValue="" />
      {state.ok && <p className="rounded bg-pine-light px-3 py-2 text-sm text-pine-dark">{state.ok}</p>}
      {state.error && <p className="rounded bg-clay/10 px-3 py-2 text-sm text-clay">{state.error}</p>}

      <div className="overflow-x-auto rounded border border-rule bg-surface">
        <table className="w-full text-sm">
          <thead className="bg-paper text-left text-xs uppercase tracking-wide text-ink-faint">
            <tr>
              <th className="px-3 py-2">
                <input
                  type="checkbox"
                  aria-label="Tick all"
                  checked={all}
                  onChange={() => setPicked(all ? new Set() : new Set(rows.map((r) => r.id)))}
                />
              </th>
              <th className="px-3 py-2">Publisher</th>
              <th className="px-3 py-2">Month</th>
              <th className="px-3 py-2">Report</th>
              <th className="px-3 py-2">Remarks</th>
              <th className="px-3 py-2">Sent</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-rule">
            {rows.map((r) => (
              <tr key={r.id} className="align-top hover:bg-paper">
                <td className="px-3 py-2">
                  <input type="checkbox" name="id" value={r.id} checked={picked.has(r.id)} onChange={() => toggle(r.id)} aria-label={`Tick ${r.name}`} />
                </td>
                <td className="px-3 py-2">
                  <a href={`/publishers/${r.publisherId}`} className="font-medium hover:text-pine hover:underline">{r.name}</a>
                  <span className="block text-xs text-ink-faint">{r.group}</span>
                </td>
                <td className="px-3 py-2">
                  {r.month}
                  {r.closed && <span className="block text-xs text-ink-faint">Submitted; goes in as a late report</span>}
                </td>
                <td className="px-3 py-2">
                  {r.summary}
                  {r.conflict && <span className="block text-xs text-clay">{r.conflict}</span>}
                </td>
                <td className="px-3 py-2 text-xs text-ink-soft">{r.remarks ?? "—"}</td>
                <td className="px-3 py-2 text-xs text-ink-faint">{r.sent}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <SubmitButton onClick={() => choose("approve")} size="sm" pendingLabel="Working…">
          Approve ticked ({picked.size})
        </SubmitButton>
        <button
          type="submit"
          onClick={(e) => {
            if (confirm(`Reject ${picked.size} report(s)? They will be discarded.`)) choose("reject");
            else e.preventDefault();
          }}
          className="rounded border border-rule-strong px-3 py-1.5 text-xs text-ink-soft hover:border-clay hover:text-clay"
        >
          Reject ticked
        </button>
      </div>
    </form>
  );
}
