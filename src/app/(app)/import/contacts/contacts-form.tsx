"use client";

import { useActionState, useMemo, useState } from "react";
import { Notice } from "@/components/shell";
import { SubmitButton } from "@/components/ui";
import { commitContacts, previewContacts, type ContactsState } from "./actions";

const LABEL: Record<string, string> = {
  phone: "Phone",
  address: "Address",
  emergencyContactName: "Emergency contact",
  emergencyContactPhone: "Emergency phone / email",
};

const th = "border-b border-rule-strong bg-paper px-3 py-2 text-left text-xs font-medium text-ink-soft";
const td = "border-b border-rule px-3 py-2 align-top";

/**
 * Upload, look over every change, untick any that are wrong, then apply.
 */
export function ContactsForm() {
  const [read, readAction] = useActionState<ContactsState, FormData>(previewContacts, {});
  const [done, commitAction] = useActionState<ContactsState, FormData>(commitContacts, {});
  const [skip, setSkip] = useState<Set<string>>(new Set());
  const [mode, setMode] = useState<"fill" | "replace">("fill");

  const preview = read.preview;
  const key = (id: string, field: string) => `${id}|${field}`;
  const chosen = useMemo(
    () =>
      (preview?.changes ?? []).flatMap((c) =>
        c.fields
          .filter((f) => !skip.has(key(c.publisherId, f.field)))
          .filter((f) => mode === "replace" || !f.now)
          .map((f) => ({ publisherId: c.publisherId, field: f.field, value: f.sheet })),
      ),
    [preview, skip, mode],
  );
  const toggle = (k: string) =>
    setSkip((s) => {
      const n = new Set(s);
      if (n.has(k)) n.delete(k);
      else n.add(k);
      return n;
    });

  return (
    <div className="space-y-5">
      <form action={readAction} className="space-y-3 rounded border border-rule bg-surface p-4">
        {read.error && <Notice tone="error">{read.error}</Notice>}
        <div>
          <label htmlFor="file" className="field-label">Contacts workbook</label>
          <input id="file" name="file" type="file" accept=".xlsx" required className="field-input" />
          <p className="field-hint">
            Any sheet with a NAME and a PHONE column. ADDRESS, NAME OF EMERGENCY CONTACT and EMERGENCY
            CONTACT PHONE / EMAIL are read too. A sheet laid out group by group, with the header repeated
            under each group, is fine.
          </p>
        </div>
        <SubmitButton pendingLabel="Reading…">Read the file</SubmitButton>
      </form>

      {done.error && <Notice tone="error">{done.error}</Notice>}
      {done.ok && <Notice tone="success">{done.ok}</Notice>}

      {preview && !done.ok && (
        <>
          <div className="rounded border border-rule bg-surface p-4 text-sm">
            <p className="text-ink">
              {preview.read} names read from {preview.sheets.join(" and ")}.{" "}
              <span className="font-medium">{preview.changes.length}</span> publishers have details to update,{" "}
              {preview.unchanged} already match, and {preview.unmatched.length} could not be matched.
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-4 text-sm">
              <label className="flex items-center gap-1.5">
                <input type="radio" name="modeChoice" checked={mode === "fill"} onChange={() => setMode("fill")} />
                Only fill details that are empty on the record
              </label>
              <label className="flex items-center gap-1.5">
                <input type="radio" name="modeChoice" checked={mode === "replace"} onChange={() => setMode("replace")} />
                Replace with the sheet&rsquo;s details
              </label>
            </div>
            <form action={commitAction} className="mt-3 flex flex-wrap items-center gap-3">
              <input type="hidden" name="changes" value={JSON.stringify(chosen)} />
              <input type="hidden" name="mode" value={mode} />
              <SubmitButton pendingLabel="Updating…">
                Update {chosen.length} detail{chosen.length === 1 ? "" : "s"}
              </SubmitButton>
              <span className="text-xs text-ink-faint">Untick any line below that is wrong. Nothing is ever cleared.</span>
            </form>
          </div>

          {preview.changes.length > 0 && (
            <div className="overflow-x-auto rounded border border-rule bg-surface">
              <table className="w-full min-w-[760px] border-collapse text-sm">
                <thead>
                  <tr>
                    <th className={th}>Publisher</th>
                    <th className={th}>Detail</th>
                    <th className={th}>On the record now</th>
                    <th className={th}>From the sheet</th>
                  </tr>
                </thead>
                <tbody>
                  {preview.changes.map((c) =>
                    c.fields.map((f, i) => {
                      const k = key(c.publisherId, f.field);
                      const applies = !skip.has(k) && (mode === "replace" || !f.now);
                      return (
                        <tr key={k} className={applies ? undefined : "opacity-50"}>
                          {i === 0 && (
                            <td className={td} rowSpan={c.fields.length}>
                              <span className="text-ink">{c.name}</span>
                              <span className="block text-xs text-ink-faint">
                                {c.groupNow ? `Group ${c.groupNow}` : "No group"}
                                {c.groupSheet && c.groupSheet !== c.groupNow ? ` · sheet says Group ${c.groupSheet}` : ""}
                                {c.status !== "ACTIVE" ? ` · ${c.status.toLowerCase().replace(/_/g, " ")}` : ""}
                              </span>
                              {c.sheetName && <span className="block text-xs text-ink-faint">Sheet: {c.sheetName}</span>}
                              {c.careOf && <span className="block text-xs text-ink-faint">Reached through {c.careOf}</span>}
                            </td>
                          )}
                          <td className={td}>
                            <label className="flex items-center gap-1.5">
                              <input type="checkbox" checked={!skip.has(k)} onChange={() => toggle(k)} />
                              {LABEL[f.field]}
                            </label>
                          </td>
                          <td className={`${td} text-ink-soft`}>
                            {f.now || <span className="text-ink-faint">empty</span>}
                            {f.now && mode === "fill" && <span className="block text-xs text-ink-faint">kept (fill mode)</span>}
                          </td>
                          <td className={`${td} text-ink`}>{f.sheet}</td>
                        </tr>
                      );
                    }),
                  )}
                </tbody>
              </table>
            </div>
          )}

          {preview.unmatched.length > 0 && (
            <div className="rounded border border-rule bg-surface p-4">
              <p className="text-sm font-medium text-ink">Not matched to a publisher</p>
              <p className="mt-0.5 text-xs text-ink-faint">
                Spelled differently from the record, or not on file. Correct the name on the sheet or the record and
                read the file again, or enter these by hand.
              </p>
              <ul className="mt-2 grid gap-1 text-sm text-ink-soft sm:grid-cols-2">
                {preview.unmatched.map((u, i) => (
                  <li key={i}>
                    {u.name}
                    <span className="text-xs text-ink-faint">
                      {u.group ? ` · Group ${u.group}` : ""}
                      {u.ambiguous ? " · more than one possible match" : ""}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
    </div>
  );
}
