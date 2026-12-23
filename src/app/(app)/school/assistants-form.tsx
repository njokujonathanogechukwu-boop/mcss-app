"use client";

import { useActionState } from "react";
import { SubmitButton } from "@/components/ui";
import { setSchoolAssistants, type AssistantsState } from "./assistant-actions";

export function AssistantsForm({
  people,
}: {
  people: { id: string; name: string; role: string; chosen: boolean }[];
}) {
  const [state, action] = useActionState<AssistantsState, FormData>(setSchoolAssistants, {});
  return (
    <form action={action} className="grid gap-3 rounded border border-rule bg-surface p-4">
      {people.length === 0 ? (
        <p className="text-sm text-ink-soft">
          No other accounts yet. The secretary adds accounts under Accounts; they then appear here.
        </p>
      ) : (
        <ul className="grid gap-1.5 sm:grid-cols-2">
          {people.map((p) => (
            <li key={p.id}>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" name="userId" value={p.id} defaultChecked={p.chosen} />
                <span className="text-ink">{p.name}</span>
                <span className="text-xs text-ink-faint">{p.role}</span>
              </label>
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <SubmitButton size="sm" pendingLabel="Saving…">Save assistants</SubmitButton>
        {state.ok && <span className="text-xs text-pine">{state.ok}</span>}
        {state.error && <span className="text-xs text-clay">{state.error}</span>}
      </div>
    </form>
  );
}
